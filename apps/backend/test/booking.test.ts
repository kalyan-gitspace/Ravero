import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { AppError } from '../src/errors/AppError.js';
import {
  calculateAutoFare,
  calculateCabFare,
  calculateCabFareAfterAcActivation,
  calculateTwoWheelerFare,
} from '../src/booking/fare.js';
import { calculateRentalFare } from '../src/booking/rentalFare.js';
import { RENTAL_PACKAGE_PRICES_PAISE } from '@ravero/shared';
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
    ['BIKE', { id: randomUUID(), code: 'BIKE', name: 'Bike' }],
    ['SCOOTY', { id: randomUUID(), code: 'SCOOTY', name: 'Scooty' }],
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
      rentalPackageHours: request.rentalPackageHours ?? 2,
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

test('Rental package lookup and independent overage charges', () => {
  assert.equal(calculateRentalFare(20_000, 'CAB_ECO_AC', 2, 110 * 60).packageFare, 695);
  assert.equal(calculateRentalFare(25_000, 'CAB_ECO_AC', 2, 110 * 60).totalAmount, 765);
  assert.equal(calculateRentalFare(18_000, 'CAB_ECO_AC', 2, 150 * 60).totalAmount, 815);
  assert.equal(calculateRentalFare(25_000, 'CAB_ECO_AC', 2, 150 * 60).totalAmount, 885);
  assert.equal(calculateRentalFare(25_000, 'CAB_ECO_AC', 2, 120 * 60).extraTimeAmount, 0);
});

test('all 12 rental packages have exact Eco, Premium, and XL prices', () => {
  const codes = [
    ['ECO', 'CAB_ECO_AC'],
    ['PREMIUM', 'CAB_PREMIUM_AC'],
    ['XL', 'CAB_XL_AC'],
  ] as const;
  for (const [category, code] of codes) {
    for (let hours = 1; hours <= 12; hours += 1) {
      const fare = calculateRentalFare(0, code, hours, hours * 60 * 60);
      assert.equal(fare.packageFare, RENTAL_PACKAGE_PRICES_PAISE[category][hours - 1] / 100);
      assert.equal(fare.includedKm, hours * 10);
    }
  }
});

test('Rental estimates reject Non-AC Cab categories', async () => {
  const { service, request } = createHarness();
  await assert.rejects(
    service.estimate('customer-1', {
      ...request,
      serviceTypeCode: 'CAB_ECO_NON_AC',
      rental: true,
      rentalPackageHours: 2,
    }),
    (error: unknown) => error instanceof AppError && error.code === 'RENTAL_AC_REQUIRED',
  );
});

