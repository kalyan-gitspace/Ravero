import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { AppError } from '../src/errors/AppError.js';
import {
  calculateAutoFare,
  calculateCabFare,
  calculateCabFareAfterAcActivation,
} from '../src/booking/fare.js';
import { calculateRentalFare, rentalTariffs } from '../src/booking/rentalFare.js';
import {
  createFareRouteToken,
  FARE_ROUTE_QUOTE_TTL_MS,
} from '../src/booking/routeQuote.js';
import { CustomerBookingService } from '../src/booking/service.js';
import type {
  BookingRecord,
  BookingRepository,
  CreateBookingInput,
  CreateBookingRecordInput,
  FareEstimate,
  ServiceTypeRecord,
} from '../src/booking/types.js';

class InMemoryBookingRepository implements BookingRepository {
  titaniumBalance = 1000;
  async getTitaniumBalance(): Promise<number> {
    return this.titaniumBalance;
  }
  async rescheduleBooking(
    customerId: string,
    bookingId: string,
    data: CreateBookingRecordInput,
  ): Promise<BookingRecord | null> {
    const entry = [...this.bookings.values()].find(
      (candidate) =>
        candidate.customerId === customerId &&
        candidate.record.id === bookingId &&
        candidate.record.status === 'REQUESTED' &&
        candidate.record.scheduledAt !== null,
    );
    if (!entry || entry.record.serviceType.code !== data.serviceType.code) return null;

    const previous = entry.record;
    const discount = Math.min(
      previous.titaniumDiscountAmount,
      data.fareEstimate.totalAmount,
    );
    const updatedEstimate: FareEstimate = {
      ...data.fareEstimate,
      totalAmount: Math.max(0, data.fareEstimate.totalAmount - discount),
      titaniumPointsRedeemed: previous.titaniumPointsRedeemed,
      titaniumDiscountAmount: discount,
    };
    entry.record = {
      ...this.createRecord(data.serviceType, data.request, updatedEstimate),
      id: previous.id,
      createdAt: previous.createdAt,
      titaniumPointsRedeemed: previous.titaniumPointsRedeemed,
      titaniumDiscountAmount: discount,
    };
    return entry.record;
  }
  readonly bookings = new Map<string, { customerId: string; requestHash: string; record: BookingRecord }>();
  createCount = 0;
  readonly serviceTypes = new Map<string, ServiceTypeRecord>([
    ['AUTO', { id: randomUUID(), code: 'AUTO', name: 'Auto' }],
    ['CAB_ECO_NON_AC', { id: randomUUID(), code: 'CAB_ECO_NON_AC', name: 'Ravero-Eco Non AC' }],
    ['CAB_ECO_AC', { id: randomUUID(), code: 'CAB_ECO_AC', name: 'Ravero-Eco AC' }],
    ['CAB_PREMIUM_NON_AC', { id: randomUUID(), code: 'CAB_PREMIUM_NON_AC', name: 'Premium Non AC' }],
    ['CAB_PREMIUM_AC', { id: randomUUID(), code: 'CAB_PREMIUM_AC', name: 'Premium AC' }],
    ['CAB_XL_NON_AC', { id: randomUUID(), code: 'CAB_XL_NON_AC', name: 'Ravero-XL Non AC' }],
    ['CAB_XL_AC', { id: randomUUID(), code: 'CAB_XL_AC', name: 'Ravero-XL AC' }],
  ]);

  async getActiveServiceType(code: string): Promise<ServiceTypeRecord | null> {
    return this.serviceTypes.get(code) ?? null;
  }

  async getIdempotentBooking(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<BookingRecord | null> {
    const existing = this.bookings.get(`${customerId}:${idempotencyKey}`);
    if (!existing) return null;
    if (existing.requestHash !== requestHash) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Request key reused.');
    }
    return existing.record;
  }

  async createBooking(data: CreateBookingRecordInput): Promise<BookingRecord> {
    const key = `${data.customerId}:${data.idempotencyKey}`;
    const existing = this.bookings.get(key);
    if (existing) {
      if (existing.requestHash !== data.requestHash) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Request key reused.');
      }
      return existing.record;
    }

