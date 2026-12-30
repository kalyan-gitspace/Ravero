import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../src/errors/AppError.js';
import {
  classifyTargetRide,
  istDateKey,
  istMidnightUtcMs,
  matchesDriverFilters,
} from '../src/driver/prismaRepository.js';
import {
  DRIVER_LOCATION_FRESHNESS_MS,
  DRIVER_MATCHING_RADIUS_KM,
  DRIVER_OFFER_EXPIRY_MS,
  DriverService,
} from '../src/driver/service.js';
import type {
  DriverCoordinates,
  DriverFareActivationRecord,
  DriverEarnings,
  DriverNotification,
  DriverProfileRecord,
  DriverProfileUpdate,
  DriverFilterPreferences,
  DriverRepository,
  DriverRideRecord,
  DriverRideRequest,
} from '../src/driver/types.js';

class FakeDriverRepository implements DriverRepository {
  calls: { method: string; args: unknown[] }[] = [];
  notificationExists = true;

  async getProfile(_userId: string): Promise<DriverProfileRecord | null> {
    this.calls.push({ method: 'getProfile', args: [_userId] });
    return null;
  }
  async updateProfile(userId: string, input: DriverProfileUpdate): Promise<DriverProfileRecord> {
    this.calls.push({ method: 'updateProfile', args: [userId, input] });
    throw new Error('not used');
  }
  async updatePreferences(userId: string, input: DriverFilterPreferences): Promise<DriverProfileRecord> {
    this.calls.push({ method: 'updatePreferences', args: [userId, input] });
    return {
      id: 'profile-1',
      userId,
      phone: '+919999999999',
      fullName: 'Test Pilot',
      accountStatus: 'ACTIVE',
      isPhoneVerified: true,
      verificationStatus: 'APPROVED',
      isAvailable: true,
      dutyStartedAt: new Date('2026-03-01T04:00:00.000Z'),
      getRides: input.getRides,
      getParcels: input.getParcels,
      preferredRegions: input.preferredRegions,
      returnLocation: input.returnLocation,
      returnLocationRadiusKm: input.returnLocationRadiusKm,
      currentLatitude: 17.38,
      currentLongitude: 78.48,
      locationUpdatedAt: new Date('2026-03-01T10:00:00.000Z'),
      driverLicenseNumber: null,
      documents: [],
      vehicle: null,
    };
  }
  async setAvailability(
    userId: string,
    isAvailable: boolean,
    coordinates: DriverCoordinates | null,
    now: Date,
  ): Promise<DriverProfileRecord> {
    this.calls.push({ method: 'setAvailability', args: [userId, isAvailable, coordinates, now] });
    throw new Error('not used');
  }
  async updateLocation(userId: string, coordinates: DriverCoordinates, now: Date): Promise<void> {
    this.calls.push({ method: 'updateLocation', args: [userId, coordinates, now] });
  }
  async listRequests(
    ...args: [string, Date, number, number, number]
  ): Promise<DriverRideRequest[]> {
    this.calls.push({ method: 'listRequests', args });
    return [];
  }
  async acceptRequest(
    ...args: [string, string, Date, number, number, number]
  ): Promise<DriverRideRecord> {
    this.calls.push({ method: 'acceptRequest', args });
    return {
      id: args[1],
      status: 'ACCEPTED',
      pickup: { label: 'Pickup', address: 'Pickup address' },
      dropoff: { label: 'Dropoff', address: 'Dropoff address' },
      distanceKm: 1,
      estimatedDurationMinutes: 5,
      estimatedFare: 30,
      paymentStatus: 'PENDING',
      createdAt: args[2],
      completedAt: null,
    };
  }
  async rejectRequest(
    ...args: [string, string, Date, number]
  ): Promise<void> {
    this.calls.push({ method: 'rejectRequest', args });
  }
  async updateRideStatus(
    ...args: [string, string, string, string[], Date]
  ): Promise<DriverRideRecord> {
    this.calls.push({ method: 'updateRideStatus', args });
    throw new Error('not used');
  }
  async activateAirConditioning(
    ...args: [string, string, number, Date]
  ): Promise<DriverFareActivationRecord> {
    this.calls.push({ method: 'activateAirConditioning', args });
    return {
      bookingId: args[1],
      nonAcServiceTypeCode: 'CAB_ECO_NON_AC',
      acServiceTypeCode: 'CAB_ECO_AC',
      activationDistanceMeters: args[2],
      totalDistanceMeters: 15_000,
      remainingDistanceMeters: 15_000 - args[2],
      originalFareAmount: 339.5,
      fareBeforeActivationAmount: 215,
      acRemainingFareAmount: 134,
      finalFareAmount: 349,
      fareBreakdown: [],
      createdAt: args[3],
    };
  }
  async listRides(userId: string): Promise<DriverRideRecord[]> {
    this.calls.push({ method: 'listRides', args: [userId] });
    return [];
  }
  async getEarnings(userId: string, now: Date): Promise<DriverEarnings> {
    this.calls.push({ method: 'getEarnings', args: [userId, now] });
    throw new Error('not used');
  }
  async getNotifications(userId: string): Promise<DriverNotification[]> {
    this.calls.push({ method: 'getNotifications', args: [userId] });
    return [];
  }
  async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    this.calls.push({ method: 'markNotificationRead', args: [userId, notificationId] });
    return this.notificationExists;
  }
}

