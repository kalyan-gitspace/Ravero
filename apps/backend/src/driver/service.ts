import { AppError } from '../errors/AppError.js';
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
  RentalWaitingAction,
} from './types.js';

export const DRIVER_MATCHING_RADIUS_KM = 5;
export const DRIVER_LOCATION_FRESHNESS_MS = 30 * 1000;
export const DRIVER_OFFER_EXPIRY_MS = 30 * 1000;

const allowedTransitions: Record<string, string[]> = {
  DRIVER_ARRIVING: ['ACCEPTED'],
  DRIVER_ARRIVED: ['DRIVER_ARRIVING'],
  TRIP_STARTED: ['DRIVER_ARRIVED'],
  TRIP_COMPLETED: ['TRIP_STARTED'],
  CANCELLED: ['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED'],
};

export class DriverService {
  constructor(
    private readonly repository: DriverRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getProfile(userId: string): Promise<DriverProfileRecord> {
    const profile = await this.repository.getProfile(userId);
    if (!profile) {
      throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    }
    return profile;
  }

  updateProfile(userId: string, input: DriverProfileUpdate): Promise<DriverProfileRecord> {
    return this.repository.updateProfile(userId, input);
  }

  updatePreferences(userId: string, input: DriverFilterPreferences): Promise<DriverProfileRecord> {
    return this.repository.updatePreferences(userId, input);
  }

  setAvailability(
    userId: string,
    isAvailable: boolean,
    coordinates: DriverCoordinates | null,
  ): Promise<DriverProfileRecord> {
    if (
      isAvailable &&
      (!coordinates ||
        !Number.isFinite(coordinates.latitude) ||
        coordinates.latitude < -90 ||
        coordinates.latitude > 90 ||
        !Number.isFinite(coordinates.longitude) ||
        coordinates.longitude < -180 ||
        coordinates.longitude > 180)
    ) {
      throw new AppError(400, 'DRIVER_LOCATION_REQUIRED', 'A valid current location is required to go online.');
    }
    return this.repository.setAvailability(userId, isAvailable, coordinates, this.now());
  }

  updateLocation(userId: string, coordinates: DriverCoordinates): Promise<void> {
    if (
      !Number.isFinite(coordinates.latitude) ||
      coordinates.latitude < -90 ||
      coordinates.latitude > 90 ||
      !Number.isFinite(coordinates.longitude) ||
      coordinates.longitude < -180 ||
      coordinates.longitude > 180
    ) {
      throw new AppError(400, 'DRIVER_LOCATION_INVALID', 'The location coordinates are invalid.');
    }
    if (coordinates.accuracy !== undefined && (!Number.isFinite(coordinates.accuracy) || coordinates.accuracy < 0)) {
      throw new AppError(400, 'DRIVER_LOCATION_INVALID', 'The location accuracy is invalid.');
    }
    if (coordinates.timestamp) {
      const timestamp = new Date(coordinates.timestamp);
      if (
        !Number.isFinite(timestamp.getTime()) ||
        timestamp.getTime() > this.now().getTime() + 30_000 ||
        timestamp.getTime() < this.now().getTime() - 30_000
      ) {
        throw new AppError(400, 'DRIVER_LOCATION_STALE', 'The device location timestamp is stale or invalid.');
      }
    }
    return this.repository.updateLocation(userId, coordinates, this.now());
  }

  listRequests(userId: string): Promise<DriverRideRequest[]> {
    return this.repository.listRequests(
      userId,
      this.now(),
      DRIVER_MATCHING_RADIUS_KM,
      DRIVER_LOCATION_FRESHNESS_MS,
      DRIVER_OFFER_EXPIRY_MS,
    );
  }

  acceptRequest(userId: string, bookingId: string): Promise<DriverRideRecord> {
    return this.repository.acceptRequest(
      userId,
      bookingId,
      this.now(),
      DRIVER_MATCHING_RADIUS_KM,
      DRIVER_LOCATION_FRESHNESS_MS,
      DRIVER_OFFER_EXPIRY_MS,
    );
  }

  rejectRequest(userId: string, bookingId: string): Promise<void> {
    return this.repository.rejectRequest(userId, bookingId, this.now(), DRIVER_OFFER_EXPIRY_MS);
  }

  updateRideStatus(userId: string, bookingId: string, status: string): Promise<DriverRideRecord> {
    const allowedFrom = allowedTransitions[status];
    if (!allowedFrom) {
      throw new AppError(400, 'RIDE_STATUS_INVALID', 'The requested ride status is not supported.');
    }
    return this.repository.updateRideStatus(userId, bookingId, status, allowedFrom, this.now());
  }

  respondToRentalWaiting(
    userId: string,
    bookingId: string,
    waitingSessionId: string,
    action: RentalWaitingAction,
  ) {
    return this.repository.respondToRentalWaiting(
      userId,
      bookingId,
      waitingSessionId,
      action,
      this.now(),
    );
  }

  finalizeRentalFare(
    userId: string,
    bookingId: string,
    actualDistanceMeters: number,
    tollsAmount: number,
    parkingAmount: number,
  ): Promise<DriverRideRecord> {
    if (
      !Number.isSafeInteger(actualDistanceMeters) ||
      actualDistanceMeters <= 0 ||
      actualDistanceMeters > 10_000_000 ||
      !Number.isFinite(tollsAmount) ||
      tollsAmount < 0 ||
      !Number.isFinite(parkingAmount) ||
      parkingAmount < 0
    ) {
      throw new AppError(400, 'RENTAL_FARE_INPUT_INVALID', 'Enter a valid actual distance, toll, and parking amount.');
    }
    return this.repository.finalizeRentalFare(
      userId,
      bookingId,
      actualDistanceMeters,
      tollsAmount,
      parkingAmount,
      this.now(),
    );
  }

  async activateAirConditioning(
    userId: string,
    bookingId: string,
    distanceTravelledMeters: number,
  ): Promise<DriverFareActivationRecord> {
    if (
      !Number.isSafeInteger(distanceTravelledMeters) ||
      distanceTravelledMeters < 0 ||
      distanceTravelledMeters > 10_000_000
    ) {
      throw new AppError(400, 'INVALID_AC_ACTIVATION_DISTANCE', 'A non-negative whole-meter ride distance is required.');
    }
    return this.repository.activateAirConditioning(
      userId,
      bookingId,
      distanceTravelledMeters,
      this.now(),
    );
  }

  listRides(userId: string): Promise<DriverRideRecord[]> {
    return this.repository.listRides(userId);
  }

  getEarnings(userId: string): Promise<DriverEarnings> {
    return this.repository.getEarnings(userId, this.now());
  }

  getNotifications(userId: string): Promise<DriverNotification[]> {
    return this.repository.getNotifications(userId);
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    const updated = await this.repository.markNotificationRead(userId, notificationId);
    if (!updated) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification was not found.');
    }
  }
}
