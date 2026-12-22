export type RentalCategory = 'ECO' | 'PREMIUM' | 'XL';

export interface RentalPackageCalculation {
  packageHours: number;
  includedKm: number;
  packageFarePaise: number;
  extraDistanceKm: number;
  extraDistanceAmountPaise: number;
  extraTimeMinutes: number;
  extraTimeAmountPaise: number;
  platformFeePaise: 0;
  tollsAmountPaise: number;
  parkingAmountPaise: number;
  totalAmountPaise: number;
}

export const RENTAL_PACKAGE_PRICES_PAISE: Record<RentalCategory, readonly number[]> = {
  ECO: [41_500, 69_500, 94_500, 118_000, 154_500, 180_500, 212_000, 241_500, 272_500, 302_500, 333_500, 354_000],
  PREMIUM: [49_500, 84_000, 109_500, 139_500, 182_000, 212_000, 249_500, 284_000, 321_000, 356_000, 392_500, 416_500],
  XL: [66_500, 106_500, 138_000, 177_000, 216_000, 251_000, 295_500, 336_500, 378_500, 420_000, 464_000, 494_500],
};

export const RENTAL_OVERAGE_RATES_PAISE: Record<RentalCategory, { timePerMinute: number; distancePerKm: number }> = {
  ECO: { timePerMinute: 400, distancePerKm: 1_400 },
  PREMIUM: { timePerMinute: 500, distancePerKm: 1_500 },
  XL: { timePerMinute: 550, distancePerKm: 1_800 },
};

export function rentalCategoryForServiceCode(code: string): RentalCategory | null {
  if (code === 'CAB_ECO_AC') return 'ECO';
  if (code === 'CAB_PREMIUM_AC') return 'PREMIUM';
  if (code === 'CAB_XL_AC') return 'XL';
  return null;
}

export function isRentalPackageHours(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 12;
}

export function calculateRentalPackageFare(
  category: RentalCategory,
  packageHours: number,
  actualDistanceMeters: number,
  actualDurationSeconds: number,
  tollsAmountPaise = 0,
  parkingAmountPaise = 0,
): RentalPackageCalculation {
  if (!isRentalPackageHours(packageHours)) throw new Error('Rental package must be from 1 to 12 hours.');
  if (!Number.isSafeInteger(actualDistanceMeters) || actualDistanceMeters < 0) throw new Error('Rental distance is invalid.');
  if (!Number.isSafeInteger(actualDurationSeconds) || actualDurationSeconds < 0) throw new Error('Rental duration is invalid.');
  if (!Number.isSafeInteger(tollsAmountPaise) || tollsAmountPaise < 0) throw new Error('Tolls amount is invalid.');
  if (!Number.isSafeInteger(parkingAmountPaise) || parkingAmountPaise < 0) throw new Error('Parking amount is invalid.');

  const includedKm = packageHours * 10;
  const includedMeters = includedKm * 1_000;
  const excessMeters = Math.max(0, actualDistanceMeters - includedMeters);
  const extraDistanceKm = excessMeters / 1_000;
  const excessDistancePaise = Number(
    (BigInt(excessMeters) * BigInt(RENTAL_OVERAGE_RATES_PAISE[category].distancePerKm) + 500n) / 1_000n,
  );

  const includedSeconds = packageHours * 60 * 60;
  const excessSeconds = Math.max(0, actualDurationSeconds - includedSeconds);
  const extraTimeMinutes = excessSeconds === 0 ? 0 : Math.ceil(excessSeconds / 60);
  const extraTimePaise = extraTimeMinutes * RENTAL_OVERAGE_RATES_PAISE[category].timePerMinute;
  const packageFarePaise = RENTAL_PACKAGE_PRICES_PAISE[category][packageHours - 1];
  const totalAmountPaise = packageFarePaise + excessDistancePaise + extraTimePaise + tollsAmountPaise + parkingAmountPaise;

  return {
    packageHours,
    includedKm,
    packageFarePaise,
    extraDistanceKm,
    extraDistanceAmountPaise: excessDistancePaise,
    extraTimeMinutes,
    extraTimeAmountPaise: extraTimePaise,
    platformFeePaise: 0,
    tollsAmountPaise,
    parkingAmountPaise,
    totalAmountPaise,
  };
}