test('IST duty dates and midnight boundaries are calculated from UTC timestamps', () => {
  assert.equal(istDateKey(new Date('2026-12-28T18:29:59.000Z')), '2026-12-28');
  assert.equal(istDateKey(new Date('2026-12-28T18:30:00.000Z')), '2026-12-29');
  assert.equal(
    new Date(istMidnightUtcMs('2026-12-29')).toISOString(),
    '2026-12-28T18:30:00.000Z',
  );
});

test('saved geographical filters support region and unrestricted matching', () => {
  const booking = {
    isRental: false,
    serviceType: { code: 'AUTO' },
    pickupAddress: { latitude: 17.38, longitude: 78.54 },
    dropoffAddress: { latitude: 17.39, longitude: 78.55 },
  };
  const polygon = {
    type: 'Polygon',
    coordinates: [[[78.54, 17.38], [78.56, 17.38], [78.56, 17.40], [78.54, 17.40], [78.54, 17.38]]],
  };
  assert.equal(matchesDriverFilters({
    getRides: true,
    getParcels: true,
    preferredRegions: [{ name: 'LB Nagar', boundary: polygon }],
    returnLocation: null,
    returnLocationRadiusKm: 5,
  }, booking), true);
  assert.equal(matchesDriverFilters({
    getRides: true,
    getParcels: true,
    preferredRegions: [],
    returnLocation: null,
    returnLocationRadiusKm: 5,
  }, booking), true);
});

test('target ride matching classifies direct, progress, neutral, and away rides', () => {
  const driver = { latitude: 17.385, longitude: 78.4867 };
  const target = {
    name: 'Gachibowli',
    address: 'Gachibowli',
    latitude: 17.4401,
    longitude: 78.3489,
  };
  assert.equal(classifyTargetRide(driver, { latitude: 17.438, longitude: 78.350 }, target).category, 'DIRECT_TARGET');
  assert.equal(classifyTargetRide(driver, { latitude: 17.40, longitude: 78.42 }, target).category, 'STRONG_PROGRESS');
  assert.equal(classifyTargetRide(driver, { latitude: 17.395, longitude: 78.45 }, target).category, 'PARTIAL_PROGRESS');
  assert.equal(classifyTargetRide(driver, driver, target).category, 'NEUTRAL');
  assert.equal(classifyTargetRide(driver, { latitude: 17.33, longitude: 78.55 }, target).category, 'AWAY_FROM_TARGET');
  assert.equal(classifyTargetRide(driver, { latitude: 17.438, longitude: 78.350 }, null).category, 'NEUTRAL');
});

