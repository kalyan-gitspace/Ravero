export interface BookingLocationInput {
  label: string;
  address: string;
  latitude?: number;
  longitude?: number;
  placeId?: string;
}

export interface CreateBookingInput {
  serviceTypeCode: string;
  pickup: BookingLocationInput;
  dropoff: BookingLocationInput;
  stops: BookingLocationInput[];
  fareRouteToken: string;
  rental?: boolean;
  rentalPackageHours?: number;
  rentalOriginalDistanceMeters?: number;
  rentalOriginalPickupLatitude?: number;
  rentalOriginalPickupLongitude?: number;
  rentalOriginalDestinationLatitude?: number;
  rentalOriginalDestinationLongitude?: number;
  scheduledAt?: Date;
  titaniumPoints?: number;
  paymentMode?: 'CASH';
}

export interface FareSlabBreakdown {
  label: string;
  distanceKm?: number;
  ratePerKm?: number | null;
  amount: number;
}

export interface FareEstimate {
  currency: 'INR';
  distanceMeters: number;
  distanceKm: number;
  estimatedDurationSeconds: number;
  estimatedDurationMinutes: number;
  baseAmount: number;
  distanceAmount: number;
  timeAmount: number;
  platformFeeAmount: number;
  driverCommissionAmount: number;
  totalAmount: number;
  roundingPolicy: 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL';
  distanceBreakdown?: FareSlabBreakdown[];
  isDevelopmentEstimate: false;
  expiresAt: string;
  titaniumPointsRedeemed?: number;
  titaniumDiscountAmount?: number;
  rental?: boolean;
  rentalPackageHours?: number;
  rentalIncludedKm?: number;
  rentalOriginalDistanceMeters?: number;
  rentalOriginalPickupLatitude?: number;
  rentalOriginalPickupLongitude?: number;
  rentalOriginalDestinationLatitude?: number;
  rentalOriginalDestinationLongitude?: number;
  rentalPackageFare?: number;
  extraDistanceKm?: number;
  extraDistanceAmount?: number;
  extraTimeMinutes?: number;
  extraTimeAmount?: number;
  rentalRatePerKm?: number;
  waitingRatePerMinute?: number;
}

export interface BookingRecord {
  id: string;
  status: string;
  serviceType: { code: string; name: string };
  pickup: BookingLocationInput;
  dropoff: BookingLocationInput;
  stops: BookingLocationInput[];
  scheduledAt: Date | null;
  fareEstimate: FareEstimate;
  paymentMode: 'CASH';
  paymentStatus: string;
  titaniumPointsRedeemed: number;
  titaniumDiscountAmount: number;
  rental: boolean;
  rentalPackageHours: number;
  rentalIncludedKm: number;
  waitingSessions: RentalWaitingSessionRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface RentalWaitingSessionRecord {
  id: string;
  status: string;
  requestedAt: Date;
  acceptedAt: Date | null;
  endedAt: Date | null;
  durationSeconds: number;
  chargeAmount: number;
}

export interface ServiceTypeRecord {
  id: string;
  code: string;
  name: string;
}

export interface CreateBookingRecordInput {
  customerId: string;
  serviceType: ServiceTypeRecord;
  request: CreateBookingInput;
  idempotencyKey: string;
  requestHash: string;
  fareEstimate: FareEstimate;
}

export interface BookingRepository {
  getActiveServiceType(code: string): Promise<ServiceTypeRecord | null>;
  getIdempotentBooking(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<BookingRecord | null>;
  createBooking(data: CreateBookingRecordInput): Promise<BookingRecord>;
  listBookings(customerId: string): Promise<BookingRecord[]>;
  getBooking(customerId: string, bookingId: string): Promise<BookingRecord | null>;
  cancelBooking(customerId: string, bookingId: string): Promise<BookingRecord | null>;
  getTitaniumBalance(customerId: string): Promise<number>;
  rescheduleBooking(
    customerId: string,
    bookingId: string,
    data: CreateBookingRecordInput,
  ): Promise<BookingRecord | null>;
}