    this.createCount += 1;
    const record = this.createRecord(data.serviceType, data.request, data.fareEstimate);
    this.bookings.set(key, {
      customerId: data.customerId,
      requestHash: data.requestHash,
      record,
    });
    return record;
  }

  async listBookings(customerId: string): Promise<BookingRecord[]> {
    return [...this.bookings.values()]
      .filter((entry) => entry.customerId === customerId)
      .map((entry) => entry.record);
  }

  async getBooking(customerId: string, bookingId: string): Promise<BookingRecord | null> {
    return (
      [...this.bookings.values()].find(
        (entry) => entry.customerId === customerId && entry.record.id === bookingId,
      )?.record ?? null
    );
  }

  async cancelBooking(customerId: string, bookingId: string): Promise<BookingRecord | null> {
    const entry = [...this.bookings.values()].find(
      (candidate) => candidate.customerId === customerId && candidate.record.id === bookingId,
    );
    if (!entry || entry.record.status !== 'REQUESTED') return null;
    entry.record.status = 'CANCELLED';
    return entry.record;
  }

  private createRecord(
    serviceType: ServiceTypeRecord,
    request: CreateBookingInput,
    fareEstimate: FareEstimate,
  ): BookingRecord {
    const now = new Date('2026-11-10T00:00:00.000Z');
    return {
      id: randomUUID(),
      status: 'REQUESTED',
      serviceType: { code: serviceType.code, name: serviceType.name },
      pickup: request.pickup,
      dropoff: request.dropoff,
      stops: request.stops,
      scheduledAt: request.scheduledAt ?? null,
      fareEstimate,
      paymentMode: 'CASH',
      paymentStatus: 'PENDING',
      titaniumPointsRedeemed: fareEstimate.titaniumPointsRedeemed ?? 0,
      titaniumDiscountAmount: fareEstimate.titaniumDiscountAmount ?? 0,
      rental: request.rental ?? false,
      rentalTripType: request.rentalTripType ?? 'ONE_WAY',
      waitingSessions: [],
      createdAt: now,
      updatedAt: now,
    };
  }
}

function createHarness() {
  const now = new Date('2026-11-10T00:00:00.000Z');
  const routeQuoteSecret = 'test-route-quote-secret';
  const repository = new InMemoryBookingRepository();
  const service = new CustomerBookingService(repository, {
    routeQuoteSecret,
    now: () => now,
  });
  const request: CreateBookingInput = {
    serviceTypeCode: 'AUTO',
    pickup: {
      label: 'Home',
      address: 'Banjara Hills, Hyderabad',
      latitude: 17.4123,
      longitude: 78.4482,
      placeId: 'pickup-place',
    },
    dropoff: {
      label: 'Charminar',
      address: 'Old City, Hyderabad',
      latitude: 17.3616,
      longitude: 78.4747,
      placeId: 'drop-place',
    },
    stops: [],
    fareRouteToken: createFareRouteToken({
      customerId: 'customer-1',
      origin: { latitude: 17.4123, longitude: 78.4482 },
      destination: { latitude: 17.3616, longitude: 78.4747 },
      distanceMeters: 13_500,
      durationSeconds: 2_400,
      profile: 'driving-car',
    }, routeQuoteSecret, now.getTime()),
  };
  return { repository, service, request, routeQuoteSecret, now };
}

test('rental tariffs use the configured cab rate and only explicitly accepted waiting duration', () => {
  const expectedRates = {
    CAB_ECO_NON_AC: [26, 2],
    CAB_ECO_AC: [28, 2],
    CAB_PREMIUM_NON_AC: [28, 2.5],
    CAB_PREMIUM_AC: [30, 2.5],
    CAB_XL_NON_AC: [33, 3],
    CAB_XL_AC: [35, 3],
  } as const;

  for (const [code, [rate, waitingRate]] of Object.entries(expectedRates)) {
    assert.equal(rentalTariffs[code as keyof typeof rentalTariffs].ratePaisePerKm / 100, rate);
    assert.equal(
      rentalTariffs[code as keyof typeof rentalTariffs].waitingPaisePerMinute / 100,
      waitingRate,
    );
    assert.equal(
      calculateRentalFare(30_000, code as keyof typeof rentalTariffs).totalAmount,
      rate * 30,
    );
  }

  assert.equal(calculateRentalFare(30_000, 'CAB_ECO_AC', 1_800).totalAmount, 900);
  assert.equal(calculateRentalFare(30_000, 'CAB_ECO_AC').totalAmount, 840);
  assert.equal(calculateRentalFare(30_000, 'CAB_ECO_AC', 0).waitingAmount, 0);
  assert.equal(
    calculateRentalFare(30_000, 'CAB_ECO_AC', 0, 27.5, 10).totalAmount,
    877.5,
  );
});

