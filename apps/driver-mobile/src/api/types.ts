export interface DriverProfileResponse {
  id: string;
  phone: string;
  fullName: string | null;
  accountStatus: string;
  verificationStatus: string;
  isPhoneVerified: boolean;
  driverLicenseNumber: string | null;
}

export interface DriverAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  driver: DriverProfileResponse;
}

export interface DriverDocument {
  type: string;
  documentNumber: string | null;
  status: string;
  expiryDate: string | null;
}

export interface DriverVehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  color: string;
  plateNumber: string;
  registrationNumber: string;
  categoryCode: string;
  status: string;
  documents: DriverDocument[];
}

export interface DriverProfile extends DriverProfileResponse {
  userId: string;
  isAvailable: boolean;
  dutyStartedAt: string | null;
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
  locationUpdatedAt: string | null;
  documents: DriverDocument[];
  vehicle: DriverVehicle | null;
}

export type VerificationFileField =
  | 'selfie'
  | 'aadhaar_front'
  | 'aadhaar_back'
  | 'licence_front'
  | 'licence_back'
  | 'rc_front'
  | 'rc_back'
  | 'vehicle_front'
  | 'vehicle_back';

export type VerificationSection =
  | 'selfie'
  | 'aadhaar'
  | 'driving_licence'
  | 'vehicle_rc'
  | 'vehicle_photos';

export interface DriverVerificationApplication {
  id: string;
  vehicleCategoryId: string;
  serviceTypeCode: string;
  fuelType: 'FUEL' | 'EV';
  status: string;
  selfieStatus: string;
  aadhaarStatus: string;
  licenceStatus: string;
  vehicleRcStatus: string;
  vehiclePhotosStatus: string;
  submittedAt: string | null;
  vehicleCategory: { name: string; slug: string };
  files: { field: VerificationFileField; contentType: string; updatedAt: string }[];
}

export interface DriverRideRequest {
  id: string;
  isRental: boolean;
  rentalPackageHours: number;
  rentalIncludedKm?: number;
  rentalOriginalDistanceMeters?: number;
  serviceTypeName: string;
  pickup: { label: string; address: string; latitude: number; longitude: number };
  dropoff: { label: string; address: string; latitude: number; longitude: number };
  distanceMeters: number;
  distanceKm: number;
  estimatedDurationSeconds: number;
  estimatedDurationMinutes: number;
  estimatedFare: number;
  currency: 'INR';
  createdAt: string;
  expiresAt: string;
}

export interface DriverRide {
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
  waitingSessions: {
    id: string;
    status: string;
    requestedAt: string;
    acceptedAt: string | null;
    endedAt: string | null;
    durationSeconds: number;
    chargeAmount: number;
  }[];
  paymentStatus: string;
  createdAt: string;
  completedAt: string | null;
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
  dayStartsAt: string;
}

export interface DriverNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  bookingId: string | null;
  createdAt: string;
}

interface ApiSuccess<T> {
  success: true;
  data: T;
}

interface ApiFailure {
  success: false;
  error?: { code?: string; message?: string };
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiFailure;
