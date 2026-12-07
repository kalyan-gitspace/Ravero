import { createHash } from 'node:crypto';
import { AppError as createAppError } from '../errors/AppError.js';
import { calculateAutoFare, calculateCabFare, isCabTariffCode } from './fare.js';
import { calculateRentalFare } from './rentalFare.js';
import { verifyFareRouteToken } from './routeQuote.js';
import type {
  BookingRecord,
  BookingRepository,
  CreateBookingInput,
  FareEstimate,
} from './types.js';

export class CustomerBookingService {
  constructor(
    private readonly repository: BookingRepository,
    private readonly options: { routeQuoteSecret: string; now?: () => Date },
  ) {}

  async getTitaniumBalance(customerId: string): Promise<number> {
    return this.repository.getTitaniumBalance(customerId);
  }

  async estimate(customerId: string, input: CreateBookingInput): Promise<FareEstimate> {
    const serviceType = await this.repository.getActiveServiceType(input.serviceTypeCode);
    if (!serviceType) {
      throw new createAppError(400, 'SERVICE_TYPE_UNAVAILABLE', 'This ride category is not available.');
    }

    const estimate = this.createEstimate(customerId, input);
    return this.applyTitaniumPoints(customerId, input, estimate);
  }

  async create(
    customerId: string,
    input: CreateBookingInput,
    idempotencyKey: string,
  ): Promise<BookingRecord> {
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          serviceTypeCode: input.serviceTypeCode,
          rental: input.rental ?? false,
          rentalTripType: input.rentalTripType ?? 'ONE_WAY',
          pickup: input.pickup,
          dropoff: input.dropoff,
          stops: input.stops,
          titaniumPoints: input.titaniumPoints,
          paymentMode: input.paymentMode,
          scheduledAt: input.scheduledAt?.toISOString() ?? null,
        }),
      )
      .digest('hex');

    const existing = await this.repository.getIdempotentBooking(
      customerId,
      idempotencyKey,
      requestHash,
    );
    if (existing) return existing;

    const serviceType = await this.repository.getActiveServiceType(input.serviceTypeCode);
    if (!serviceType) {
      throw new createAppError(400, 'SERVICE_TYPE_UNAVAILABLE', 'This ride category is not available.');
    }

    const fareEstimate = await this.applyTitaniumPoints(
      customerId,
      input,
      this.createEstimate(customerId, input),
    );
    return this.repository.createBooking({
      customerId,
      serviceType,
      request: input,
      idempotencyKey,
      requestHash,
      fareEstimate,
    });
  }

  async list(customerId: string): Promise<BookingRecord[]> {
    return this.repository.listBookings(customerId);
  }

  async get(customerId: string, bookingId: string): Promise<BookingRecord> {
    const booking = await this.repository.getBooking(customerId, bookingId);
    if (!booking) {
      throw new createAppError(404, 'BOOKING_NOT_FOUND', 'Booking was not found.');
    }
    return booking;
  }

  async cancel(customerId: string, bookingId: string): Promise<BookingRecord> {
    const booking = await this.repository.cancelBooking(customerId, bookingId);
    if (!booking) {
      throw new createAppError(409, 'BOOKING_NOT_CANCELLABLE', 'This booking can no longer be cancelled.');
    }
    return booking;
  }

  async reschedule(
    customerId: string,
    bookingId: string,
    input: CreateBookingInput,
  ): Promise<BookingRecord> {
    if (!input.scheduledAt || input.scheduledAt.getTime() <= (this.options.now?.() ?? new Date()).getTime()) {
      throw new createAppError(400, 'SCHEDULED_TIME_INVALID', 'Scheduled time must be in the future.');
    }
    const booking = await this.repository.getBooking(customerId, bookingId);
    if (!booking || booking.status !== 'REQUESTED' || !booking.scheduledAt) {
      throw new createAppError(409, 'BOOKING_NOT_RESCHEDULABLE', 'This scheduled booking can no longer be rescheduled.');
    }
    if (booking.serviceType.code !== input.serviceTypeCode) {
      throw new createAppError(400, 'BOOKING_CATEGORY_MISMATCH', 'The ride category cannot be changed while rescheduling.');
    }
    const serviceType = await this.repository.getActiveServiceType(input.serviceTypeCode);
    if (!serviceType) {
      throw new createAppError(400, 'SERVICE_TYPE_UNAVAILABLE', 'This ride category is not available.');
    }
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ ...input, rental: input.rental ?? false, scheduledAt: input.scheduledAt.toISOString() }))
      .digest('hex');
    if (booking.rental !== (input.rental ?? false)) {
      throw new createAppError(400, 'BOOKING_CATEGORY_MISMATCH', 'The rental booking type cannot be changed while rescheduling.');
    }
    const fareEstimate = this.createEstimate(customerId, input);
    return this.repository.rescheduleBooking(customerId, bookingId, {
      customerId,
      serviceType,
      request: input,
      idempotencyKey: `reschedule-${bookingId}`,
      requestHash,
      fareEstimate,
    }).then((updated) => {
      if (!updated) {
        throw new createAppError(409, 'BOOKING_NOT_RESCHEDULABLE', 'This scheduled booking can no longer be rescheduled.');
      }
      return updated;
    });
  }

  private createEstimate(customerId: string, input: CreateBookingInput): FareEstimate {
    if (input.stops.length > 0) {
      throw new createAppError(
        400,
        'FARE_ROUTE_STOPS_UNSUPPORTED',
        'Fare estimates currently require a direct pickup-to-destination route.',
      );
    }
    if (input.serviceTypeCode !== 'AUTO' && !isCabTariffCode(input.serviceTypeCode)) {
      throw new createAppError(400, 'SERVICE_TYPE_UNAVAILABLE', 'Tariff setup is pending for this ride category.');
    }

    const now = this.options.now?.() ?? new Date();
    const quote = verifyFareRouteToken(
      input.fareRouteToken,
      {
        customerId,
        origin: {
          latitude: input.pickup.latitude ?? Number.NaN,
          longitude: input.pickup.longitude ?? Number.NaN,
        },
        destination: {
          latitude: input.dropoff.latitude ?? Number.NaN,
          longitude: input.dropoff.longitude ?? Number.NaN,
        },
      },
      this.options.routeQuoteSecret,
      now.getTime(),
    );
    if (input.rental) {
      if (!isCabTariffCode(input.serviceTypeCode)) {
        throw new createAppError(400, 'RENTAL_CAB_REQUIRED', 'Rentals require one of the six Cab categories.');
      }
      const rentalTripType = input.rentalTripType ?? 'ONE_WAY';
      const tripMultiplier = rentalTripType === 'ROUND_TRIP' ? 2 : 1;
      const estimatedDistanceMeters = quote.distanceMeters * tripMultiplier;
      const rentalFare = calculateRentalFare(estimatedDistanceMeters, input.serviceTypeCode);
      return {
        currency: 'INR',
        distanceMeters: rentalFare.distanceMeters,
        distanceKm: rentalFare.distanceKm,
        estimatedDurationSeconds: quote.durationSeconds * tripMultiplier,
        estimatedDurationMinutes: quote.durationSeconds * tripMultiplier / 60,
        baseAmount: 0,
        distanceAmount: rentalFare.distanceAmount,
        timeAmount: 0,
        platformFeeAmount: 0,
        driverCommissionAmount: 0,
        totalAmount: rentalFare.totalAmount,
        roundingPolicy: 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL',
        distanceBreakdown: [{
          label: `Rental distance · ₹${rentalFare.ratePerKm.toFixed(2)}/km`,
          distanceKm: rentalFare.distanceKm,
          ratePerKm: rentalFare.ratePerKm,
          amount: rentalFare.distanceAmount,
        }],
        isDevelopmentEstimate: false,
        expiresAt: new Date(quote.expiresAt).toISOString(),
        rental: true,
        rentalTripType,
        rentalRatePerKm: rentalFare.ratePerKm,
        waitingRatePerMinute: rentalFare.waitingRatePerMinute,
      };
    }

    const fare = input.serviceTypeCode === 'AUTO'
      ? calculateAutoFare(quote.distanceMeters)
      : calculateCabFare(quote.distanceMeters, input.serviceTypeCode);
    return {
      currency: 'INR',
      ...fare,
      estimatedDurationSeconds: quote.durationSeconds,
      estimatedDurationMinutes: quote.durationSeconds / 60,
      isDevelopmentEstimate: false,
      expiresAt: new Date(quote.expiresAt).toISOString(),
    };
  }

  private async applyTitaniumPoints(
    customerId: string,
    input: CreateBookingInput,
    estimate: FareEstimate,
  ): Promise<FareEstimate> {
    if (!input.titaniumPoints) {
      return estimate;
    }
    if (!Number.isSafeInteger(input.titaniumPoints) || input.titaniumPoints <= 0) {
      throw new createAppError(400, 'TITANIUM_POINTS_INVALID', 'Titanium Points must be positive integers.');
    }
    const balance = await this.repository.getTitaniumBalance(customerId);
    if (input.titaniumPoints > balance) {
      throw new createAppError(409, 'TITANIUM_POINTS_INSUFFICIENT', 'The Titanium Points balance is insufficient.');
    }
    const pointsRedeemed = Math.min(
      input.titaniumPoints,
      Math.floor(estimate.totalAmount * 2 + 0.000001),
    );
    if (pointsRedeemed === 0) return estimate;
    const discount = pointsRedeemed * 0.5;
    const totalAmount = Number((estimate.totalAmount - discount).toFixed(2));
    return {
      ...estimate,
      totalAmount,
      titaniumPointsRedeemed: pointsRedeemed,
      titaniumDiscountAmount: Number(discount.toFixed(2)),
    };
  }
}
