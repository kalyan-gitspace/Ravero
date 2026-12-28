export interface DriverDocumentSummary {
  type: string;
  documentNumber: string | null;
  status: string;
  expiryDate: Date | null;
}

export interface DriverVehicleSummary {
  id: string;
  make: string;
  model: string;
  year: number;
  color: string;
  plateNumber: string;
  registrationNumber: string;
  categoryCode: string;
  status: string;
  documents: DriverDocumentSummary[];
}

export interface DriverProfileRecord {
  id: string;
  userId: string;
  phone: string;
  fullName: string | null;
  accountStatus: string;
  isPhoneVerified: boolean;
  verificationStatus: string;
  isAvailable: boolean;
  dutyStartedAt: Date | null;
  dutyDate: string | null;
  cumulativeDutyMs: number;
  getRides: boolean;
  getParcels: boolean;
  preferredRegions: unknown[];
  returnLocation: {
    name: string;
    address: string;
    placeId?: string;
    latitude: number;
    longitude: number;
  } | null;
  returnLocationRadiusKm: number;
  regionCards: unknown[];
  returnLocationCards: unknown[];
  activeFilterType: 'REGION' | 'RETURN_LOCATION' | null;
  activeFilterCardId: string | null;
  currentLatitude: number | null;
  currentLongitude: number | null;
  locationUpdatedAt: Date | null;
  driverLicenseNumber: string | null;
  documents: DriverDocumentSummary[];
  vehicle: DriverVehicleSummary | null;
}

export interface DriverProfileUpdate {
  fullName?: string;
  driverLicenseNumber?: string;
  vehicle?: {
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    registrationNumber: string;
    serviceTypeCode?: string;
  };
}

export interface DriverFilterPreferences {
  getRides: boolean;
  getParcels: boolean;
  preferredRegions: unknown[];
  returnLocation: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  } | null;
  returnLocationRadiusKm: number;
  regionCards: unknown[];
  returnLocationCards: unknown[];
  activeFilterType: 'REGION' | 'RETURN_LOCATION' | null;
  activeFilterCardId: string | null;
}

export interface DriverCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
  heading?: number;
  speed?: number;
  timestamp?: string;
  activeRideId?: string;
}

export interface DriverRideRequest {
  id: string;
  isRental: boolean;
  rentalPackageHours: number;
  rentalIncludedKm?: number;
  rentalOriginalDistanceMeters?: number;
  rentalOriginalDestinationLatitude?: number;
  rentalOriginalDestinationLongitude?: number;
  serviceTypeName: string;
  pickup: { label: string; address: string; latitude: number; longitude: number };
  dropoff: { label: string; address: string; latitude: number; longitude: number };
  distanceMeters: number;
  distanceKm: number;
  estimatedDurationSeconds: number;
  estimatedDurationMinutes: number;
  estimatedFare: number;
  currency: 'INR';
  createdAt: Date;
  expiresAt: Date;
}

export interface DriverRideRecord {
  id: string;
  status: string;
  pickup: { label: string; address: string; latitude: number; longitude: number };
  dropoff: { label: string; address: string; latitude: number; longitude: number };
  distanceKm: number;
  estimatedDurationMinutes: number;
  estimatedFare: number;
  isRental: boolean;
  rentalPackageHours: number;
  rentalIncludedKm?: number;
  rentalOriginalDistanceMeters?: number;
  rentalOriginalDestinationLatitude?: number;
  rentalOriginalDestinationLongitude?: number;
  waitingSessions: {
    id: string;
    status: string;
    requestedAt: Date;
    acceptedAt: Date | null;
    endedAt: Date | null;
    durationSeconds: number;
    chargeAmount: number;
  }[];
  paymentStatus: string;
  createdAt: Date;
  completedAt: Date | null;
}

export type RentalWaitingAction = 'ACCEPT' | 'DECLINE' | 'RESUME';

export interface DriverFareActivationRecord {
  bookingId: string;
  nonAcServiceTypeCode: string;
  acServiceTypeCode: string;
  activationDistanceMeters: number;
  totalDistanceMeters: number;
  remainingDistanceMeters: number;
  originalFareAmount: number;
  fareBeforeActivationAmount: number;
  acRemainingFareAmount: number;
  finalFareAmount: number;
  fareBreakdown: {
    label: string;
    distanceKm: number;
    ratePerKm: number | null;
    amount: number;
  }[];
  createdAt: Date;
}

export interface DriverEarnings {
  completedRideCount: number;
  todayRideCount: number;
  totalEarnings: number;
  todayEarnings: number;
  cashCollected: number;
  driverCommission: 0;
  platformFee: 0;
  currency: 'INR';
  dayStartsAt: Date;
}

export interface DriverNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  bookingId: string | null;
  createdAt: Date;
}

export interface DriverRepository {
  getProfile(userId: string): Promise<DriverProfileRecord | null>;
  updateProfile(userId: string, input: DriverProfileUpdate): Promise<DriverProfileRecord>;
  updatePreferences(userId: string, input: DriverFilterPreferences): Promise<DriverProfileRecord>;
  setAvailability(
    userId: string,
    isAvailable: boolean,
    coordinates: DriverCoordinates | null,
    now: Date,
  ): Promise<DriverProfileRecord>;
  updateLocation(userId: string, coordinates: DriverCoordinates, now: Date): Promise<void>;
  listRequests(userId: string, now: Date, radiusKm: number, freshnessMs: number, offerExpiryMs: number): Promise<DriverRideRequest[]>;
  acceptRequest(
    userId: string,
    bookingId: string,
    now: Date,
    radiusKm: number,
    freshnessMs: number,
    offerExpiryMs: number,
  ): Promise<DriverRideRecord>;
  rejectRequest(userId: string, bookingId: string, now: Date, offerExpiryMs: number): Promise<void>;
  updateRideStatus(
    userId: string,
    bookingId: string,
    status: string,
    allowedFrom: string[],
    now: Date,
  ): Promise<DriverRideRecord>;
  respondToRentalWaiting(
    userId: string,
    bookingId: string,
    waitingSessionId: string,
    action: RentalWaitingAction,
    now: Date,
  ): Promise<DriverRideRecord['waitingSessions'][number]>;
  finalizeRentalFare(
    userId: string,
    bookingId: string,
    actualDistanceMeters: number,
    tollsAmount: number,
    parkingAmount: number,
    now: Date,
  ): Promise<DriverRideRecord>;
  activateAirConditioning(
    userId: string,
    bookingId: string,
    distanceTravelledMeters: number,
    now: Date,
  ): Promise<DriverFareActivationRecord>;
  listRides(userId: string): Promise<DriverRideRecord[]>;
  getEarnings(userId: string, now: Date): Promise<DriverEarnings>;
  getNotifications(userId: string): Promise<DriverNotification[]>;
  markNotificationRead(userId: string, notificationId: string): Promise<boolean>;
}