test('driver cannot go online without valid location coordinates', async () => {
  const repository = new FakeDriverRepository();
  const service = new DriverService(repository);

  assert.throws(
    () => service.setAvailability('driver-1', true, null),
    (error: unknown) => error instanceof AppError && error.code === 'DRIVER_LOCATION_REQUIRED',
  );
  assert.throws(
    () => service.setAvailability('driver-1', true, { latitude: 91, longitude: 78 }),
    (error: unknown) => error instanceof AppError && error.code === 'DRIVER_LOCATION_REQUIRED',
  );
  assert.equal(repository.calls.length, 0);
});

test('driver filter preferences are persisted through the authenticated service', async () => {
  const repository = new FakeDriverRepository();
  const service = new DriverService(repository);
  const preferences: DriverFilterPreferences = {
    getRides: true,
    getParcels: false,
    preferredRegions: [],
    returnLocation: null,
    returnLocationRadiusKm: 5,
  };

  const profile = await service.updatePreferences('driver-1', preferences);

  assert.equal(profile.getRides, true);
  assert.equal(profile.getParcels, false);
  assert.deepEqual(repository.calls[0], {
    method: 'updatePreferences',
    args: ['driver-1', preferences],
  });
});

test('ride matching uses the agreed radius, freshness, and offer expiry', async () => {
  const repository = new FakeDriverRepository();
  const now = new Date('2026-03-01T10:00:00.000Z');
  const service = new DriverService(repository, () => now);

  await service.listRequests('driver-1');
  await service.acceptRequest('driver-1', 'booking-1');

  assert.deepEqual(repository.calls[0], {
    method: 'listRequests',
    args: [
      'driver-1',
      now,
      DRIVER_MATCHING_RADIUS_KM,
      DRIVER_LOCATION_FRESHNESS_MS,
      DRIVER_OFFER_EXPIRY_MS,
    ],
  });
  assert.deepEqual(repository.calls[1], {
    method: 'acceptRequest',
    args: [
      'driver-1',
      'booking-1',
      now,
      DRIVER_MATCHING_RADIUS_KM,
      DRIVER_LOCATION_FRESHNESS_MS,
      DRIVER_OFFER_EXPIRY_MS,
    ],
  });
});

test('ride transitions reject unsupported states before persistence', async () => {
  const repository = new FakeDriverRepository();
  const service = new DriverService(repository);

  assert.throws(
    () => service.updateRideStatus('driver-1', 'booking-1', 'ACCEPTED'),
    (error: unknown) => error instanceof AppError && error.code === 'RIDE_STATUS_INVALID',
  );
  assert.equal(repository.calls.length, 0);
});

test('AC activation records the driver-reported trip progress and rejects invalid distance', async () => {
  const repository = new FakeDriverRepository();
  const now = new Date('2026-03-01T10:00:00.000Z');
  const service = new DriverService(repository, () => now);

  await assert.rejects(
    service.activateAirConditioning('driver-1', 'booking-1', -1),
    (error: unknown) => error instanceof AppError && error.code === 'INVALID_AC_ACTIVATION_DISTANCE',
  );
  assert.equal(repository.calls.length, 0);

  const activation = await service.activateAirConditioning('driver-1', 'booking-1', 8_000);
  assert.equal(activation.activationDistanceMeters, 8_000);
  assert.deepEqual(repository.calls[0], {
    method: 'activateAirConditioning',
    args: ['driver-1', 'booking-1', 8_000, now],
  });
});

test('notification read updates are scoped and report missing notifications', async () => {
  const repository = new FakeDriverRepository();
  const service = new DriverService(repository);

  await service.markNotificationRead('driver-1', 'notification-1');
  repository.notificationExists = false;
  await assert.rejects(
    service.markNotificationRead('driver-1', 'notification-2'),
    (error: unknown) => error instanceof AppError && error.code === 'NOTIFICATION_NOT_FOUND',
  );
});