test('round-trip rental estimates charge the estimated outbound and return distance', async () => {
  const { service, request } = createHarness();
  const estimate = await service.estimate('customer-1', {
    ...request,
    serviceTypeCode: 'CAB_ECO_AC',
    rental: true,
    rentalTripType: 'ROUND_TRIP',
  });

  assert.equal(estimate.distanceMeters, 27_000);
  assert.equal(estimate.estimatedDurationSeconds, 4_800);
  assert.equal(estimate.distanceAmount, 756);
  assert.equal(estimate.totalAmount, 756);
  assert.equal(estimate.rentalTripType, 'ROUND_TRIP');
});

test('approved progressive Auto fares match all required distance boundaries', async () => {
  const { service, request, routeQuoteSecret, now } = createHarness();
  const boundaries: [number, number][] = [
    [1, 30],
    [1.59, 30],
    [1.6, 30],
    [1.61, 30.13],
    [2, 35.2],
    [3, 48.2],
    [4.99, 74.07],
    [5, 74.2],
    [5.01, 74.31],
    [9.99, 129.09],
    [10, 129.2],
    [10.01, 129.31],
    [12, 150.2],
    [15, 181.7],
    [19.99, 234.1],
    [20, 234.2],
    [20.01, 234.3],
    [25, 284.2],
  ];

  for (const [distanceKm, expectedTotal] of boundaries) {
    const fareRouteToken = createFareRouteToken({
      customerId: 'customer-1',
      origin: { latitude: 17.4123, longitude: 78.4482 },
      destination: { latitude: 17.3616, longitude: 78.4747 },
      distanceMeters: distanceKm * 1000,
      durationSeconds: 2_400,
      profile: 'driving-car',
    }, routeQuoteSecret, now.getTime());
    const estimate = await service.estimate('customer-1', { ...request, fareRouteToken });

    assert.equal(estimate.totalAmount, expectedTotal, `${distanceKm} km`);
    assert.equal(estimate.distanceKm, distanceKm);
    assert.equal(estimate.baseAmount, 30);
    assert.equal(estimate.estimatedDurationSeconds, 2_400);
    assert.equal(estimate.estimatedDurationMinutes, 40);
    assert.equal(estimate.timeAmount, 0);
    assert.equal(estimate.platformFeeAmount, 0);
    assert.equal(estimate.driverCommissionAmount, 0);
    assert.equal(estimate.isDevelopmentEstimate, false);
    assert.equal(estimate.roundingPolicy, 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL');
    assert.equal(estimate.expiresAt, '2026-11-10T00:10:00.000Z');
  }
});

test('Auto fare rejects absent, non-finite, zero, and negative route distances', () => {
  for (const distance of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.throws(
      () => calculateAutoFare(distance),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 400 && error.code === 'INVALID_ROUTE_DISTANCE',
    );
  }
});

test('Cab Tariff V3.0 applies progressive category-specific slabs', async () => {
  const { service, request, routeQuoteSecret, now } = createHarness();
  const tariffs = [
    { code: 'CAB_ECO_NON_AC', base: 110, rateFirst: 21, rateAfter: 13.5, at5: 152, at12: 299, at15: 339.5, at20: 407 },
    { code: 'CAB_ECO_AC', base: 120, rateFirst: 23, rateAfter: 14, at5: 166, at12: 327, at15: 369, at20: 439 },
    { code: 'CAB_PREMIUM_NON_AC', base: 130, rateFirst: 24, rateAfter: 14.5, at5: 178, at12: 346, at15: 389.5, at20: 462 },
    { code: 'CAB_PREMIUM_AC', base: 145, rateFirst: 27, rateAfter: 16, at5: 199, at12: 388, at15: 436, at20: 516 },
    { code: 'CAB_XL_NON_AC', base: 170, rateFirst: 29, rateAfter: 22, at5: 228, at12: 431, at15: 497, at20: 607 },
    { code: 'CAB_XL_AC', base: 190, rateFirst: 33, rateAfter: 26, at5: 256, at12: 487, at15: 565, at20: 695 },
  ] as const;

  for (const tariff of tariffs) {
    for (const [distanceKm, expectedTotal] of [
      [2, tariff.base],
      [3, tariff.base],
      [5, tariff.at5],
      [12, tariff.at12],
      [15, tariff.at15],
      [20, tariff.at20],
    ] as const) {
      const fareRouteToken = createFareRouteToken({
        customerId: 'customer-1',
        origin: { latitude: 17.4123, longitude: 78.4482 },
        destination: { latitude: 17.3616, longitude: 78.4747 },
        distanceMeters: distanceKm * 1000,
        durationSeconds: 2_400,
        profile: 'driving-car',
      }, routeQuoteSecret, now.getTime());
      const estimate = await service.estimate('customer-1', {
        ...request,
        serviceTypeCode: tariff.code,
        fareRouteToken,
      });

      assert.equal(estimate.totalAmount, expectedTotal, `${tariff.code} ${distanceKm} km`);
      assert.equal(estimate.baseAmount, tariff.base);
      assert.equal(estimate.distanceBreakdown?.[0].amount, tariff.base);
      assert.equal(estimate.platformFeeAmount, 0);
      assert.equal(estimate.driverCommissionAmount, 0);
    }

    const justPastFirstSlab = calculateCabFare(3_010, tariff.code);
    assert.equal(
      justPastFirstSlab.totalAmount,
      Number((tariff.base * 100 + tariff.rateFirst) / 100),
      `${tariff.code} applies the 3–12 km rate only to the extra 0.01 km`,
    );
    const justPastSecondSlab = calculateCabFare(12_010, tariff.code);
    assert.equal(
      justPastSecondSlab.totalAmount,
      tariff.at12 + Math.round(tariff.rateAfter) / 100,
      `${tariff.code} applies the above-12 km rate only beyond 12 km`,
    );
  }
});

test('Cab fare rejects invalid route distances', () => {
  for (const distance of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.throws(
      () => calculateCabFare(distance, 'CAB_ECO_NON_AC'),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 400 && error.code === 'INVALID_ROUTE_DISTANCE',
    );
  }
});

test('mid-ride AC activation applies AC rates only after the recorded distance', () => {
  const adjustment = calculateCabFareAfterAcActivation(15_000, 8_000, 'CAB_ECO_NON_AC');

  assert.equal(adjustment.acTariffCode, 'CAB_ECO_AC');
  assert.equal(adjustment.totalDistanceMeters, 15_000);
  assert.equal(adjustment.activationDistanceMeters, 8_000);
  assert.equal(adjustment.remainingDistanceMeters, 7_000);
  assert.equal(adjustment.originalFareAmount, 339.5);
  assert.equal(adjustment.fareBeforeActivationAmount, 215);
  assert.equal(adjustment.acRemainingFareAmount, 134);
  assert.equal(adjustment.finalFareAmount, 349);
  assert.deepEqual(
    adjustment.distanceBreakdown.map(({ label, amount }) => [label, amount]),
    [
      ['Initial fixed fare (first 3 km)', 110],
      ['Non-AC · 3–12 km at ₹21/km', 105],
      ['AC · 3–12 km at ₹23/km', 92],
      ['AC · Above 12 km at ₹14/km', 42],
    ],
  );
});

test('mid-ride AC activation maps every non-AC product to its matching AC tariff', () => {
  const tariffPairs = [
    { nonAc: 'CAB_ECO_NON_AC', ac: 'CAB_ECO_AC', expected: 349 },
    { nonAc: 'CAB_PREMIUM_NON_AC', ac: 'CAB_PREMIUM_AC', expected: 406 },
    { nonAc: 'CAB_XL_NON_AC', ac: 'CAB_XL_AC', expected: 525 },
  ] as const;

  for (const pair of tariffPairs) {
    const adjustment = calculateCabFareAfterAcActivation(15_000, 8_000, pair.nonAc);
    assert.equal(adjustment.acTariffCode, pair.ac);
    assert.equal(adjustment.finalFareAmount, pair.expected);
  }
});

test('mid-ride AC activation does not restart the fixed fare and validates route distance', () => {
  const earlyActivation = calculateCabFareAfterAcActivation(15_000, 2_000, 'CAB_ECO_NON_AC');
  const endActivation = calculateCabFareAfterAcActivation(15_000, 15_000, 'CAB_ECO_NON_AC');

  assert.equal(earlyActivation.finalFareAmount, 359);
  assert.equal(earlyActivation.distanceBreakdown[0].amount, 110);
  assert.equal(endActivation.finalFareAmount, endActivation.originalFareAmount);
  assert.throws(
    () => calculateCabFareAfterAcActivation(15_000, 15_001, 'CAB_ECO_NON_AC'),
    (error: unknown) => error instanceof AppError && error.code === 'INVALID_AC_ACTIVATION_DISTANCE',
  );
});

test('switching signed ORS alternatives recalculates and persists the selected route fare', async () => {
  const { service, request, routeQuoteSecret, now } = createHarness();
  const quoteFor = (distanceMeters: number) => createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: 17.4123, longitude: 78.4482 },
    destination: { latitude: 17.3616, longitude: 78.4747 },
    distanceMeters,
    durationSeconds: 2_400,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime());
  const shortRoute = { ...request, fareRouteToken: quoteFor(5_000) };
  const longRoute = { ...request, fareRouteToken: quoteFor(10_000) };

  assert.equal((await service.estimate('customer-1', shortRoute)).totalAmount, 74.2);
  assert.equal((await service.estimate('customer-1', longRoute)).totalAmount, 129.2);
  const booking = await service.create('customer-1', longRoute, 'selected-route-0001');
  assert.equal(booking.fareEstimate.distanceMeters, 10_000);
  assert.equal(booking.fareEstimate.totalAmount, 129.2);
});

