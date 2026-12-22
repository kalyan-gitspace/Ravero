import { AppError } from '../errors/AppError.js';
import {
  calculateRentalPackageFare,
  rentalCategoryForServiceCode,
  isRentalPackageHours,
  RENTAL_OVERAGE_RATES_PAISE,
} from '@ravero/shared';
import type { CabTariffCode } from './fare.js';

export interface RentalFare {
  packageHours: number;
  includedKm: number;
  packageFare: number;
  distanceMeters: number;
  distanceKm: number;
  distanceAmount: number;
  waitingSeconds: number;
  waitingAmount: number;
  extraDistanceKm: number;
  extraDistanceAmount: number;
  extraTimeMinutes: number;
  extraTimeAmount: number;
  tollsAmount: number;
  parkingAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  ratePerKm: number;
  waitingRatePerMinute: number;
}

export const rentalTariffs = {
  CAB_ECO_AC: { category: 'ECO' },
  CAB_PREMIUM_AC: { category: 'PREMIUM' },
  CAB_XL_AC: { category: 'XL' },
} as const satisfies Partial<Record<CabTariffCode, { category: string }>>;

function toPaise(amount: number, field: string): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new AppError(400, 'RENTAL_AMOUNT_INVALID', `${field} must be a non-negative amount.`);
  }
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise)) throw new AppError(400, 'RENTAL_AMOUNT_INVALID', `${field} must be a safe currency amount.`);
  return paise;
}

export function calculateRentalWaitingCharge(
  waitingSeconds: number,
  waitingRatePerMinute: number,
): number {
  if (!Number.isSafeInteger(waitingSeconds) || waitingSeconds < 0) {
    throw new AppError(400, 'RENTAL_WAITING_DURATION_INVALID', 'Waiting duration must be non-negative whole seconds.');
  }
  const ratePaisePerMinute = toPaise(waitingRatePerMinute, 'Waiting rate');
  const minutes = waitingSeconds === 0 ? 0 : Math.ceil(waitingSeconds / 60);
  return Number(minutes * ratePaisePerMinute) / 100;
}

export function calculateRentalFare(
  distanceMeters: unknown,
  tariffCode: CabTariffCode,
  packageHours = 2,
  actualDurationSeconds = packageHours * 60 * 60,
  tollsAmount = 0,
  parkingAmount = 0,
): RentalFare {
  if (
    typeof distanceMeters !== 'number' ||
    !Number.isSafeInteger(distanceMeters) ||
    distanceMeters < 0 ||
    distanceMeters > 10_000_000
  ) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'A valid rental distance is required.');
  }
  if (!isRentalPackageHours(packageHours)) {
    throw new AppError(400, 'RENTAL_PACKAGE_INVALID', 'Rental package must be from 1 to 12 hours.');
  }
  if (!Number.isSafeInteger(actualDurationSeconds) || actualDurationSeconds < 0) {
    throw new AppError(400, 'RENTAL_DURATION_INVALID', 'Actual rental duration must be non-negative whole seconds.');
  }

  const category = rentalCategoryForServiceCode(tariffCode);
  if (!category) throw new AppError(400, 'RENTAL_VEHICLE_CATEGORY_INVALID', 'Rental vehicle category is invalid.');
  const fare = calculateRentalPackageFare(
    category,
    packageHours,
    distanceMeters,
    actualDurationSeconds,
    toPaise(tollsAmount, 'Tolls'),
    toPaise(parkingAmount, 'Parking'),
  );
  const rates = RENTAL_OVERAGE_RATES_PAISE[category];

  return {
    packageHours,
    includedKm: fare.includedKm,
    packageFare: fare.packageFarePaise / 100,
    distanceMeters,
    distanceKm: distanceMeters / 1_000,
    distanceAmount: fare.extraDistanceAmountPaise / 100,
    waitingSeconds: actualDurationSeconds,
    waitingAmount: fare.extraTimeAmountPaise / 100,
    extraDistanceKm: fare.extraDistanceKm,
    extraDistanceAmount: fare.extraDistanceAmountPaise / 100,
    extraTimeMinutes: fare.extraTimeMinutes,
    extraTimeAmount: fare.extraTimeAmountPaise / 100,
    tollsAmount: fare.tollsAmountPaise / 100,
    parkingAmount: fare.parkingAmountPaise / 100,
    platformFeeAmount: 0,
    totalAmount: fare.totalAmountPaise / 100,
    ratePerKm: rates.distancePerKm / 100,
    waitingRatePerMinute: rates.timePerMinute / 100,
  };
}
