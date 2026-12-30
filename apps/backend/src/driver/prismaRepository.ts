import { Prisma, type PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppError } from '../errors/AppError.js';
import { calculateCabFareAfterAcActivation, isCabNonAcTariffCode, isCabTariffCode } from '../booking/fare.js';
import { calculateRentalFare } from '../booking/rentalFare.js';
import { prisma } from '../db/client.js';
import type {
  DriverCoordinates,
  DriverFareActivationRecord,
  DriverDocumentSummary,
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function istDateKey(value: Date): string {
  const ist = new Date(value.getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`;
}

export function istMidnightUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day) - 330 * 60 * 1000;
}

function normalizeSavedLocation(value: Record<string, unknown>): {
  name: string;
  address: string;
  placeId?: string;
  latitude: number;
  longitude: number;
} | null {
  const latitude = typeof value.latitude === 'number' ? value.latitude : Number(value.latitude);
  const longitude = typeof value.longitude === 'number' ? value.longitude : Number(value.longitude);
  if (
    typeof value.name !== 'string' ||
    typeof value.address !== 'string' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return {
    name: value.name,
    address: value.address,
    ...(typeof value.placeId === 'string' ? { placeId: value.placeId } : {}),
    latitude,
    longitude,
  };
}

function pointInPolygon(latitude: number, longitude: number, polygon: unknown): boolean {
  if (!isRecord(polygon) || !Array.isArray(polygon.coordinates)) return false;
  if (polygon.type === 'MultiPolygon') {
    return (polygon.coordinates as unknown[]).some((coordinates) =>
      pointInPolygon(latitude, longitude, { type: 'Polygon', coordinates }),
    );
  }
  if (polygon.type !== 'Polygon') return false;
  const rings = polygon.coordinates as unknown[];
  const outer = rings[0];
  if (!Array.isArray(outer) || outer.length < 3) return false;
  let inside = false;
  for (let index = 0, previous = outer.length - 1; index < outer.length; previous = index++) {
    const point = outer[index];
    const previousPoint = outer[previous];
    if (!Array.isArray(point) || !Array.isArray(previousPoint)) continue;
    const pointLongitude = Number(point[0]);
    const pointLatitude = Number(point[1]);
    const previousLongitude = Number(previousPoint[0]);
    const previousLatitude = Number(previousPoint[1]);
    if (
      ((pointLatitude > latitude) !== (previousLatitude > latitude)) &&
      longitude < ((previousLongitude - pointLongitude) * (latitude - pointLatitude)) /
        ((previousLatitude - pointLatitude) || 0.000000001) + pointLongitude
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function matchesDriverFilters(
  profile: {
    getRides: boolean;
    getParcels: boolean;
    preferredRegions: unknown;
    returnLocation: unknown;
    returnLocationRadiusKm: unknown;
  },
  booking: { isRental: boolean; serviceType: { code: string }; pickupAddress: { latitude: unknown; longitude: unknown }; dropoffAddress: { latitude: unknown; longitude: unknown } | null },
): boolean {
  const isParcel = /PARCEL|COURIER/i.test(booking.serviceType.code);
  if (isParcel ? !profile.getParcels : !profile.getRides) return false;
  const dropoff = booking.dropoffAddress;
  if (!dropoff || dropoff.latitude === null || dropoff.longitude === null) return false;
  const dropCoordinates = { latitude: Number(dropoff.latitude), longitude: Number(dropoff.longitude) };
  if (!Number.isFinite(dropCoordinates.latitude) || !Number.isFinite(dropCoordinates.longitude)) return false;

  const preferredRegions = Array.isArray(profile.preferredRegions) ? profile.preferredRegions : [];
  if (preferredRegions.length > 0) {
    const pickupCoordinates = {
      latitude: Number(booking.pickupAddress.latitude),
      longitude: Number(booking.pickupAddress.longitude),
    };
    const insidePickup = Number.isFinite(pickupCoordinates.latitude) &&
      Number.isFinite(pickupCoordinates.longitude) &&
      preferredRegions.some((region) =>
        isRecord(region) &&
        pointInPolygon(pickupCoordinates.latitude, pickupCoordinates.longitude, region.boundary),
      );
    const insideDrop = preferredRegions.some((region) =>
      isRecord(region) &&
      pointInPolygon(dropCoordinates.latitude, dropCoordinates.longitude, region.boundary),
    );
    if (!insidePickup && !insideDrop) return false;
  }
  // Target location affects ranking; it does not invalidate otherwise eligible rides.
  return true;
}

export const TARGET_MATCH_THRESHOLDS_KM = {
  directRadiusKm: 5,
  strongProgressKm: 5,
  meaningfulProgressKm: 0.5,
  neutralRadiusKm: 0.5,
} as const;

export type TargetMatchCategory =
  | 'DIRECT_TARGET'
  | 'STRONG_PROGRESS'
  | 'PARTIAL_PROGRESS'
  | 'NEUTRAL'
  | 'AWAY_FROM_TARGET';

export function classifyTargetRide(
  driver: DriverCoordinates,
  dropoff: DriverCoordinates,
  target: unknown,
): { category: TargetMatchCategory; progressKm: number } {
  if (!isRecord(target)) {
    return { category: 'NEUTRAL', progressKm: 0 };
  }
  const normalizedTarget = normalizeSavedLocation(target);
  if (!normalizedTarget) {
    return { category: 'NEUTRAL', progressKm: 0 };
  }
  const currentRemainingKm = distanceKm(driver, normalizedTarget);
  const proposedRemainingKm = distanceKm(dropoff, normalizedTarget);
  const progressKm = currentRemainingKm - proposedRemainingKm;
  if (proposedRemainingKm <= TARGET_MATCH_THRESHOLDS_KM.directRadiusKm) {
    return { category: 'DIRECT_TARGET', progressKm };
  }
  if (
    progressKm >= TARGET_MATCH_THRESHOLDS_KM.strongProgressKm &&
    proposedRemainingKm < currentRemainingKm
  ) {
    return { category: 'STRONG_PROGRESS', progressKm };
  }
  if (progressKm > TARGET_MATCH_THRESHOLDS_KM.meaningfulProgressKm) {
    return { category: 'PARTIAL_PROGRESS', progressKm };
  }
  if (progressKm >= -TARGET_MATCH_THRESHOLDS_KM.neutralRadiusKm) {
    return { category: 'NEUTRAL', progressKm };
  }
  return { category: 'AWAY_FROM_TARGET', progressKm };
}

const profileInclude = {
  user: true,
  documents: { orderBy: { createdAt: 'desc' as const } },
  vehicles: {
    include: {
      vehicleCategory: true,
      documents: { orderBy: { createdAt: 'desc' as const } },
    },
    orderBy: { createdAt: 'desc' as const },
  },
} as const;

const rideInclude = {
  serviceType: true,
  pickupAddress: true,
  dropoffAddress: true,
  fareEstimate: true,
  paymentRecords: { orderBy: { createdAt: 'desc' as const } },
  rentalWaitingSessions: { orderBy: { requestedAt: 'asc' as const } },
} as const;

const verifiedProfileInclude = {
  user: true,
  documents: true,
  vehicles: {
    include: { vehicleCategory: true, documents: true },
  },
} as const;

type DriverProfileWithRelations = Prisma.DriverProfileGetPayload<{
  include: typeof profileInclude;
}>;
type DriverProfileWithVerification = Prisma.DriverProfileGetPayload<{
  include: typeof verifiedProfileInclude;
}>;
type DriverBookingWithRelations = Prisma.BookingGetPayload<{
  include: typeof rideInclude;
}>;

const activeRideStatuses = ['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'TRIP_STARTED'];

function isDriverVerified(profile: DriverProfileWithVerification): boolean {
  const supportedVehicleSlugs = new Set([
    'bike',
    'scooty',
    'auto',
    'cab-eco-non-ac',
    'cab-eco-ac',
    'cab-premium-non-ac',
    'cab-premium-ac',
    'cab-xl-non-ac',
    'cab-xl-ac',
  ]);
  return (
    profile.status === 'APPROVED' &&
    profile.user.status === 'ACTIVE' &&
    profile.user.isPhoneVerified &&
    Boolean(profile.driverLicenseNumber) &&
    profile.documents.some(
      (document) => document.documentType === 'DRIVING_LICENCE' && document.status === 'APPROVED',
    ) &&
    profile.vehicles.some((vehicle) =>
      vehicle.status === 'ACTIVE' &&
      supportedVehicleSlugs.has(vehicle.vehicleCategory.slug) &&
      vehicle.documents.some(
        (document) => document.documentType === 'RC' && document.status === 'APPROVED',
      ),
    )
  );
}

function mapDocument(document: {
  documentType: string;
  documentNumber: string | null;
  status: string;
  expiryDate: Date | null;
}): DriverDocumentSummary {
  return {
    type: document.documentType,
    documentNumber: document.documentNumber,
    status: document.status,
    expiryDate: document.expiryDate,
  };
}

function mapProfile(profile: DriverProfileWithRelations): DriverProfileRecord {
  const vehicle = profile.vehicles[0] ?? null;
  const firstName = profile.firstName ?? '';
  const lastName = profile.lastName ?? '';
  return {
    id: profile.id,
    userId: profile.userId,
    phone: profile.phone || profile.user.phone || '',
    fullName: [firstName, lastName].filter(Boolean).join(' ').trim() || null,
    accountStatus: profile.user.status,
    isPhoneVerified: profile.user.isPhoneVerified,
    verificationStatus: profile.status,
    isAvailable: profile.isAvailable,
    dutyStartedAt: profile.dutyStartedAt,
    dutyDate: profile.dutyDate,
    cumulativeDutyMs: profile.cumulativeDutyMs,
    getRides: profile.getRides,
    getParcels: profile.getParcels,
    preferredRegions: Array.isArray(profile.preferredRegions) ? profile.preferredRegions : [],
    returnLocation: isRecord(profile.returnLocation) ? normalizeSavedLocation(profile.returnLocation) : null,
    returnLocationRadiusKm: Number(profile.returnLocationRadiusKm),
    regionCards: Array.isArray(profile.regionCards) ? profile.regionCards : [],
    returnLocationCards: Array.isArray(profile.returnLocationCards) ? profile.returnLocationCards : [],
    activeFilterType: profile.activeFilterType === 'REGION' || profile.activeFilterType === 'RETURN_LOCATION'
      ? profile.activeFilterType
      : null,
    activeFilterCardId: profile.activeFilterCardId,
    currentLatitude: profile.currentLatitude === null ? null : Number(profile.currentLatitude),
    currentLongitude: profile.currentLongitude === null ? null : Number(profile.currentLongitude),
    locationUpdatedAt: profile.locationUpdatedAt,
    driverLicenseNumber: profile.driverLicenseNumber,
    documents: profile.documents.map(mapDocument),
    vehicle: vehicle
      ? {
          id: vehicle.id,
          make: vehicle.make,
          model: vehicle.model,
          year: vehicle.year,
          color: vehicle.color,
          plateNumber: vehicle.plateNumber,
          registrationNumber: vehicle.registrationNumber,
          categoryCode: vehicle.vehicleCategory.slug.toUpperCase().replaceAll('-', '_'),
          status: vehicle.status,
          documents: vehicle.documents.map(mapDocument),
        }
      : null,
  };
}

function mapRide(booking: DriverBookingWithRelations): DriverRideRecord {
  if (!booking.fareEstimate) {
    throw new Error('Driver booking is missing its fare estimate.');
  }
  return {
    id: booking.id,
    status: booking.status,
    pickup: {
      label: booking.pickupAddress.label,
      address: booking.pickupAddress.addressLine,
      latitude: booking.pickupAddress.latitude === null ? 0 : Number(booking.pickupAddress.latitude),
      longitude: booking.pickupAddress.longitude === null ? 0 : Number(booking.pickupAddress.longitude),
    },
    dropoff: {
      label: booking.dropoffAddress?.label ?? '',
      address: booking.dropoffAddress?.addressLine ?? '',
      latitude: booking.dropoffAddress?.latitude === null ? 0 : Number(booking.dropoffAddress?.latitude ?? 0),
      longitude: booking.dropoffAddress?.longitude === null ? 0 : Number(booking.dropoffAddress?.longitude ?? 0),
    },
    distanceKm: Number(booking.fareEstimate.distanceMeters) / 1000,
    estimatedDurationMinutes: booking.fareEstimate.estimatedDurationSeconds / 60,
    estimatedFare: Number(booking.paymentRecords[0]?.amount ?? booking.fareEstimate.totalAmount),
    isRental: booking.isRental,
    rentalPackageHours: booking.rentalPackageHours,
    rentalIncludedKm: booking.rentalIncludedKm,
    rentalOriginalDistanceMeters: booking.rentalOriginalDistanceMeters === null ? undefined : Number(booking.rentalOriginalDistanceMeters),
    rentalOriginalDestinationLatitude: booking.rentalOriginalDestinationLatitude === null ? undefined : Number(booking.rentalOriginalDestinationLatitude),
    rentalOriginalDestinationLongitude: booking.rentalOriginalDestinationLongitude === null ? undefined : Number(booking.rentalOriginalDestinationLongitude),
    waitingSessions: booking.rentalWaitingSessions.map((session) => ({
      id: session.id,
      status: session.status,
      requestedAt: session.requestedAt,
      acceptedAt: session.acceptedAt,
      endedAt: session.endedAt,
      durationSeconds: session.durationSeconds,
      chargeAmount: Number(session.chargeAmount),
    })),
    paymentStatus: booking.paymentRecords[0]?.status ?? 'UNKNOWN',
    createdAt: booking.createdAt,
    completedAt: booking.completedAt,
  };
}

function distanceKm(first: DriverCoordinates, second: DriverCoordinates): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const haversine = Math.min(1,
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(first.latitude)) *
      Math.cos(toRadians(second.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2,
  );
  return 6_371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function getNotificationBookingId(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const bookingId = metadata.bookingId;
  return typeof bookingId === 'string' ? bookingId : null;
}

export class PrismaDriverRepository implements DriverRepository {
  constructor(private readonly database: PrismaClient = prisma) {}

  async getProfile(userId: string): Promise<DriverProfileRecord | null> {
    const profile = await this.database.driverProfile.findUnique({
      where: { userId },
      include: profileInclude,
    });
    return profile ? mapProfile(profile) : null;
  }

  async updateProfile(userId: string, input: DriverProfileUpdate): Promise<DriverProfileRecord> {
    return this.database.$transaction(async (transaction) => {
      const current = await transaction.driverProfile.findUnique({ where: { userId } });
      if (!current) {
        throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
      }

      const profileData: Prisma.DriverProfileUpdateInput = {};
      if (input.fullName !== undefined) {
        const [firstName, ...lastName] = input.fullName.trim().split(/\s+/);
        profileData.firstName = firstName;
        profileData.lastName = lastName.length ? lastName.join(' ') : null;
      }
      if (input.driverLicenseNumber !== undefined) {
        profileData.driverLicenseNumber = input.driverLicenseNumber;
      }
      if (Object.keys(profileData).length > 0) {
        await transaction.driverProfile.update({ where: { userId }, data: profileData });
      }

      if (input.driverLicenseNumber !== undefined) {
        const existingDocument = await transaction.driverDocument.findFirst({
          where: { driverProfileId: current.id, documentType: 'DRIVING_LICENCE' },
        });
        if (existingDocument) {
          await transaction.driverDocument.update({
            where: { id: existingDocument.id },
            data: {
              documentNumber: input.driverLicenseNumber,
              status: 'PENDING',
              fileUrl: null,
            },
          });
        } else {
          await transaction.driverDocument.create({
            data: {
              driverProfileId: current.id,
              documentType: 'DRIVING_LICENCE',
              documentNumber: input.driverLicenseNumber,
              status: 'PENDING',
            },
          });
        }
      }

      if (input.vehicle) {
        const vehicleService = await transaction.serviceType.findUnique({
          where: { code: input.vehicle.serviceTypeCode ?? 'AUTO' },
          include: { vehicleCategory: true },
        });
        if (!vehicleService?.vehicleCategory?.active) {
          throw new AppError(400, 'VEHICLE_CATEGORY_UNAVAILABLE', 'The selected vehicle category is not configured.');
        }
        const vehicle = await transaction.vehicle.findFirst({
          where: {
            driverProfileId: current.id,
          },
          orderBy: { createdAt: 'desc' },
        });
        const vehicleData = {
          make: input.vehicle.make,
          model: input.vehicle.model,
          year: input.vehicle.year,
          color: input.vehicle.color,
          plateNumber: input.vehicle.plateNumber,
          registrationNumber: input.vehicle.registrationNumber,
          vehicleCategoryId: vehicleService.vehicleCategoryId!,
          status: 'PENDING',
        };
        const savedVehicle = vehicle
          ? await transaction.vehicle.update({
              where: { id: vehicle.id },
              data: vehicleData,
            })
          : await transaction.vehicle.create({
              data: { ...vehicleData, driverProfileId: current.id },
            });
        const existingRc = await transaction.vehicleDocument.findFirst({
          where: { vehicleId: savedVehicle.id, documentType: 'RC' },
        });
        if (existingRc) {
          await transaction.vehicleDocument.update({
            where: { id: existingRc.id },
            data: {
              documentNumber: input.vehicle.registrationNumber,
              status: 'PENDING',
              fileUrl: null,
            },
          });
        } else {
          await transaction.vehicleDocument.create({
            data: {
              vehicleId: savedVehicle.id,
              documentType: 'RC',
              documentNumber: input.vehicle.registrationNumber,
              status: 'PENDING',
            },
          });
        }
      }

      if (input.driverLicenseNumber !== undefined || input.vehicle !== undefined) {
        await transaction.driverProfile.update({
          where: { userId },
          data: {
            status: 'PENDING',
            isAvailable: false,
            currentLatitude: null,
            currentLongitude: null,
            locationUpdatedAt: null,
          },
        });
      }

      const updated = await transaction.driverProfile.findUnique({
        where: { userId },
        include: profileInclude,
      });
      if (!updated) throw new Error('Driver profile disappeared during update.');
      return mapProfile(updated);
    });
  }

  async updatePreferences(
    userId: string,
    input: DriverFilterPreferences,
  ): Promise<DriverProfileRecord> {
    await this.database.driverProfile.update({
      where: { userId },
      data: {
        getRides: input.getRides,
        getParcels: input.getParcels,
        preferredRegions: input.preferredRegions as Prisma.InputJsonValue,
        returnLocation: input.returnLocation as Prisma.InputJsonValue | undefined,
        returnLocationRadiusKm: input.returnLocationRadiusKm,
        regionCards: input.regionCards as Prisma.InputJsonValue,
        returnLocationCards: input.returnLocationCards as Prisma.InputJsonValue,
        activeFilterType: input.activeFilterType,
        activeFilterCardId: input.activeFilterCardId,
      },
    });
    const updated = await this.getProfile(userId);
    if (!updated) throw new Error('Driver profile disappeared during preference update.');
    return updated;
  }

  async setAvailability(
    userId: string,
    isAvailable: boolean,
    coordinates: DriverCoordinates | null,
    now: Date,
  ): Promise<DriverProfileRecord> {
    if (isAvailable) {
      const profile = await this.database.driverProfile.findUnique({
        where: { userId },
        include: verifiedProfileInclude,
      });
      if (!profile) {
        throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
      }
      if (!isDriverVerified(profile)) {
        throw new AppError(
          403,
          'DRIVER_VERIFICATION_REQUIRED',
          'Driver, licence, and vehicle registration verification must be approved before going online.',
        );
      }
      if (!coordinates) {
        throw new AppError(400, 'DRIVER_LOCATION_REQUIRED', 'A current location is required to go online.');
      }
    }

    await this.database.$transaction(async (transaction) => {
      const current = await transaction.driverProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          isAvailable: true,
          dutyStartedAt: true,
          dutyDate: true,
          cumulativeDutyMs: true,
        },
      });
      if (!current) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
      const istDate = istDateKey(now);

      if (isAvailable) {
        if (current.isAvailable && current.dutyStartedAt) return;
        const today = await transaction.driverDutyDay.findUnique({
          where: {
            driverProfileId_dateKey: {
              driverProfileId: current.id,
              dateKey: istDate,
            },
          },
          select: { cumulativeDutyMs: true },
        });
        await transaction.driverProfile.update({
          where: { userId },
          data: {
            isAvailable: true,
            dutyStartedAt: now,
            dutyDate: istDate,
            cumulativeDutyMs: today?.cumulativeDutyMs ?? 0,
            currentLatitude: coordinates!.latitude,
            currentLongitude: coordinates!.longitude,
            locationUpdatedAt: now,
          },
        });
        return;
      }

      if (!current.isAvailable) return;
      let cumulativeDutyMs = 0;
      if (current.dutyStartedAt) {
        let segmentStart = current.dutyStartedAt.getTime();
        const segmentEnd = now.getTime();
        if (segmentEnd > segmentStart) {
          let cursorDate = istDateKey(new Date(segmentStart));
          while (cursorDate <= istDate) {
            const cursorMidnight = istMidnightUtcMs(cursorDate);
            const nextMidnight = cursorMidnight + 24 * 60 * 60 * 1000;
            const segmentWithinDate = Math.max(
              0,
              Math.min(segmentEnd, nextMidnight) - Math.max(segmentStart, cursorMidnight),
            );
            if (segmentWithinDate > 0) {
              await transaction.driverDutyDay.upsert({
                where: {
                  driverProfileId_dateKey: {
                    driverProfileId: current.id,
                    dateKey: cursorDate,
                  },
                },
                create: {
                  driverProfileId: current.id,
                  dateKey: cursorDate,
                  cumulativeDutyMs: segmentWithinDate,
                },
                update: {
                  cumulativeDutyMs: {
                    increment: segmentWithinDate,
                  },
                },
              });
              if (cursorDate === istDate) cumulativeDutyMs += segmentWithinDate;
            }
            if (nextMidnight >= segmentEnd) break;
            cursorDate = istDateKey(new Date(nextMidnight));
            segmentStart = Math.max(segmentStart, cursorMidnight);
          }
        }
      }
      const todayDuty = await transaction.driverDutyDay.findUnique({
        where: {
          driverProfileId_dateKey: {
            driverProfileId: current.id,
            dateKey: istDate,
          },
        },
        select: { cumulativeDutyMs: true },
      });
      cumulativeDutyMs = todayDuty?.cumulativeDutyMs ?? cumulativeDutyMs;
      await transaction.driverProfile.update({
        where: { userId },
        data: {
          isAvailable: false,
          dutyStartedAt: null,
          dutyDate: istDate,
          cumulativeDutyMs,
          currentLatitude: null,
          currentLongitude: null,
          locationUpdatedAt: null,
        },
      });
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
      }
      throw error;
    });
    const updated = await this.getProfile(userId);
    if (!updated) throw new Error('Driver profile disappeared during availability update.');
    return updated;
  }

  async updateLocation(userId: string, coordinates: DriverCoordinates, now: Date): Promise<void> {
    if (coordinates.activeRideId) {
      const activeRide = await this.database.booking.findFirst({
        where: {
          id: coordinates.activeRideId,
          driverId: userId,
          status: { in: ['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'TRIP_STARTED'] },
        },
        select: { id: true },
      });
      if (!activeRide) {
        throw new AppError(403, 'DRIVER_RIDE_LOCATION_FORBIDDEN', 'Location updates are not allowed for this ride.');
      }
    }
    const result = await this.database.driverProfile.updateMany({
      where: {
        userId,
        ...(coordinates.activeRideId ? {} : { isAvailable: true }),
      },
      data: {
        currentLatitude: coordinates.latitude,
        currentLongitude: coordinates.longitude,
        locationUpdatedAt: now,
        ...(coordinates.accuracy !== undefined ? { locationAccuracy: coordinates.accuracy } : {}),
        ...(coordinates.heading !== undefined ? { locationHeading: coordinates.heading } : {}),
        ...(coordinates.speed !== undefined ? { locationSpeed: coordinates.speed } : {}),
      },
    });
    if (result.count > 0) return;
    const profileExists = await this.database.driverProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profileExists) {
      throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    }
    throw new AppError(409, 'DRIVER_NOT_ONLINE', 'Location updates are accepted only while the driver is online.');
  }

  async listRequests(
    userId: string,
    now: Date,
    radiusKm: number,
    freshnessMs: number,
    offerExpiryMs: number,
  ): Promise<DriverRideRequest[]> {
    const profile = await this.database.driverProfile.findUnique({
      where: { userId },
      include: verifiedProfileInclude,
    });
    if (!profile) {
      throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    }
    if (!profile.isAvailable) {
      throw new AppError(409, 'DRIVER_NOT_ONLINE', 'Go online to receive ride requests.');
    }
    if (
      !isDriverVerified(profile) ||
      profile.currentLatitude === null ||
      profile.currentLongitude === null ||
      !profile.locationUpdatedAt ||
      now.getTime() - profile.locationUpdatedAt.getTime() > freshnessMs
    ) {
      throw new AppError(409, 'DRIVER_LOCATION_STALE', 'A fresh driver location is required to receive ride requests.');
    }

    const activeRide = await this.database.booking.findFirst({
      where: { driverId: userId, status: { in: activeRideStatuses } },
      select: { id: true },
    });
    if (activeRide) return [];

    const activeVehicleCategoryIds = profile.vehicles
      .filter((vehicle) => vehicle.status === 'ACTIVE')
      .map((vehicle) => vehicle.vehicleCategoryId);
    if (activeVehicleCategoryIds.length === 0) return [];
    const candidates = await this.database.booking.findMany({
      where: {
        status: 'REQUESTED',
        driverId: null,
        AND: [
          {
            OR: [
              {
                isRental: false,
                serviceType: {
                  code: { in: ['BIKE', 'SCOOTY', 'AUTO'] },
                  active: true,
                  vehicleCategoryId: { in: activeVehicleCategoryIds },
                },
              },
              {
                isRental: true,
                serviceType: {
                  active: true,
                  vehicleCategoryId: { in: activeVehicleCategoryIds },
                },
              },
            ],
          },
          { OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }] },
        ],
        fareEstimate: { is: { distanceMeters: { gt: 0 } } },
      },
      include: {
        serviceType: true,
        pickupAddress: true,
        dropoffAddress: true,
        fareEstimate: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    const driverCoordinates = {
      latitude: Number(profile.currentLatitude),
      longitude: Number(profile.currentLongitude),
    };
    const targetCategoryRank: Record<TargetMatchCategory, number> = {
      DIRECT_TARGET: 0,
      STRONG_PROGRESS: 1,
      PARTIAL_PROGRESS: 2,
      NEUTRAL: 3,
      AWAY_FROM_TARGET: 4,
    };
    candidates.sort((left, right) => {
      if (!profile.returnLocation) return left.createdAt.getTime() - right.createdAt.getTime();
      const leftDrop = left.dropoffAddress;
      const rightDrop = right.dropoffAddress;
      if (!leftDrop || !rightDrop) return 0;
      const leftMatch = classifyTargetRide(
        driverCoordinates,
        { latitude: Number(leftDrop.latitude), longitude: Number(leftDrop.longitude) },
        profile.returnLocation,
      );
      const rightMatch = classifyTargetRide(
        driverCoordinates,
        { latitude: Number(rightDrop.latitude), longitude: Number(rightDrop.longitude) },
        profile.returnLocation,
      );
      const categoryDifference =
        targetCategoryRank[leftMatch.category] - targetCategoryRank[rightMatch.category];
      return categoryDifference !== 0
        ? categoryDifference
        : rightMatch.progressKm - leftMatch.progressKm;
    });
    const offers: DriverRideRequest[] = [];
    for (const booking of candidates) {
      if (
        booking.pickupAddress.latitude === null ||
        booking.pickupAddress.longitude === null ||
        !booking.dropoffAddress ||
        booking.dropoffAddress.latitude === null ||
        booking.dropoffAddress.longitude === null ||
        !booking.fareEstimate
      ) {
        continue;
      }
      if (
        booking.serviceType.vehicleCategoryId === null ||
        !activeVehicleCategoryIds.includes(booking.serviceType.vehicleCategoryId)
      ) {
        continue;
      }
      if (!matchesDriverFilters(profile, booking)) continue;
      const pickup = {
        latitude: Number(booking.pickupAddress.latitude),
        longitude: Number(booking.pickupAddress.longitude),
      };
      if (distanceKm(driverCoordinates, pickup) > radiusKm) continue;

      const assignment = await this.offerToDriver(booking.id, userId, now, offerExpiryMs);
      if (!assignment) continue;
      offers.push({
        id: booking.id,
        isRental: booking.isRental,
        rentalPackageHours: booking.rentalPackageHours,
        rentalIncludedKm: booking.rentalIncludedKm,
        rentalOriginalDistanceMeters: booking.rentalOriginalDistanceMeters === null ? undefined : Number(booking.rentalOriginalDistanceMeters),
        serviceTypeName: booking.serviceType.name,
        pickup: {
          label: booking.pickupAddress.label,
          address: booking.pickupAddress.addressLine,
          ...pickup,
        },
        dropoff: {
          label: booking.dropoffAddress.label,
          address: booking.dropoffAddress.addressLine,
          latitude: Number(booking.dropoffAddress.latitude),
          longitude: Number(booking.dropoffAddress.longitude),
        },
        distanceMeters: Number(booking.fareEstimate.distanceMeters),
        distanceKm: Number(booking.fareEstimate.distanceMeters) / 1000,
        estimatedDurationSeconds: booking.fareEstimate.estimatedDurationSeconds,
        estimatedDurationMinutes: booking.fareEstimate.estimatedDurationSeconds / 60,
        estimatedFare: Number(booking.fareEstimate.totalAmount),
        currency: 'INR',
        createdAt: booking.createdAt,
        expiresAt: new Date(assignment.assignedAt.getTime() + offerExpiryMs),
      });
    }
    return offers;
  }

  private async offerToDriver(
    bookingId: string,
    driverId: string,
    now: Date,
    offerExpiryMs: number,
  ): Promise<{ assignedAt: Date } | null> {
    return this.database.$transaction(async (transaction) => {
      const lockKey = `${bookingId}:${driverId}`;
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      const requested = await transaction.booking.findFirst({
        where: { id: bookingId, status: 'REQUESTED', driverId: null },
        select: { id: true },
      });
      if (!requested) return null;

      const existing = await transaction.bookingAssignment.findFirst({
        where: { bookingId, driverId },
        orderBy: { assignedAt: 'desc' },
      });
      if (existing) {
        if (existing.status !== 'ASSIGNED') return null;
        if (existing.assignedAt.getTime() + offerExpiryMs > now.getTime()) {
          return { assignedAt: existing.assignedAt };
        }
        await transaction.bookingAssignment.update({
          where: { id: existing.id },
          data: { status: 'EXPIRED' },
        });
        return null;
      }

      const assignment = await transaction.bookingAssignment.create({
        data: { bookingId, driverId, status: 'ASSIGNED', assignedAt: now },
      });
      await transaction.notification.create({
        data: {
          userId: driverId,
          title: 'New Auto ride request',
          body: 'A nearby passenger ride request is available.',
          type: 'BOOKING',
          metadata: { bookingId },
        },
      });
      return { assignedAt: assignment.assignedAt };
    });
  }

  async acceptRequest(
    userId: string,
    bookingId: string,
    now: Date,
    radiusKm: number,
    freshnessMs: number,
    offerExpiryMs: number,
  ): Promise<DriverRideRecord> {
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 1))`;
      const existingBooking = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: rideInclude,
      });
      if (existingBooking && existingBooking.status !== 'REQUESTED') {
        return mapRide(existingBooking);
      }

      const activeRide = await transaction.booking.findFirst({
        where: { driverId: userId, status: { in: activeRideStatuses } },
        select: { id: true },
      });
      if (activeRide) {
        throw new AppError(409, 'DRIVER_HAS_ACTIVE_RIDE', 'Complete or cancel the current ride before accepting another.');
      }

      const profile = await transaction.driverProfile.findUnique({
        where: { userId },
        include: verifiedProfileInclude,
      });
      if (
        !profile ||
        !profile.isAvailable ||
        !isDriverVerified(profile) ||
        profile.currentLatitude === null ||
        profile.currentLongitude === null ||
        !profile.locationUpdatedAt ||
        now.getTime() - profile.locationUpdatedAt.getTime() > freshnessMs
      ) {
        throw new AppError(409, 'DRIVER_LOCATION_STALE', 'A verified online driver with a fresh location is required.');
      }

      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, status: 'REQUESTED', driverId: null },
        include: rideInclude,
      });
      if (!booking) {
        throw new AppError(409, 'RIDE_REQUEST_UNAVAILABLE', 'This ride request has already been accepted or cancelled.');
      }
      if (
        booking.isRental &&
        !profile.vehicles.some(
          (vehicle) =>
            vehicle.status === 'ACTIVE' &&
            vehicle.vehicleCategoryId === booking.serviceType.vehicleCategoryId,
        )
      ) {
        throw new AppError(409, 'RENTAL_VEHICLE_MISMATCH', 'This rental requires a different Cab category.');
      }
      if (
        booking.pickupAddress.latitude === null ||
        booking.pickupAddress.longitude === null
      ) {
        throw new AppError(409, 'RIDE_REQUEST_LOCATION_UNAVAILABLE', 'The ride pickup location is unavailable.');
      }
      if (!matchesDriverFilters(profile, booking)) {
        throw new AppError(409, 'RIDE_REQUEST_FILTERED', 'This request does not match your saved ride preferences.');
      }
      const distanceFromPickup = distanceKm(
        {
          latitude: Number(profile.currentLatitude),
          longitude: Number(profile.currentLongitude),
        },
        {
          latitude: Number(booking.pickupAddress.latitude),
          longitude: Number(booking.pickupAddress.longitude),
        },
      );
      if (distanceFromPickup > radiusKm) {
        throw new AppError(409, 'RIDE_REQUEST_OUT_OF_RANGE', 'The ride request is no longer within your service radius.');
      }

      const assignmentCutoff = new Date(now.getTime() - offerExpiryMs);
      const assignment = await transaction.bookingAssignment.findFirst({
        where: {
          bookingId,
          driverId: userId,
          status: 'ASSIGNED',
          assignedAt: { gt: assignmentCutoff },
        },
        orderBy: { assignedAt: 'desc' },
      });
      if (!assignment) {
        throw new AppError(409, 'RIDE_REQUEST_EXPIRED', 'This ride offer has expired.');
      }

      const acceptedOffer = await transaction.bookingAssignment.updateMany({
        where: {
          id: assignment.id,
          status: 'ASSIGNED',
          assignedAt: { gt: assignmentCutoff },
        },
        data: { status: 'ACCEPTED', acceptedAt: now },
      });
      if (acceptedOffer.count !== 1) {
        throw new AppError(409, 'RIDE_REQUEST_EXPIRED', 'This ride offer has expired.');
      }
      const acceptedBooking = await transaction.booking.updateMany({
        where: { id: bookingId, status: 'REQUESTED', driverId: null },
        data: { status: 'ACCEPTED', driverId: userId },
      });
      if (acceptedBooking.count !== 1) {
        throw new AppError(409, 'RIDE_REQUEST_UNAVAILABLE', 'Another driver has accepted this ride.');
      }
      await transaction.bookingStatusHistory.create({
        data: { bookingId, status: 'ACCEPTED', note: 'Driver accepted the ride request.' },
      });
      await transaction.notification.create({
        data: {
          userId: booking.customerId,
          title: 'Driver accepted your ride',
          body: 'A driver has accepted your RAVERO ride request.',
          type: 'BOOKING',
          metadata: { bookingId },
        },
      });
      const updated = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: rideInclude,
      });
      if (!updated) throw new Error('Accepted booking disappeared during transaction.');
      return mapRide(updated);
    });
  }

  async rejectRequest(
    userId: string,
    bookingId: string,
    now: Date,
    offerExpiryMs: number,
  ): Promise<void> {
    const result = await this.database.bookingAssignment.updateMany({
      where: {
        bookingId,
        driverId: userId,
        status: 'ASSIGNED',
        assignedAt: { gt: new Date(now.getTime() - offerExpiryMs) },
        booking: { status: 'REQUESTED', driverId: null },
      },
      data: { status: 'REJECTED', rejectedAt: now },
    });
    if (result.count > 0) return;
    const existing = await this.database.bookingAssignment.findFirst({
      where: { bookingId, driverId: userId },
      orderBy: { assignedAt: 'desc' },
      select: { status: true },
    });
    if (existing?.status === 'REJECTED') return;
    throw new AppError(409, 'RIDE_REQUEST_EXPIRED', 'This ride offer has expired or is no longer available.');
  }

  async updateRideStatus(
    userId: string,
    bookingId: string,
    status: string,
    allowedFrom: string[],
    now: Date,
  ): Promise<DriverRideRecord> {
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 1))`;
      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: rideInclude,
      });
      if (!booking) {
        throw new AppError(404, 'DRIVER_RIDE_NOT_FOUND', 'Ride was not found for this driver.');
      }
      if (booking.status === status) return mapRide(booking);
      if (status === 'TRIP_COMPLETED' && booking.isRental) {
        if (!booking.rentalFareFinalizedAt) {
          throw new AppError(409, 'RENTAL_FARE_NOT_FINALIZED', 'Record the actual rental distance and charges before completing the ride.');
        }
        if (booking.rentalWaitingSessions.some((session) => ['REQUESTED', 'ACCEPTED'].includes(session.status))) {
          throw new AppError(409, 'RENTAL_WAITING_ACTIVE', 'End or decline the active waiting request before completing the ride.');
        }
      }
      if (!allowedFrom.includes(booking.status)) {
        throw new AppError(409, 'RIDE_STATUS_TRANSITION_INVALID', 'The ride cannot move to the requested status.');
      }

      const update = await transaction.booking.updateMany({
        where: { id: bookingId, driverId: userId, status: booking.status },
        data: {
          status,
          ...(status === 'TRIP_STARTED' ? { startedAt: now } : {}),
          ...(status === 'TRIP_COMPLETED' ? { completedAt: now } : {}),
        },
      });
      if (update.count !== 1) {
        throw new AppError(409, 'RIDE_STATUS_TRANSITION_INVALID', 'The ride status changed before this update completed.');
      }

      await transaction.bookingStatusHistory.create({
        data: { bookingId, status, note: `Driver updated ride status to ${status}.` },
      });
      if (status === 'TRIP_COMPLETED') {
        const payment = await transaction.paymentRecord.updateMany({
          where: { bookingId, paymentMode: 'CASH', status: 'PENDING' },
          data: { status: 'COLLECTED', driverId: userId, capturedAt: now },
        });
        if (payment.count !== 1) {
          throw new Error('Completed cash ride is missing its pending payment record.');
        }
        await transaction.driverProfile.update({
          where: { userId },
          data: { totalTrips: { increment: 1 } },
        });
      } else if (status === 'CANCELLED') {
        await transaction.paymentRecord.updateMany({
          where: { bookingId, status: 'PENDING' },
          data: { status: 'VOIDED' },
        });
        await transaction.bookingAssignment.updateMany({
          where: { bookingId, status: 'ASSIGNED' },
          data: { status: 'EXPIRED' },
        });
      }

      await transaction.notification.create({
        data: {
          userId: booking.customerId,
          title: status === 'TRIP_COMPLETED' ? 'Ride completed' : 'Ride status updated',
          body: `Your RAVERO ride status is now ${status.toLowerCase().replaceAll('_', ' ')}.`,
          type: 'BOOKING',
          metadata: { bookingId },
        },
      });
      const updated = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: rideInclude,
      });
      if (!updated) throw new Error('Updated driver ride disappeared during transaction.');
      return mapRide(updated);
    });
  }

  async respondToRentalWaiting(
    userId: string,
    bookingId: string,
    waitingSessionId: string,
    action: RentalWaitingAction,
    now: Date,
  ): Promise<DriverRideRecord['waitingSessions'][number]> {
    return this.database.$transaction(async (transaction) => {
      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId, isRental: true, status: 'TRIP_STARTED' },
        select: {
          id: true,
          customerId: true,
          serviceType: { select: { code: true } },
          rentalWaitingRatePerMinute: true,
        },
      });
      if (!booking) {
        throw new AppError(404, 'RENTAL_NOT_ACTIVE', 'An active rental was not found for this driver.');
      }
      const session = await transaction.rentalWaitingSession.findFirst({
        where: { id: waitingSessionId, bookingId, driverId: userId },
      });
      if (!session) {
        throw new AppError(404, 'RENTAL_WAITING_NOT_FOUND', 'The waiting request was not found.');
      }

      let updated;
      if (action === 'ACCEPT') {
        if (session.status !== 'REQUESTED') {
          throw new AppError(409, 'RENTAL_WAITING_TRANSITION_INVALID', 'This waiting request is no longer awaiting a response.');
        }
        updated = await transaction.rentalWaitingSession.update({
          where: { id: session.id },
          data: { status: 'ACCEPTED', acceptedAt: now },
        });
        await transaction.notification.create({
          data: {
            userId: booking.customerId,
            title: 'Waiting request accepted',
            body: 'Your driver accepted the request. The waiting timer has started.',
            type: 'RENTAL_WAITING',
            metadata: { bookingId, waitingSessionId },
          },
        });
      } else if (action === 'DECLINE') {
        if (session.status !== 'REQUESTED') {
          throw new AppError(409, 'RENTAL_WAITING_TRANSITION_INVALID', 'Only a pending waiting request can be declined.');
        }
        updated = await transaction.rentalWaitingSession.update({
          where: { id: session.id },
          data: { status: 'DECLINED', endedAt: now },
        });
        await transaction.notification.create({
          data: {
            userId: booking.customerId,
            title: 'Waiting request declined',
            body: 'Your driver declined the request. No waiting charge was added.',
            type: 'RENTAL_WAITING',
            metadata: { bookingId, waitingSessionId },
          },
        });
      } else {
        if (session.status !== 'ACCEPTED' || !session.acceptedAt) {
          throw new AppError(409, 'RENTAL_WAITING_TRANSITION_INVALID', 'There is no accepted waiting session to resume.');
        }
        const durationSeconds = Math.max(0, Math.floor((now.getTime() - session.acceptedAt.getTime()) / 1000));
        const chargeAmount = 0;
        updated = await transaction.rentalWaitingSession.update({
          where: { id: session.id },
          data: {
            status: 'ENDED',
            endedAt: now,
            durationSeconds,
            chargeAmount,
          },
        });
        await transaction.notification.create({
        data: {
          userId: booking.customerId,
          title: 'Waiting session ended',
          body: `Your driver resumed the ride. Waiting time: ${durationSeconds} seconds; charge: ₹${chargeAmount.toFixed(2)}.`,
          type: 'RENTAL_WAITING',
          metadata: { bookingId, waitingSessionId },
        },
        });
      }
      return {
        id: updated.id,
        status: updated.status,
        requestedAt: updated.requestedAt,
        acceptedAt: updated.acceptedAt,
        endedAt: updated.endedAt,
        durationSeconds: updated.durationSeconds,
        chargeAmount: Number(updated.chargeAmount),
      };
    });
  }

  async finalizeRentalFare(
    userId: string,
    bookingId: string,
    actualDistanceMeters: number,
    tollsAmount: number,
    parkingAmount: number,
    now: Date,
  ): Promise<DriverRideRecord> {
    return this.database.$transaction(async (transaction) => {
      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId, isRental: true },
        include: {
          ...rideInclude,
          serviceType: true,
          fareEstimate: { include: { breakdowns: true } },
        },
      });
      if (!booking) {
        throw new AppError(404, 'RENTAL_NOT_ACTIVE', 'An active rental was not found for this driver.');
      }
      if (booking.rentalFareFinalizedAt) {
        return mapRide(booking);
      }
      if (booking.status !== 'TRIP_STARTED') {
        throw new AppError(409, 'RENTAL_NOT_ACTIVE', 'A rental fare can only be finalized during an active ride.');
      }
      if (booking.rentalWaitingSessions.some((session) => ['REQUESTED', 'ACCEPTED'].includes(session.status))) {
        throw new AppError(409, 'RENTAL_WAITING_ACTIVE', 'End or decline the active waiting request before finalizing the rental fare.');
      }
      if (
        !booking.fareEstimate ||
        !isCabTariffCode(booking.serviceType.code) ||
        booking.rentalRatePerKm === null ||
        booking.rentalWaitingRatePerMinute === null
      ) {
        throw new AppError(500, 'RENTAL_TARIFF_MISSING', 'The rental tariff or fare estimate is not configured.');
      }

      const actualDurationSeconds = booking.startedAt
        ? Math.max(0, Math.floor((now.getTime() - booking.startedAt.getTime()) / 1000))
        : 0;
      const fare = calculateRentalFare(
        actualDistanceMeters,
        booking.serviceType.code,
        booking.rentalPackageHours,
        actualDurationSeconds,
        tollsAmount,
        parkingAmount,
      );
      const pointsRedeemed = Number(booking.titaniumPointsRedeemed);
      const retainedPoints = Math.min(pointsRedeemed, Math.floor(fare.totalAmount * 2 + 0.000001));
      const discountAmount = Number((retainedPoints * 0.5).toFixed(2));
      const finalFare = Number(Math.max(0, fare.totalAmount - discountAmount).toFixed(2));
      const refundedPoints = pointsRedeemed - retainedPoints;

      if (refundedPoints > 0) {
        const account = await transaction.titaniumAccount.findFirst({
          where: { userId: booking.customerId },
        });
        if (!account) {
          throw new AppError(500, 'TITANIUM_ACCOUNT_MISSING', 'The Titanium Points account could not be found.');
        }
        const restored = await transaction.titaniumAccount.update({
          where: { id: account.id },
          data: { balance: { increment: refundedPoints } },
        });
        await transaction.titaniumTransaction.create({
          data: {
            titaniumAccountId: account.id,
            userId: booking.customerId,
            type: 'REFUND',
            amount: refundedPoints,
            description: 'Unused Titanium Points refunded after rental fare finalization.',
            balanceAfter: restored.balance,
          },
        });
      }

      await transaction.booking.update({
        where: { id: bookingId },
        data: {
          rentalActualDistanceMeters: actualDistanceMeters,
          rentalTollsAmount: tollsAmount,
          rentalParkingAmount: parkingAmount,
          rentalFareFinalizedAt: now,
          titaniumPointsRedeemed: retainedPoints,
          titaniumDiscountAmount: discountAmount,
        },
      });
      await transaction.fareEstimate.update({
        where: { bookingId },
        data: {
          distanceMeters: actualDistanceMeters,
          baseFare: fare.packageFare,
          distanceFare: fare.extraDistanceAmount,
          timeFare: fare.extraTimeAmount,
          totalAmount: finalFare,
          breakdowns: {
            deleteMany: {},
            create: [
              { label: `Package fare · ${fare.packageHours} Hours`, amount: fare.packageFare, type: 'BASE' },
              ...(fare.extraDistanceAmount > 0 ? [{ label: `Extra distance · ${fare.extraDistanceKm.toFixed(2)} km at ₹${fare.ratePerKm.toFixed(2)}/km`, amount: fare.extraDistanceAmount, type: 'DISTANCE' }] : []),
              ...(fare.extraTimeAmount > 0 ? [{ label: `Extra time · ${fare.extraTimeMinutes} min at ₹${fare.waitingRatePerMinute.toFixed(2)}/min`, amount: fare.extraTimeAmount, type: 'WAITING' }] : []),
              { label: 'Platform fee', amount: 0, type: 'FEE' },
              ...(tollsAmount > 0 ? [{ label: 'Tolls at actuals', amount: fare.tollsAmount, type: 'TOLL' }] : []),
              ...(parkingAmount > 0 ? [{ label: 'Parking at actuals', amount: fare.parkingAmount, type: 'PARKING' }] : []),
              ...(discountAmount > 0
                ? [{ label: `${retainedPoints} - Titanium points discount`, amount: -discountAmount, type: 'DISCOUNT' }]
                : []),
            ],
          },
        },
      });
      const payment = await transaction.paymentRecord.updateMany({
        where: { bookingId, status: 'PENDING', paymentMode: 'CASH' },
        data: { amount: finalFare },
      });
      if (payment.count !== 1) {
        throw new AppError(409, 'RENTAL_PAYMENT_UNAVAILABLE', 'The rental payment cannot be updated in its current state.');
      }
      await transaction.notification.create({
        data: {
          userId: booking.customerId,
          title: 'Rental fare finalized',
          body: `Rental package and applicable overage charges finalized. Final fare: ₹${finalFare.toFixed(2)}.`,
          type: 'BOOKING',
          metadata: { bookingId },
        },
      });

      const updated = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: rideInclude,
      });
      if (!updated) throw new Error('Finalized rental disappeared during transaction.');
      return mapRide(updated);
    });
  }
  async activateAirConditioning(
    userId: string,
    bookingId: string,
    distanceTravelledMeters: number,
    now: Date,
  ): Promise<DriverFareActivationRecord> {
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 1))`;
      const booking = await transaction.booking.findFirst({
        where: { id: bookingId, driverId: userId },
        include: {
          fareEstimate: true,
          serviceType: true,
        },
      });
      if (!booking) {
        throw new AppError(404, 'DRIVER_RIDE_NOT_FOUND', 'Ride was not found for this driver.');
      }
      if (booking.status !== 'TRIP_STARTED') {
        throw new AppError(409, 'AC_ACTIVATION_RIDE_NOT_IN_PROGRESS', 'AC can only be activated during an active ride.');
      }
      const existingActivations = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "booking_fare_activations"
        WHERE "bookingId" = ${bookingId}
        LIMIT 1
      `;
      if (existingActivations.length > 0) {
        throw new AppError(409, 'AC_ALREADY_ACTIVATED', 'AC has already been activated for this ride.');
      }
      if (!isCabNonAcTariffCode(booking.serviceType.code)) {
        throw new AppError(409, 'AC_TARIFF_NOT_APPLICABLE', 'This ride does not use a supported non-AC Cab tariff.');
      }
      if (!booking.fareEstimate) {
        throw new Error('Active Cab booking is missing its original fare estimate.');
      }

      const adjustment = calculateCabFareAfterAcActivation(
        Number(booking.fareEstimate.distanceMeters),
        distanceTravelledMeters,
        booking.serviceType.code,
      );
      const payment = await transaction.paymentRecord.updateMany({
        where: { bookingId, paymentMode: 'CASH', status: 'PENDING' },
        data: { amount: adjustment.finalFareAmount },
      });
      if (payment.count !== 1) {
        throw new AppError(409, 'AC_FARE_UPDATE_UNAVAILABLE', 'The ride fare cannot be updated in its current payment state.');
      }

      const activationId = randomUUID();
      const savedActivations = await transaction.$queryRaw<{ id: string; createdAt: Date }[]>`
        INSERT INTO "booking_fare_activations" (
          "id",
          "bookingId",
          "driverId",
          "nonAcServiceTypeCode",
          "acServiceTypeCode",
          "activationDistanceMeters",
          "totalDistanceMeters",
          "remainingDistanceMeters",
          "originalFareAmount",
          "fareBeforeActivationAmount",
          "acRemainingFareAmount",
          "finalFareAmount",
          "fareBreakdown",
          "createdAt"
        ) VALUES (
          ${activationId},
          ${bookingId},
          ${userId},
          ${adjustment.nonAcTariffCode},
          ${adjustment.acTariffCode},
          ${adjustment.activationDistanceMeters},
          ${adjustment.totalDistanceMeters},
          ${adjustment.remainingDistanceMeters},
          ${adjustment.originalFareAmount},
          ${adjustment.fareBeforeActivationAmount},
          ${adjustment.acRemainingFareAmount},
          ${adjustment.finalFareAmount},
          ${JSON.stringify(adjustment.distanceBreakdown)}::jsonb,
          ${now}
        )
        RETURNING "id", "createdAt"
      `;
      const activation = savedActivations[0];
      if (!activation) throw new Error('AC fare activation was not saved.');

      await transaction.notification.create({
        data: {
          userId: booking.customerId,
          title: 'Cab fare updated',
          body: 'AC was activated during your ride. The AC tariff applies only to the remaining distance.',
          type: 'BOOKING',
          metadata: { bookingId, fareActivationId: activation.id },
        },
      });

      return {
        bookingId,
        nonAcServiceTypeCode: adjustment.nonAcTariffCode,
        acServiceTypeCode: adjustment.acTariffCode,
        activationDistanceMeters: adjustment.activationDistanceMeters,
        totalDistanceMeters: adjustment.totalDistanceMeters,
        remainingDistanceMeters: adjustment.remainingDistanceMeters,
        originalFareAmount: adjustment.originalFareAmount,
        fareBeforeActivationAmount: adjustment.fareBeforeActivationAmount,
        acRemainingFareAmount: adjustment.acRemainingFareAmount,
        finalFareAmount: adjustment.finalFareAmount,
        fareBreakdown: adjustment.distanceBreakdown,
        createdAt: activation.createdAt,
      };
    });
  }

  async listRides(userId: string): Promise<DriverRideRecord[]> {
    const bookings = await this.database.booking.findMany({
      where: { driverId: userId },
      include: rideInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return bookings.map(mapRide);
  }

  async getEarnings(userId: string, now: Date): Promise<DriverEarnings> {
    const indiaTime = new Date(now.getTime() + 330 * 60 * 1000);
    const dayStartsAt = new Date(
      Date.UTC(indiaTime.getUTCFullYear(), indiaTime.getUTCMonth(), indiaTime.getUTCDate()) -
        330 * 60 * 1000,
    );
    const bookings = await this.database.booking.findMany({
      where: { driverId: userId, status: 'TRIP_COMPLETED' },
      include: {
        fareEstimate: true,
        paymentRecords: {
          where: { paymentMode: 'CASH', status: 'COLLECTED' },
        },
      },
      orderBy: { completedAt: 'desc' },
    });
    const completed = bookings.filter((booking) => booking.fareEstimate);
    return {
      completedRideCount: completed.length,
      todayRideCount: completed.filter(
        (booking) => booking.completedAt !== null && booking.completedAt >= dayStartsAt,
      ).length,
      totalEarnings: completed.reduce(
        (sum, booking) =>
          sum + booking.paymentRecords.reduce((amount, payment) => amount + Number(payment.amount), 0),
        0,
      ),
      todayEarnings: completed
        .filter(
          (booking) =>
            booking.completedAt !== null &&
            booking.completedAt >= dayStartsAt,
        )
        .reduce(
          (sum, booking) =>
            sum + booking.paymentRecords.reduce((amount, payment) => amount + Number(payment.amount), 0),
          0,
        ),
      cashCollected: completed.reduce(
        (sum, booking) =>
          sum + booking.paymentRecords.reduce((amount, payment) => amount + Number(payment.amount), 0),
        0,
      ),
      driverCommission: 0,
      platformFee: 0,
      currency: 'INR',
      dayStartsAt,
    };
  }

  async getNotifications(userId: string): Promise<DriverNotification[]> {
    const notifications = await this.database.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return notifications.map((notification) => ({
      id: notification.id,
      title: notification.title,
      body: notification.body,
      type: notification.type,
      isRead: notification.isRead,
      bookingId: getNotificationBookingId(notification.metadata),
      createdAt: notification.createdAt,
    }));
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    const result = await this.database.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
    return result.count === 1;
  }
}