test('fare route quotes are customer-, endpoint-, profile-, and expiry-bound', async () => {
  const { service, request, routeQuoteSecret, now } = createHarness();

  await assert.rejects(
    service.estimate('customer-2', request),
    (error: unknown) => error instanceof AppError && error.code === 'FARE_ROUTE_QUOTE_INVALID',
  );
  await assert.rejects(
    service.estimate('customer-1', {
      ...request,
      pickup: { ...request.pickup, latitude: 17.4 },
    }),
    (error: unknown) => error instanceof AppError && error.code === 'FARE_ROUTE_QUOTE_INVALID',
  );

  const expiredToken = createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: 17.4123, longitude: 78.4482 },
    destination: { latitude: 17.3616, longitude: 78.4747 },
    distanceMeters: 10_000,
    durationSeconds: 2_400,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime() - FARE_ROUTE_QUOTE_TTL_MS - 1);
  await assert.rejects(
    service.estimate('customer-1', { ...request, fareRouteToken: expiredToken }),
    (error: unknown) => error instanceof AppError && error.code === 'FARE_ROUTE_QUOTE_EXPIRED',
  );
});

test('booking preserves selected pickup and destination coordinates', async () => {
  const { service, request } = createHarness();

  const booking = await service.create('customer-1', request, 'request-key-coords');

  assert.deepEqual(booking.pickup, request.pickup);
  assert.deepEqual(booking.dropoff, request.dropoff);
});