test('2-hour rental estimates use the package fare instead of route distance tariffs', async () => {
  const { service, request } = createHarness();
  const estimate = await service.estimate('customer-1', {
    ...request,
    serviceTypeCode: 'CAB_ECO_AC',
    rental: true,
    rentalPackageHours: 2,
  });

  assert.equal(estimate.distanceMeters, 13_500);
  assert.equal(estimate.estimatedDurationSeconds, 7_200);
  assert.equal(estimate.rentalPackageFare, 695);
  assert.equal(estimate.totalAmount, 695);
  assert.equal(estimate.rentalPackageHours, 2);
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

test('Bike and Scooty use exact progressive slabs, fractional distances, and zero pilot fee', async () => {
  const { service, request, routeQuoteSecret, now } = createHarness();
  const examples = {
    BIKE: [
      [2, 28],
      [5, 49],
      [10, 84],
      [11, 92],
      [15, 124],
      [19, 158],
      [24, 200.5],
      [25, 209],
      [34, 285.5],
      [42, 353.5],
      [2.27, 29.89],
      [10.7, 89.6],
      [16.53, 137.01],
      [2.01, 28.07],
      [10.01, 84.08],
      [15.01, 124.09],
      [25.01, 209.09],
      [2.125, 28.88],
    ],
    SCOOTY: [
      [2, 32],
      [5, 65],
      [10, 120],
      [11, 129],
      [15, 165],
      [19, 201],
      [24, 246],
      [25, 255],
      [34, 336],
      [42, 408],
      [2.27, 34.97],
      [10.7, 126.3],
      [16.53, 178.77],
      [2.01, 32.11],
      [10.01, 120.09],
      [2.125, 33.38],
    ],
  } as const;

  const expectedTariffs = {
    BIKE: {
      baseFarePaise: 2_800,
      slabs: [
        { upperBoundCm: 1_000_000, label: '2–10 km', ratePaisePerKm: 700 },
        { upperBoundCm: 1_500_000, label: '10–15 km', ratePaisePerKm: 800 },
        { upperBoundCm: Number.POSITIVE_INFINITY, label: 'Above 15 km', ratePaisePerKm: 850 },
      ],
    },
    SCOOTY: {
      baseFarePaise: 3_200,
      slabs: [
        { upperBoundCm: 1_000_000, label: '2–10 km', ratePaisePerKm: 1_100 },
        { upperBoundCm: Number.POSITIVE_INFINITY, label: 'Above 10 km', ratePaisePerKm: 900 },
      ],
    },
  } as const;
  const expectedBreakdown = (
    serviceTypeCode: 'BIKE' | 'SCOOTY',
    distanceKm: number,
  ) => {
    const tariff = expectedTariffs[serviceTypeCode];
    const distanceCm = Math.round(distanceKm * 100_000);
    const denominator = 100_000n;
    let previousUpperBoundCm = 200_000;
    let distancePaiseNumerator = 0n;
    const slabs: {
      label: string;
      distanceCm: number;
      ratePaisePerKm: number;
      numerator: bigint;
    }[] = [];

    for (const slab of tariff.slabs) {
      const slabDistanceCm = Math.max(
        0,
        Math.min(distanceCm, slab.upperBoundCm) - previousUpperBoundCm,
      );
      if (slabDistanceCm > 0) {
        const numerator = BigInt(slabDistanceCm) * BigInt(slab.ratePaisePerKm);
        distancePaiseNumerator += numerator;
        slabs.push({
          label: slab.label,
          distanceCm: slabDistanceCm,
          ratePaisePerKm: slab.ratePaisePerKm,
          numerator,
        });
      }
      previousUpperBoundCm = slab.upperBoundCm;
    }

    const totalDistancePaise = (distancePaiseNumerator + denominator / 2n) / denominator;
    const roundedSlabAmounts = slabs.map((slab) =>
      Number((slab.numerator + denominator / 2n) / denominator),
    );
    if (roundedSlabAmounts.length > 0) {
      const roundedSlabTotal = roundedSlabAmounts.reduce((sum, amount) => sum + amount, 0);
      roundedSlabAmounts[roundedSlabAmounts.length - 1] +=
        Number(totalDistancePaise) - roundedSlabTotal;
    }

    return [
      {
        label: 'First 2 km fixed fare',
        distanceKm: Math.min(distanceCm, 200_000) / 100_000,
        ratePerKm: null,
        amount: tariff.baseFarePaise / 100,
      },
      ...slabs.map((slab, index) => {
        const ratePerKm = slab.ratePaisePerKm / 100;
        const formattedRate = slab.ratePaisePerKm % 100 === 0
          ? ratePerKm.toFixed(0)
          : ratePerKm.toFixed(2);
        return {
          label: `${slab.label} at ₹${formattedRate}/km`,
          distanceKm: slab.distanceCm / 100_000,
          ratePerKm,
          amount: roundedSlabAmounts[index] / 100,
        };
      }),
    ];
  };

  for (const [serviceTypeCode, fares] of Object.entries(examples)) {
    for (const [distanceKm, expectedTotal] of fares) {
      const fareRouteToken = createFareRouteToken({
        customerId: 'customer-1',
        origin: { latitude: request.pickup.latitude!, longitude: request.pickup.longitude! },
        destination: { latitude: request.dropoff.latitude!, longitude: request.dropoff.longitude! },
        distanceMeters: distanceKm * 1000,
        durationSeconds: 2_400,
        profile: 'driving-car',
      }, routeQuoteSecret, now.getTime());
      const estimate = await service.estimate('customer-1', {
        ...request,
        serviceTypeCode,
        fareRouteToken,
      });

      assert.equal(estimate.totalAmount, expectedTotal, `${serviceTypeCode} ${distanceKm} km`);
      assert.equal(estimate.platformFeeAmount, 0);
      assert.equal(estimate.driverCommissionAmount, 0);
      assert.equal(
        estimate.distanceBreakdown?.reduce((sum, item) => sum + item.amount, 0),
        expectedTotal,
      );
      assert.deepEqual(
        estimate.distanceBreakdown?.map(({ label, distanceKm: slabKm, ratePerKm, amount }) => ({
          label,
          distanceKm: slabKm,
          ratePerKm,
          amount,
        })),
        expectedBreakdown(serviceTypeCode as 'BIKE' | 'SCOOTY', distanceKm),
        `${serviceTypeCode} ${distanceKm} km slab statements`,
      );
    }
  }

  assert.throws(
    () => calculateTwoWheelerFare(undefined, 'BIKE'),
    (error: unknown) =>
      error instanceof AppError && error.statusCode === 400 && error.code === 'INVALID_ROUTE_DISTANCE',
  );
  for (const distance of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.throws(
      () => calculateTwoWheelerFare(distance, 'SCOOTY'),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 400 && error.code === 'INVALID_ROUTE_DISTANCE',
    );
  }
});

test('Bike and Scooty bookings persist service identity and redeem Titanium Points idempotently', async () => {
  const { repository, service, request, routeQuoteSecret, now } = createHarness();
  const fiveKmToken = createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: request.pickup.latitude!, longitude: request.pickup.longitude! },
    destination: { latitude: request.dropoff.latitude!, longitude: request.dropoff.longitude! },
    distanceMeters: 5_000,
    durationSeconds: 1_200,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime());

  const fareWithoutPoints = await service.estimate('customer-1', {
    ...request,
    serviceTypeCode: 'BIKE',
    fareRouteToken: fiveKmToken,
  });
  assert.equal(fareWithoutPoints.totalAmount, 49);

  const bikeRequest = {
    ...request,
    serviceTypeCode: 'BIKE',
    fareRouteToken: fiveKmToken,
    titaniumPoints: 2,
  };
  const bikeBooking = await service.create('customer-1', bikeRequest, 'bike-booking-key-0001');
  const bikeRetry = await service.create('customer-1', bikeRequest, 'bike-booking-key-0001');
  assert.equal(bikeBooking.serviceType.code, 'BIKE');
  assert.equal(bikeBooking.fareEstimate.totalAmount, 48);
  assert.equal(bikeBooking.titaniumPointsRedeemed, 2);
  assert.equal(bikeBooking.titaniumDiscountAmount, 1);
  assert.equal(bikeRetry.id, bikeBooking.id);

  const scootyBooking = await service.create(
    'customer-1',
    { ...request, serviceTypeCode: 'SCOOTY', fareRouteToken: fiveKmToken },
    'scooty-booking-key-0001',
  );
  assert.equal(scootyBooking.serviceType.code, 'SCOOTY');
  assert.equal(scootyBooking.fareEstimate.totalAmount, 65);
  assert.equal(repository.createCount, 2);
  assert.deepEqual(
    (await service.list('customer-1')).map((booking) => booking.serviceType.code).sort(),
    ['BIKE', 'SCOOTY'],
  );

  const bike34KmToken = createFareRouteToken({
    customerId: 'customer-1',
    origin: { latitude: request.pickup.latitude!, longitude: request.pickup.longitude! },
    destination: { latitude: request.dropoff.latitude!, longitude: request.dropoff.longitude! },
    distanceMeters: 34_000,
    durationSeconds: 2_400,
    profile: 'driving-car',
  }, routeQuoteSecret, now.getTime());
  const longBikeBooking = await service.create(
    'customer-1',
    { ...request, serviceTypeCode: 'BIKE', fareRouteToken: bike34KmToken },
    'bike-booking-key-0034',
  );
  assert.equal(longBikeBooking.fareEstimate.totalAmount, 285.5);
  assert.deepEqual(
    longBikeBooking.fareEstimate.distanceBreakdown.map(({ label, distanceKm, amount }) => [
      label,
      distanceKm,
      amount,
    ]),
    [
      ['First 2 km fixed fare', 2, 28],
      ['2–10 km at ₹7/km', 8, 56],
      ['10–15 km at ₹8/km', 5, 40],
      ['Above 15 km at ₹8.50/km', 19, 161.5],
    ],
  );

  const cappedEstimate = await service.estimate('customer-1', {
    ...request,
    serviceTypeCode: 'BIKE',
    fareRouteToken: fiveKmToken,
    titaniumPoints: 200,
  });
  assert.equal(cappedEstimate.titaniumPointsRedeemed, 98);
  assert.equal(cappedEstimate.titaniumDiscountAmount, 49);
  assert.equal(cappedEstimate.totalAmount, 0);

  const removedPointsEstimate = await service.estimate('customer-1', {
    ...request,
    serviceTypeCode: 'BIKE',
    fareRouteToken: fiveKmToken,
  });
  assert.equal(removedPointsEstimate.totalAmount, 49);
  assert.equal(removedPointsEstimate.titaniumPointsRedeemed, undefined);
  assert.equal(removedPointsEstimate.titaniumDiscountAmount, undefined);

  repository.titaniumBalance = 4;
  await assert.rejects(
    service.estimate('customer-1', {
      ...request,
      serviceTypeCode: 'BIKE',
      fareRouteToken: fiveKmToken,
      titaniumPoints: 5,
    }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'TITANIUM_POINTS_INSUFFICIENT',
  );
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

test('unseeded Bike and Scooty service records reproduce the unavailable estimate error', async () => {
  const { repository, service, request } = createHarness();
  repository.serviceTypes.delete('BIKE');
  repository.serviceTypes.delete('SCOOTY');

  for (const serviceTypeCode of ['BIKE', 'SCOOTY']) {
    await assert.rejects(
      service.estimate('customer-1', { ...request, serviceTypeCode }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 400 &&
        error.code === 'SERVICE_TYPE_UNAVAILABLE',
      `${serviceTypeCode} estimate must fail when its service record is missing`,
    );
  }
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
