import { AppError } from '../errors/AppError.js';
import type { CabTariffCode } from './fare.js';

export const rentalTariffs = {
  CAB_ECO_NON_AC: { ratePaisePerKm: 2_600, waitingPaisePerMinute: 200 },
  CAB_ECO_AC: { ratePaisePerKm: 2_800, waitingPaisePerMinute: 200 },
  CAB_PREMIUM_NON_AC: { ratePaisePerKm: 2_800, waitingPaisePerMinute: 250 },
  CAB_PREMIUM_AC: { ratePaisePerKm: 3_000, waitingPaisePerMinute: 250 },
  CAB_XL_NON_AC: { ratePaisePerKm: 3_300, waitingPaisePerMinute: 300 },
  CAB_XL_AC: { ratePaisePerKm: 3_500, waitingPaisePerMinute: 300 },
} as const satisfies Record<
  CabTariffCode,
  { ratePaisePerKm: number; waitingPaisePerMinute: number }
>;

export interface RentalFare {
  distanceMeters: number;
  distanceKm: number;
  distanceAmount: number;
  waitingSeconds: number;
  waitingAmount: number;
  tollsAmount: number;
  parkingAmount: number;
  totalAmount: number;
  ratePerKm: number;
  waitingRatePerMinute: number;
}

function toPaise(amount: number, field: string): number {
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new AppError(400, 'RENTAL_AMOUNT_INVALID', `${field} must be a non-negative amount.`);
  }
  return Math.round(amount * 100);
}

export function calculateRentalWaitingCharge(
  waitingSeconds: number,
  waitingRatePerMinute: number,
): number {
  if (!Number.isSafeInteger(waitingSeconds) || waitingSeconds < 0) {
    throw new AppError(400, 'RENTAL_WAITING_DURATION_INVALID', 'Waiting duration must be non-negative whole seconds.');
  }
  const ratePaisePerMinute = toPaise(waitingRatePerMinute, 'Waiting rate');
  const amountPaise =
    (BigInt(waitingSeconds) * BigInt(ratePaisePerMinute) + 30n) / 60n;
  return Number(amountPaise) / 100;
}

export function calculateRentalFare(
  distanceMeters: unknown,
  tariffCode: CabTariffCode,
  waitingSeconds = 0,
  tollsAmount = 0,
  parkingAmount = 0,
  rateOverride?: { ratePerKm: number; waitingRatePerMinute: number },
): RentalFare {
  if (
    typeof distanceMeters !== 'number' ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters <= 0 ||
    distanceMeters > 10_000_000 ||
    !Number.isSafeInteger(Math.round(distanceMeters * 100))
  ) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'A positive, finite rental distance is required.');
  }
  if (!Number.isSafeInteger(waitingSeconds) || waitingSeconds < 0) {
    throw new AppError(400, 'RENTAL_WAITING_DURATION_INVALID', 'Waiting duration must be non-negative whole seconds.');
  }

  const configuredTariff = rentalTariffs[tariffCode];
  const ratePaisePerKm = rateOverride
    ? toPaise(rateOverride.ratePerKm, 'Rental rate')
    : configuredTariff.ratePaisePerKm;
  const waitingRatePerMinute = rateOverride
    ? toPaise(rateOverride.waitingRatePerMinute, 'Waiting rate')
    : configuredTariff.waitingPaisePerMinute;
  const distanceCm = BigInt(Math.round(distanceMeters * 100));
  const distancePaise =
    (distanceCm * BigInt(ratePaisePerKm) + 50_000n) / 100_000n;
  const waitingAmount = calculateRentalWaitingCharge(
    waitingSeconds,
    waitingRatePerMinute / 100,
  );
  const waitingPaise = Math.round(waitingAmount * 100);
  const tollsPaise = toPaise(tollsAmount, 'Tolls');
  const parkingPaise = toPaise(parkingAmount, 'Parking');
  const totalPaise = Number(distancePaise) + waitingPaise + tollsPaise + parkingPaise;

  return {
    distanceMeters: Math.round(distanceMeters * 100) / 100,
    distanceKm: Math.round(distanceMeters * 100) / 100_000,
    distanceAmount: Number(distancePaise) / 100,
    waitingSeconds,
    waitingAmount: Number(waitingPaise) / 100,
    tollsAmount: tollsPaise / 100,
    parkingAmount: parkingPaise / 100,
    totalAmount: totalPaise / 100,
    ratePerKm: ratePaisePerKm / 100,
    waitingRatePerMinute: waitingRatePerMinute / 100,
  };
}