test('rescheduling updates an existing scheduled booking without creating a duplicate', async () => {
  const { repository, service, request, routeQuoteSecret, now } = createHarness();
  const originalScheduledAt = new Date(now.getTime() + 60 * 60 * 1000);
  const original = await service.create(
    'customer-1',
    { ...request, scheduledAt: originalScheduledAt },
    'schedule-key-0001',
  );
  const updatedPickup = {
    ...request.pickup,
    address: 'Updated pickup, Hyderabad',
    latitude: 17.4201,
  };
  const updatedDropoff = {
    ...request.dropoff,
    address: 'Updated destination, Hyderabad',
    longitude: 78.4812,
  };
  const updatedScheduledAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const fareRouteToken = createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: updatedPickup.latitude!, longitude: updatedPickup.longitude! },
    destination: { latitude: updatedDropoff.latitude!, longitude: updatedDropoff.longitude! },
    distanceMeters: 15_000,
    durationSeconds: 2_700,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime());

  const updated = await service.reschedule('customer-1', original.id, {
    ...request,
    pickup: updatedPickup,
    dropoff: updatedDropoff,
    scheduledAt: updatedScheduledAt,
    fareRouteToken,
  });

  assert.equal(updated.id, original.id);
  assert.equal(updated.scheduledAt?.toISOString(), updatedScheduledAt.toISOString());
  assert.deepEqual(updated.pickup, updatedPickup);
  assert.deepEqual(updated.dropoff, updatedDropoff);
  assert.equal(updated.fareEstimate.distanceKm, 15);
  assert.equal((await service.list('customer-1')).length, 1);
  assert.equal(repository.createCount, 1);
});

