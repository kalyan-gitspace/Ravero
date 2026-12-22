import { Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { AppError } from '../errors/AppError.js';
import type {
  BookingRecord,
  BookingRepository,
  CreateBookingRecordInput,
  ServiceTypeRecord,
} from './types.js';

type BookingWithRelations = Prisma.BookingGetPayload<{
  include: {
    serviceType: true;
    pickupAddress: true;
    dropoffAddress: true;
    stops: { orderBy: { sequence: 'asc' } };
    fareEstimate: { include: { breakdowns: true } };
    paymentRecords: { orderBy: { createdAt: 'desc' } };
    rentalWaitingSessions: { orderBy: { requestedAt: 'asc' } };
  };
}>;

function toBookingRecord(booking: BookingWithRelations): BookingRecord {
  if (!booking.fareEstimate) {
    throw new Error('Booking is missing its fare estimate.');
  }
  const paymentRecord = booking.paymentRecords[0];
  if (!paymentRecord) {
    throw new Error('Booking is missing its cash payment record.');
  }

  return {
    id: booking.id,
    status: booking.status,
    serviceType: { code: booking.serviceType.code, name: booking.serviceType.name },
    pickup: {
      label: booking.pickupAddress.label,
      address: booking.pickupAddress.addressLine,
      ...(booking.pickupAddress.latitude !== null
        ? { latitude: Number(booking.pickupAddress.latitude) }
        : {}),
      ...(booking.pickupAddress.longitude !== null
        ? { longitude: Number(booking.pickupAddress.longitude) }
        : {}),
      ...(booking.pickupAddress.placeId ? { placeId: booking.pickupAddress.placeId } : {}),
    },
    dropoff: {
      label: booking.dropoffAddress?.label ?? '',
      address: booking.dropoffAddress?.addressLine ?? '',
      ...(booking.dropoffAddress?.latitude !== null && booking.dropoffAddress?.latitude !== undefined
        ? { latitude: Number(booking.dropoffAddress.latitude) }
        : {}),
      ...(booking.dropoffAddress?.longitude !== null && booking.dropoffAddress?.longitude !== undefined
        ? { longitude: Number(booking.dropoffAddress.longitude) }
        : {}),
      ...(booking.dropoffAddress?.placeId ? { placeId: booking.dropoffAddress.placeId } : {}),
    },
    stops: booking.stops.map((stop) => ({
      label: stop.label,
      address: stop.address,
      ...(stop.latitude !== null ? { latitude: Number(stop.latitude) } : {}),
      ...(stop.longitude !== null ? { longitude: Number(stop.longitude) } : {}),
      ...(stop.placeId ? { placeId: stop.placeId } : {}),
    })),
    scheduledAt: booking.scheduledAt,
    // Platform fees and point discounts are separate saved rows and are exposed separately.
    fareEstimate: {
      currency: 'INR',
      distanceMeters: Number(booking.fareEstimate.distanceMeters),
      distanceKm: Number(booking.fareEstimate.distanceMeters) / 1000,
      estimatedDurationSeconds: booking.fareEstimate.estimatedDurationSeconds,
      estimatedDurationMinutes: booking.fareEstimate.estimatedDurationSeconds / 60,
      baseAmount: Number(booking.fareEstimate.baseFare),
      distanceAmount: Number(booking.fareEstimate.distanceFare),
      timeAmount: Number(booking.fareEstimate.timeFare),
      platformFeeAmount: Number(
        booking.fareEstimate.breakdowns.find((item) => item.label === 'Platform fee')?.amount ?? 0,
      ),
      driverCommissionAmount: 0,
      totalAmount: Number(paymentRecord.amount),
      roundingPolicy: 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL',
      distanceBreakdown: booking.fareEstimate.breakdowns
        .filter((breakdown) => breakdown.label !== 'Platform fee' && !breakdown.label.toLowerCase().includes('titanium points discount'))
        .map((breakdown) => ({
          label: breakdown.label,
          amount: Number(breakdown.amount),
        })),
      isDevelopmentEstimate: false,
      expiresAt: (booking.fareEstimate.expiresAt ?? booking.fareEstimate.createdAt).toISOString(),
      ...(booking.isRental
        ? {
            rental: true,
            rentalPackageHours: booking.rentalPackageHours,
            rentalIncludedKm: booking.rentalPackageHours * 10,
            rentalOriginalDistanceMeters: booking.rentalOriginalDistanceMeters === null
              ? undefined
              : Number(booking.rentalOriginalDistanceMeters),
            rentalOriginalPickupLatitude: booking.rentalOriginalPickupLatitude === null
              ? undefined
              : Number(booking.rentalOriginalPickupLatitude),
            rentalOriginalPickupLongitude: booking.rentalOriginalPickupLongitude === null
              ? undefined
              : Number(booking.rentalOriginalPickupLongitude),
            rentalOriginalDestinationLatitude: booking.rentalOriginalDestinationLatitude === null
              ? undefined
              : Number(booking.rentalOriginalDestinationLatitude),
            rentalOriginalDestinationLongitude: booking.rentalOriginalDestinationLongitude === null
              ? undefined
              : Number(booking.rentalOriginalDestinationLongitude),
            rentalPackageFare: Number(booking.fareEstimate.baseFare),
            extraDistanceKm: Number(
              booking.fareEstimate.breakdowns.find((item) => item.label.startsWith('Extra distance ·'))
                ?.label.match(/Extra distance · ([\d.]+) km/)?.[1] ?? 0,
            ),
            extraDistanceAmount: Number(
              booking.fareEstimate.breakdowns.find((item) => item.label.startsWith('Extra distance ·'))?.amount ?? 0,
            ),
            extraTimeMinutes: Number(
              booking.fareEstimate.breakdowns.find((item) => item.label.startsWith('Extra time ·'))
                ?.label.match(/Extra time · (\d+) min/)?.[1] ?? 0,
            ),
            extraTimeAmount: Number(
              booking.fareEstimate.breakdowns.find((item) => item.label.startsWith('Extra time ·'))?.amount ?? 0,
            ),
            rentalRatePerKm: booking.rentalRatePerKm === null
              ? undefined
              : Number(booking.rentalRatePerKm),
            waitingRatePerMinute: booking.rentalWaitingRatePerMinute === null
              ? undefined
              : Number(booking.rentalWaitingRatePerMinute),
          }
        : {}),
    },
    paymentMode: 'CASH',
    paymentStatus: paymentRecord.status,
    titaniumPointsRedeemed: Number(booking.titaniumPointsRedeemed),
    titaniumDiscountAmount: Number(booking.titaniumDiscountAmount),
    rental: booking.isRental,
    rentalPackageHours: booking.rentalPackageHours,
    rentalIncludedKm: booking.rentalIncludedKm,
    waitingSessions: booking.rentalWaitingSessions.map((session) => ({
      id: session.id,
      status: session.status,
      requestedAt: session.requestedAt,
      acceptedAt: session.acceptedAt,
      endedAt: session.endedAt,
      durationSeconds: session.durationSeconds,
      chargeAmount: Number(session.chargeAmount),
    })),
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

const bookingIncludes = {
  serviceType: true,
  pickupAddress: true,
  dropoffAddress: true,
  stops: { orderBy: { sequence: 'asc' as const } },
  fareEstimate: { include: { breakdowns: true } },
  paymentRecords: { orderBy: { createdAt: 'desc' as const } },
  rentalWaitingSessions: { orderBy: { requestedAt: 'asc' as const } },
} as const;

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export class PrismaBookingRepository implements BookingRepository {
  async getTitaniumBalance(customerId: string): Promise<number> {
    const account = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
      const existing = await transaction.titaniumAccount.findFirst({
        where: { userId: customerId },
      });
      return existing ?? transaction.titaniumAccount.create({
        data: { userId: customerId },
      });
    });
    return Number(account.balance);
  }
  async getActiveServiceType(code: string): Promise<ServiceTypeRecord | null> {
    return prisma.serviceType.findFirst({
      where: { code, active: true },
      select: { id: true, code: true, name: true },
    });
  }

  async getIdempotentBooking(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<BookingRecord | null> {
    const existing = await prisma.booking.findUnique({
      where: {
        customerId_idempotencyKey: { customerId, idempotencyKey },
      },
      include: bookingIncludes,
    });
    if (!existing) return null;
    if (existing.requestHash !== requestHash) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different booking.');
    }
    return toBookingRecord(existing);
  }

  async createBooking(data: CreateBookingRecordInput): Promise<BookingRecord> {
    try {
      return await prisma.$transaction(async (transaction) => {
        const existing = await transaction.booking.findUnique({
          where: {
            customerId_idempotencyKey: {
              customerId: data.customerId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          include: bookingIncludes,
        });
        if (existing) {
          if (existing.requestHash !== data.requestHash) {
            throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different booking.');
          }
          return toBookingRecord(existing);
        }

        const redeemedPoints = data.fareEstimate.titaniumPointsRedeemed ?? 0;
        if (redeemedPoints > 0) {
          const account = await transaction.titaniumAccount.findFirst({
            where: { userId: data.customerId },
          });
          if (!account) {
            throw new AppError(409, 'TITANIUM_POINTS_INSUFFICIENT', 'The Titanium Points balance is insufficient.');
          }
          const deducted = await transaction.titaniumAccount.updateMany({
            where: { id: account.id, balance: { gte: redeemedPoints } },
            data: { balance: { decrement: redeemedPoints } },
          });
          if (deducted.count !== 1) {
            throw new AppError(409, 'TITANIUM_POINTS_INSUFFICIENT', 'The Titanium Points balance is insufficient.');
          }
          const updatedAccount = await transaction.titaniumAccount.findUnique({
            where: { id: account.id },
            select: { balance: true },
          });
          if (!updatedAccount) throw new AppError(500, 'TITANIUM_ACCOUNT_ERROR', 'Titanium account could not be updated.');
          await transaction.titaniumTransaction.create({
            data: {
              titaniumAccountId: account.id,
              userId: data.customerId,
              type: 'REDEEM',
              amount: redeemedPoints,
              description: 'Titanium Points redeemed against ride booking.',
              balanceAfter: updatedAccount.balance,
            },
          });
        }

        const pickup = await transaction.savedAddress.create({
          data: {
            userId: data.customerId,
            label: 'Booking pickup',
            addressLine: data.request.pickup.address,
            city: 'Not specified',
            state: 'Not specified',
            latitude: data.request.pickup.latitude,
            longitude: data.request.pickup.longitude,
            placeId: data.request.pickup.placeId,
          },
        });
        const dropoff = await transaction.savedAddress.create({
          data: {
            userId: data.customerId,
            label: 'Booking drop-off',
            addressLine: data.request.dropoff.address,
            city: 'Not specified',
            state: 'Not specified',
            latitude: data.request.dropoff.latitude,
            longitude: data.request.dropoff.longitude,
            placeId: data.request.dropoff.placeId,
          },
        });
        const booking = await transaction.booking.create({
          data: {
            customerId: data.customerId,
            serviceTypeId: data.serviceType.id,
            pickupAddressId: pickup.id,
            dropoffAddressId: dropoff.id,
            titaniumPointsRedeemed: redeemedPoints,
            isRental: data.request.rental ?? false,
            rentalPackageHours: data.request.rentalPackageHours ?? 2,
            rentalIncludedKm: data.fareEstimate.rentalIncludedKm ?? ((data.request.rentalPackageHours ?? 2) * 10),
            rentalOriginalDistanceMeters: data.fareEstimate.rentalOriginalDistanceMeters,
            rentalOriginalPickupLatitude: data.request.pickup.latitude,
            rentalOriginalPickupLongitude: data.request.pickup.longitude,
            rentalOriginalDestinationLatitude: data.request.dropoff.latitude,
            rentalOriginalDestinationLongitude: data.request.dropoff.longitude,
            rentalRatePerKm: data.fareEstimate.rentalRatePerKm,
            rentalWaitingRatePerMinute: data.fareEstimate.waitingRatePerMinute,
            rentalActualDistanceMeters: null,
            rentalTollsAmount: 0,
            rentalParkingAmount: 0,
            titaniumDiscountAmount: data.fareEstimate.titaniumDiscountAmount ?? 0,
            idempotencyKey: data.idempotencyKey,
            requestHash: data.requestHash,
            status: 'REQUESTED',
            scheduledAt: data.request.scheduledAt,
            stops: {
              create: data.request.stops.map((stop, index) => ({
                sequence: index + 1,
                label: stop.label,
                address: stop.address,
                latitude: stop.latitude,
                longitude: stop.longitude,
                placeId: stop.placeId,
              })),
            },
            fareEstimate: {
              create: {
                distanceMeters: data.fareEstimate.distanceMeters,
                estimatedDurationSeconds: data.fareEstimate.estimatedDurationSeconds,
                baseFare: data.fareEstimate.baseAmount,
                distanceFare: data.fareEstimate.distanceAmount,
                timeFare: data.fareEstimate.timeAmount,
                totalAmount: data.fareEstimate.totalAmount,
                currency: data.fareEstimate.currency,
                expiresAt: new Date(data.fareEstimate.expiresAt),
                breakdowns: {
                  create: [
                    ...(data.fareEstimate.distanceBreakdown ?? []).map((breakdown, index) => ({
                      label: data.serviceType.code === 'BIKE' || data.serviceType.code === 'SCOOTY'
                        ? index === 0
                          ? 'Fixed base fare for 2 km'
                          : breakdown.distanceKm === undefined
                            ? breakdown.label
                            : `${breakdown.label} · ${breakdown.distanceKm.toFixed(2)} km`
                        : breakdown.label,
                      amount: breakdown.amount,
                      type: index === 0 ? 'BASE' : 'DISTANCE',
                    })),
                    {
                      label: 'Platform fee',
                      amount: data.fareEstimate.platformFeeAmount,
                      type: 'FEE',
                    },
                    ...(data.fareEstimate.titaniumDiscountAmount
                      ? [{
                          label: `${data.fareEstimate.titaniumPointsRedeemed} - Titanium points discount`,
                          amount: -data.fareEstimate.titaniumDiscountAmount,
                          type: 'DISCOUNT',
                        }]
                      : []),
                  ],
                },
              },
            },
            history: {
              create: { status: 'REQUESTED', note: 'Customer booking request created.' },
            },
            paymentRecords: {
              create: {
                userId: data.customerId,
                paymentMode: 'CASH',
                amount: data.fareEstimate.totalAmount,
                status: 'PENDING',
              },
            },
          },
          include: bookingIncludes,
        });
        return toBookingRecord(booking);
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (!isUniqueConstraintError(error)) throw error;

      const existing = await prisma.booking.findUnique({
        where: {
          customerId_idempotencyKey: {
            customerId: data.customerId,
            idempotencyKey: data.idempotencyKey,
          },
        },
        include: bookingIncludes,
      });
      if (!existing) throw error;
      if (existing.requestHash !== data.requestHash) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different booking.');
      }
      return toBookingRecord(existing);
    }
  }

  async listBookings(customerId: string): Promise<BookingRecord[]> {
    const bookings = await prisma.booking.findMany({
      where: { customerId },
      include: bookingIncludes,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return bookings.map(toBookingRecord);
  }

  async getBooking(customerId: string, bookingId: string): Promise<BookingRecord | null> {
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, customerId },
      include: bookingIncludes,
    });
    return booking ? toBookingRecord(booking) : null;
  }

  async cancelBooking(customerId: string, bookingId: string): Promise<BookingRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, customerId },
        select: { id: true, status: true, titaniumPointsRedeemed: true },
      });
      if (!booking || booking.status !== 'REQUESTED') return null;

      const cancellation = await transaction.booking.updateMany({
        where: { id: bookingId, customerId, status: 'REQUESTED' },
        data: { status: 'CANCELLED' },
      });
      if (cancellation.count === 0) return null;
      const updated = await transaction.booking.findFirst({
        where: { id: bookingId, customerId },
        include: bookingIncludes,
      });
      if (!updated) return null;
      await transaction.bookingStatusHistory.create({
        data: { bookingId, status: 'CANCELLED', note: 'Cancelled by customer.' },
      });
      await transaction.paymentRecord.updateMany({
        where: { bookingId, status: 'PENDING' },
        data: { status: 'VOIDED' },
      });
      if (Number(booking.titaniumPointsRedeemed) > 0) {
        const account = await transaction.titaniumAccount.findFirst({ where: { userId: customerId } });
        if (account) {
          const restored = await transaction.titaniumAccount.update({
            where: { id: account.id },
            data: { balance: { increment: Number(booking.titaniumPointsRedeemed) } },
          });
          await transaction.titaniumTransaction.create({
            data: {
              titaniumAccountId: account.id,
              userId: customerId,
              type: 'REFUND',
              amount: Number(booking.titaniumPointsRedeemed),
              description: 'Titanium Points reversed after booking cancellation.',
              balanceAfter: restored.balance,
            },
          });
        }
      }
      return toBookingRecord(updated);
    });
  }

  async rescheduleBooking(
    customerId: string,
    bookingId: string,
    data: CreateBookingRecordInput,
  ): Promise<BookingRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const current = await transaction.booking.findFirst({
        where: { id: bookingId, customerId, status: 'REQUESTED', scheduledAt: { not: null } },
        select: {
          id: true,
          serviceTypeId: true,
          titaniumPointsRedeemed: true,
        },
      });
      if (!current || current.serviceTypeId !== data.serviceType.id) return null;

      const originalPoints = Number(current.titaniumPointsRedeemed);
      const maximumDiscount = Number(data.fareEstimate.totalAmount.toFixed(2));
      const retainedPoints = Math.min(originalPoints, Math.floor(maximumDiscount * 2 + 0.000001));
      const refundedPoints = originalPoints - retainedPoints;
      const pointsDiscount = Number((retainedPoints * 0.5).toFixed(2));
      const finalFare = Math.max(
        0,
        Number((data.fareEstimate.totalAmount - pointsDiscount).toFixed(2)),
      );

      if (refundedPoints > 0) {
        const account = await transaction.titaniumAccount.findFirst({
          where: { userId: customerId },
        });
        if (!account) {
          throw new AppError(409, 'TITANIUM_ACCOUNT_NOT_FOUND', 'Titanium Points account could not be found.');
        }
        const restored = await transaction.titaniumAccount.update({
          where: { id: account.id },
          data: { balance: { increment: refundedPoints } },
        });
        await transaction.titaniumTransaction.create({
          data: {
            titaniumAccountId: account.id,
            userId: customerId,
            type: 'REFUND',
            amount: refundedPoints,
            description: 'Unused Titanium Points refunded after fare changed during rescheduling.',
            balanceAfter: restored.balance,
          },
        });
      }

      const pickup = await transaction.savedAddress.create({
        data: {
          userId: customerId,
          label: 'Booking pickup',
          addressLine: data.request.pickup.address,
          city: 'Not specified',
          state: 'Not specified',
          latitude: data.request.pickup.latitude,
          longitude: data.request.pickup.longitude,
          placeId: data.request.pickup.placeId,
        },
      });
      const dropoff = await transaction.savedAddress.create({
        data: {
          userId: customerId,
          label: 'Booking drop-off',
          addressLine: data.request.dropoff.address,
          city: 'Not specified',
          state: 'Not specified',
          latitude: data.request.dropoff.latitude,
          longitude: data.request.dropoff.longitude,
          placeId: data.request.dropoff.placeId,
        },
      });

      const changed = await transaction.booking.updateMany({
        where: {
          id: bookingId,
          customerId,
          status: 'REQUESTED',
          scheduledAt: { not: null },
        },
        data: {
          pickupAddressId: pickup.id,
          dropoffAddressId: dropoff.id,
          scheduledAt: data.request.scheduledAt,
          isRental: data.request.rental ?? false,
          rentalPackageHours: data.request.rentalPackageHours ?? 2,
          rentalIncludedKm: data.fareEstimate.rentalIncludedKm ?? ((data.request.rentalPackageHours ?? 2) * 10),
          rentalOriginalDistanceMeters: data.fareEstimate.rentalOriginalDistanceMeters,
          rentalOriginalPickupLatitude: data.request.pickup.latitude,
          rentalOriginalPickupLongitude: data.request.pickup.longitude,
          rentalOriginalDestinationLatitude: data.request.dropoff.latitude,
          rentalOriginalDestinationLongitude: data.request.dropoff.longitude,
          rentalRatePerKm: data.fareEstimate.rentalRatePerKm,
          rentalWaitingRatePerMinute: data.fareEstimate.waitingRatePerMinute,
          titaniumPointsRedeemed: retainedPoints,
          titaniumDiscountAmount: pointsDiscount,
        },
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'BOOKING_NOT_RESCHEDULABLE', 'This scheduled booking can no longer be rescheduled.');
      }

      await transaction.bookingStop.deleteMany({ where: { bookingId } });
      if (data.request.stops.length > 0) {
        await transaction.bookingStop.createMany({
          data: data.request.stops.map((stop, index) => ({
            bookingId,
            sequence: index + 1,
            label: stop.label,
            address: stop.address,
            latitude: stop.latitude,
            longitude: stop.longitude,
            placeId: stop.placeId,
          })),
        });
      }

      await transaction.fareEstimate.update({
        where: { bookingId },
        data: {
          distanceMeters: data.fareEstimate.distanceMeters,
          estimatedDurationSeconds: data.fareEstimate.estimatedDurationSeconds,
          baseFare: data.fareEstimate.baseAmount,
          distanceFare: data.fareEstimate.distanceAmount,
          timeFare: data.fareEstimate.timeAmount,
          totalAmount: finalFare,
          expiresAt: new Date(data.fareEstimate.expiresAt),
          breakdowns: {
            deleteMany: {},
            create: [
              ...(data.fareEstimate.distanceBreakdown ?? []).map((item, index) => ({
                label: item.label,
                amount: item.amount,
                type: index === 0 ? 'BASE' : 'DISTANCE',
              })),
              { label: 'Platform fee', amount: data.fareEstimate.platformFeeAmount, type: 'FEE' },
              ...(pointsDiscount > 0
                ? [{
                    label: `${retainedPoints} - Titanium points discount`,
                    amount: -pointsDiscount,
                    type: 'DISCOUNT',
                  }]
                : []),
            ],
          },
        },
      });
      await transaction.paymentRecord.updateMany({
        where: { bookingId, status: 'PENDING' },
        data: { amount: finalFare },
      });
      await transaction.bookingStatusHistory.create({
        data: { bookingId, status: 'REQUESTED', note: 'Customer rescheduled the scheduled ride.' },
      });
      const updated = await transaction.booking.findFirst({
        where: { id: bookingId, customerId },
        include: bookingIncludes,
      });
      return updated ? toBookingRecord(updated) : null;
    });
  }
}