test('booking requests are idempotent for a customer and reject key reuse with a different request', async () => {
  const { repository, service, request, routeQuoteSecret, now } = createHarness();

  const first = await service.create('customer-1', request, 'request-key-0001');
  const retry = await service.create('customer-1', request, 'request-key-0001');
  assert.equal(first.id, retry.id);
  const refreshedQuote = createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: request.pickup.latitude!, longitude: request.pickup.longitude! },
    destination: { latitude: request.dropoff.latitude!, longitude: request.dropoff.longitude! },
    distanceMeters: 13_500,
    durationSeconds: 2_400,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime());
  const retryWithFreshQuote = await service.create(
    'customer-1',
    { ...request, fareRouteToken: refreshedQuote },
    'request-key-0001',
  );
  assert.equal(first.id, retryWithFreshQuote.id);
  assert.equal(repository.createCount, 1);

  await assert.rejects(
    service.create(
      'customer-1',
      {
        ...request,
        dropoff: { ...request.dropoff, label: 'Airport', address: 'Shamshabad, Telangana' },
        fareRouteToken: 'different-request-route-token',
      },
      'request-key-0001',
    ),
    (error: unknown) =>
      error instanceof AppError && error.statusCode === 409 && error.code === 'IDEMPOTENCY_KEY_REUSED',
  );
});

test('booking reads are customer-scoped and pending bookings can be cancelled once', async () => {
  const { service, request } = createHarness();
  const booking = await service.create('customer-1', request, 'request-key-0002');

  assert.equal((await service.list('customer-2')).length, 0);
  await assert.rejects(
    service.get('customer-2', booking.id),
    (error: unknown) => error instanceof AppError && error.code === 'BOOKING_NOT_FOUND',
  );
  assert.equal((await service.cancel('customer-1', booking.id)).status, 'CANCELLED');
  await assert.rejects(
    service.cancel('customer-1', booking.id),
    (error: unknown) => error instanceof AppError && error.code === 'BOOKING_NOT_CANCELLABLE',
  );
});

test('unseeded or inactive service types cannot be estimated', async () => {
  const { repository, service, request } = createHarness();
  repository.serviceTypes.delete('AUTO');

  await assert.rejects(
    service.estimate('customer-1', request),
    (error: unknown) =>
      error instanceof AppError && error.statusCode === 400 && error.code === 'SERVICE_TYPE_UNAVAILABLE',
  );
});

test('retired ride categories and V2 Cab codes cannot be estimated', async () => {
  const { service, request } = createHarness();
  for (const retiredCode of ['TWO_WHEELER', 'CAB', 'CAB_GO_NON_AC', 'CAB_GO_AC']) {
    await assert.rejects(
      service.estimate('customer-1', { ...request, serviceTypeCode: retiredCode }),
      (error: unknown) => error instanceof AppError && error.code === 'SERVICE_TYPE_UNAVAILABLE',
    );
  }
});
