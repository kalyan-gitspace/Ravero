import { AppError } from '../errors/AppError.js';

const PAISE_PER_RUPEE = 100n;
const CENTIMETERS_PER_KILOMETER = 100_000n;
const BASE_FARE_PAISE = 3_000n;

const progressiveSlabs = [
  { upperBoundCm: 500_000, ratePaisePerKm: 1_300, label: '1.6–5 km at ₹13/km' },
  { upperBoundCm: 1_000_000, ratePaisePerKm: 1_100, label: '5–10 km at ₹11/km' },
  { upperBoundCm: 2_000_000, ratePaisePerKm: 1_050, label: '10–20 km at ₹10.50/km' },
  { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 1_000, label: 'Above 20 km at ₹10/km' },
] as const;

export const cabTariffs = {
  CAB_ECO_NON_AC: {
    name: 'Ravero-Eco Non AC',
    baseFarePaise: 11_000,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 2_100, label: '3–12 km at ₹21/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 1_350, label: 'Above 12 km at ₹13.50/km' },
    ],
  },
  CAB_ECO_AC: {
    name: 'Ravero-Eco AC',
    baseFarePaise: 12_000,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 2_300, label: '3–12 km at ₹23/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 1_400, label: 'Above 12 km at ₹14/km' },
    ],
  },
  CAB_PREMIUM_NON_AC: {
    name: 'Premium Non AC',
    baseFarePaise: 13_000,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 2_400, label: '3–12 km at ₹24/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 1_450, label: 'Above 12 km at ₹14.50/km' },
    ],
  },
  CAB_PREMIUM_AC: {
    name: 'Premium AC',
    baseFarePaise: 14_500,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 2_700, label: '3–12 km at ₹27/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 1_600, label: 'Above 12 km at ₹16/km' },
    ],
  },
  CAB_XL_NON_AC: {
    name: 'Ravero-XL Non AC',
    baseFarePaise: 17_000,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 2_900, label: '3–12 km at ₹29/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 2_200, label: 'Above 12 km at ₹22/km' },
    ],
  },
  CAB_XL_AC: {
    name: 'Ravero-XL AC',
    baseFarePaise: 19_000,
    slabs: [
      { upperBoundCm: 1_200_000, ratePaisePerKm: 3_300, label: '3–12 km at ₹33/km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 2_600, label: 'Above 12 km at ₹26/km' },
    ],
  },
} as const;

export type CabTariffCode = keyof typeof cabTariffs;
export const twoWheelerTariffs = {
  BIKE: {
    name: 'RAVERO Bike',
    baseFarePaise: 2_800,
    platformFeePaise: 0,
    slabs: [
      { upperBoundCm: 1_000_000, ratePaisePerKm: 700, label: '2–10 km' },
      { upperBoundCm: 1_500_000, ratePaisePerKm: 800, label: '10–15 km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 850, label: 'Above 15 km' },
    ],
  },
  SCOOTY: {
    name: 'RAVERO Scooty',
    baseFarePaise: 3_200,
    platformFeePaise: 0,
    slabs: [
      { upperBoundCm: 1_000_000, ratePaisePerKm: 1_100, label: '2–10 km' },
      { upperBoundCm: Number.POSITIVE_INFINITY, ratePaisePerKm: 900, label: 'Above 10 km' },
    ],
  },
} as const;
export type TwoWheelerTariffCode = keyof typeof twoWheelerTariffs;

export const acTariffByNonAc = {
  CAB_ECO_NON_AC: 'CAB_ECO_AC',
  CAB_PREMIUM_NON_AC: 'CAB_PREMIUM_AC',
  CAB_XL_NON_AC: 'CAB_XL_AC',
} as const satisfies Record<string, CabTariffCode>;
export type CabNonAcTariffCode = keyof typeof acTariffByNonAc;

export function isCabTariffCode(code: string): code is CabTariffCode {
  return Object.prototype.hasOwnProperty.call(cabTariffs, code);
}

export function isTwoWheelerTariffCode(code: string): code is TwoWheelerTariffCode {
  return Object.prototype.hasOwnProperty.call(twoWheelerTariffs, code);
}

export function isCabNonAcTariffCode(code: string): code is CabNonAcTariffCode {
  return Object.prototype.hasOwnProperty.call(acTariffByNonAc, code);
}

export const AUTO_FARE_ROUNDING_POLICY = 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL' as const;

export interface FareSlabBreakdown {
  label: string;
  distanceKm: number;
  ratePerKm: number | null;
  amount: number;
}

export interface AutoFare {
  distanceMeters: number;
  distanceKm: number;
  baseAmount: number;
  distanceAmount: number;
  timeAmount: 0;
  platformFeeAmount: number;
  driverCommissionAmount: 0;
  totalAmount: number;
  roundingPolicy: typeof AUTO_FARE_ROUNDING_POLICY;
  distanceBreakdown: FareSlabBreakdown[];
}

export interface CabFareAdjustment {
  nonAcTariffCode: CabNonAcTariffCode;
  acTariffCode: (typeof acTariffByNonAc)[CabNonAcTariffCode];
  totalDistanceMeters: number;
  activationDistanceMeters: number;
  remainingDistanceMeters: number;
  originalFareAmount: number;
  fareBeforeActivationAmount: number;
  acRemainingFareAmount: number;
  finalFareAmount: number;
  distanceBreakdown: FareSlabBreakdown[];
}

function formatPaisePerKilometer(ratePaisePerKm: number): string {
  const ratePerKm = ratePaisePerKm / Number(PAISE_PER_RUPEE);
  return ratePaisePerKm % Number(PAISE_PER_RUPEE) === 0
    ? ratePerKm.toFixed(0)
    : ratePerKm.toFixed(2);
}

export function calculateTwoWheelerFare(
  distanceMeters: unknown,
  tariffCode: TwoWheelerTariffCode,
): AutoFare {
  const distanceCm = toDistanceCentimeters(distanceMeters);
  const tariff = twoWheelerTariffs[tariffCode];
  const denominator = CENTIMETERS_PER_KILOMETER;
  const baseDistanceCm = 200_000;
  let previousUpperBoundCm = baseDistanceCm;
  let distancePaiseNumerator = 0n;
  const slabNumerators: {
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
      slabNumerators.push({
        label: `${slab.label} at ₹${formatPaisePerKilometer(slab.ratePaisePerKm)}/km`,
        distanceCm: slabDistanceCm,
        ratePaisePerKm: slab.ratePaisePerKm,
        numerator,
      });
    }
    previousUpperBoundCm = slab.upperBoundCm;
  }

  const distancePaise = (distancePaiseNumerator + denominator / 2n) / denominator;
  const roundedSlabAmounts = slabNumerators.map((slab) =>
    Number((slab.numerator + denominator / 2n) / denominator),
  );
  const roundedSlabTotal = roundedSlabAmounts.reduce((sum, amount) => sum + amount, 0);
  if (roundedSlabAmounts.length > 0) {
    roundedSlabAmounts[roundedSlabAmounts.length - 1] += Number(distancePaise) - roundedSlabTotal;
  }

  const baseFarePaise = BigInt(tariff.baseFarePaise);
  const platformFeePaise = BigInt(tariff.platformFeePaise);
  const totalPaise = baseFarePaise + distancePaise + platformFeePaise;

  return {
    distanceMeters: distanceCm / 100,
    distanceKm: distanceCm / 100_000,
    baseAmount: tariff.baseFarePaise / Number(PAISE_PER_RUPEE),
    distanceAmount: Number(distancePaise) / Number(PAISE_PER_RUPEE),
    timeAmount: 0,
    platformFeeAmount: Number(platformFeePaise) / Number(PAISE_PER_RUPEE),
    driverCommissionAmount: 0,
    totalAmount: Number(totalPaise) / Number(PAISE_PER_RUPEE),
    roundingPolicy: AUTO_FARE_ROUNDING_POLICY,
    distanceBreakdown: [
      {
        label: 'First 2 km fixed fare',
        distanceKm: Math.min(distanceCm, baseDistanceCm) / 100_000,
        ratePerKm: null,
        amount: Number(baseFarePaise) / Number(PAISE_PER_RUPEE),
      },
      ...slabNumerators.map((slab, index) => ({
        label: slab.label,
        distanceKm: slab.distanceCm / 100_000,
        ratePerKm: slab.ratePaisePerKm / Number(PAISE_PER_RUPEE),
        amount: roundedSlabAmounts[index] / Number(PAISE_PER_RUPEE),
      })),
    ],
  };
}

function toDistanceCentimeters(distanceMeters: unknown, allowZero = false): number {
  if (
    typeof distanceMeters !== 'number' ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters < 0 ||
    (!allowZero && distanceMeters === 0)
  ) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'A positive, finite route distance is required.');
  }

  const distanceCm = Math.round(distanceMeters * 100);
  if (!Number.isSafeInteger(distanceCm) || (!allowZero && distanceCm <= 0)) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'The route distance is outside the supported range.');
  }
  return distanceCm;
}

function calculateDistanceSlabs(
  startDistanceCm: number,
  endDistanceCm: number,
  tariff: (typeof cabTariffs)[CabTariffCode],
): { label: string; distanceCm: number; ratePaisePerKm: number; amountPaise: number }[] {
  const denominator = CENTIMETERS_PER_KILOMETER;
  let previousUpperBoundCm = 300_000;
  const amounts: { label: string; distanceCm: number; ratePaisePerKm: number; amountPaise: number }[] = [];

  for (const slab of tariff.slabs) {
    const slabStartCm = Math.max(startDistanceCm, previousUpperBoundCm);
    const slabEndCm = Math.min(endDistanceCm, slab.upperBoundCm);
    const slabDistanceCm = Math.max(0, slabEndCm - slabStartCm);
    if (slabDistanceCm > 0) {
      const numerator = BigInt(slabDistanceCm) * BigInt(slab.ratePaisePerKm);
      amounts.push({
        label: slab.label,
        distanceCm: slabDistanceCm,
        ratePaisePerKm: slab.ratePaisePerKm,
        amountPaise: Number((numerator + denominator / 2n) / denominator),
      });
    }
    previousUpperBoundCm = slab.upperBoundCm;
  }
  return amounts;
}

export function calculateAutoFare(distanceMeters: unknown): AutoFare {
  if (
    typeof distanceMeters !== 'number' ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters <= 0
  ) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'A positive, finite route distance is required.');
  }

  const distanceCm = Math.round(distanceMeters * 100);
  if (!Number.isSafeInteger(distanceCm) || distanceCm <= 0) {
    throw new AppError(400, 'INVALID_ROUTE_DISTANCE', 'The ORS route distance is outside the supported range.');
  }

  let remainingCm = distanceCm - 160_000;
  let previousUpperBoundCm = 160_000;
  let distancePaiseNumerator = 0n;
  const slabNumerators: { label: string; distanceCm: number; ratePaisePerKm: number; numerator: bigint }[] = [];

  for (const slab of progressiveSlabs) {
    if (remainingCm <= 0) break;
    const availableCm = slab.upperBoundCm - previousUpperBoundCm;
    const slabDistanceCm = Math.min(remainingCm, availableCm);
    if (slabDistanceCm <= 0) break;
    const numerator = BigInt(slabDistanceCm) * BigInt(slab.ratePaisePerKm);
    distancePaiseNumerator += numerator;
    slabNumerators.push({
      label: slab.label,
      distanceCm: slabDistanceCm,
      ratePaisePerKm: slab.ratePaisePerKm,
      numerator,
    });
    remainingCm -= slabDistanceCm;
    previousUpperBoundCm = slab.upperBoundCm;
  }

  const denominator = CENTIMETERS_PER_KILOMETER;
  const distancePaise = (distancePaiseNumerator + denominator / 2n) / denominator;
  const totalPaise = BASE_FARE_PAISE + distancePaise;
  const roundedSlabAmounts = slabNumerators.map((slab) =>
    Number((slab.numerator + denominator / 2n) / denominator),
  );
  const roundedSlabTotal = roundedSlabAmounts.reduce((sum, amount) => sum + amount, 0);
  if (roundedSlabAmounts.length > 0) {
    roundedSlabAmounts[roundedSlabAmounts.length - 1] += Number(distancePaise) - roundedSlabTotal;
  }

  return {
    distanceMeters: distanceCm / 100,
    distanceKm: distanceCm / 100_000,
    baseAmount: Number(BASE_FARE_PAISE) / Number(PAISE_PER_RUPEE),
    distanceAmount: Number(distancePaise) / Number(PAISE_PER_RUPEE),
    timeAmount: 0,
    platformFeeAmount: 0,
    driverCommissionAmount: 0,
    totalAmount: Number(totalPaise) / Number(PAISE_PER_RUPEE),
    roundingPolicy: AUTO_FARE_ROUNDING_POLICY,
    distanceBreakdown: [
      {
        label: 'First 1.6 km fixed fare',
        distanceKm: Math.min(distanceCm, 160_000) / 100_000,
        ratePerKm: null,
        amount: Number(BASE_FARE_PAISE) / Number(PAISE_PER_RUPEE),
      },
      ...slabNumerators.map((slab, index) => ({
        label: slab.label,
        distanceKm: slab.distanceCm / 100_000,
        ratePerKm: slab.ratePaisePerKm / Number(PAISE_PER_RUPEE),
        amount: roundedSlabAmounts[index] / Number(PAISE_PER_RUPEE),
      })),
    ],
  };
}

export function calculateCabFare(distanceMeters: unknown, tariffCode: CabTariffCode): AutoFare {
  const distanceCm = toDistanceCentimeters(distanceMeters);

  const tariff = cabTariffs[tariffCode];
  const baseDistanceCm = 300_000;
  const denominator = CENTIMETERS_PER_KILOMETER;
  let remainingCm = distanceCm - baseDistanceCm;
  let previousUpperBoundCm = baseDistanceCm;
  let distancePaiseNumerator = 0n;
  const slabNumerators: {
    label: string;
    distanceCm: number;
    ratePaisePerKm: number;
    numerator: bigint;
  }[] = [];

  for (const slab of tariff.slabs) {
    if (remainingCm <= 0) break;
    const availableCm = slab.upperBoundCm - previousUpperBoundCm;
    const slabDistanceCm = Math.min(remainingCm, availableCm);
    if (slabDistanceCm <= 0) break;
    const numerator = BigInt(slabDistanceCm) * BigInt(slab.ratePaisePerKm);
    distancePaiseNumerator += numerator;
    slabNumerators.push({
      label: slab.label,
      distanceCm: slabDistanceCm,
      ratePaisePerKm: slab.ratePaisePerKm,
      numerator,
    });
    remainingCm -= slabDistanceCm;
    previousUpperBoundCm = slab.upperBoundCm;
  }

  const distancePaise = (distancePaiseNumerator + denominator / 2n) / denominator;
  const totalPaise = BigInt(tariff.baseFarePaise) + distancePaise;
  const roundedSlabAmounts = slabNumerators.map((slab) =>
    Number((slab.numerator + denominator / 2n) / denominator),
  );
  const roundedSlabTotal = roundedSlabAmounts.reduce((sum, amount) => sum + amount, 0);
  if (roundedSlabAmounts.length > 0) {
    roundedSlabAmounts[roundedSlabAmounts.length - 1] += Number(distancePaise) - roundedSlabTotal;
  }

  return {
    distanceMeters: distanceCm / 100,
    distanceKm: distanceCm / 100_000,
    baseAmount: tariff.baseFarePaise / 100,
    distanceAmount: Number(distancePaise) / 100,
    timeAmount: 0,
    platformFeeAmount: 0,
    driverCommissionAmount: 0,
    totalAmount: Number(totalPaise) / 100,
    roundingPolicy: AUTO_FARE_ROUNDING_POLICY,
    distanceBreakdown: [
      {
        label: 'First 3 km fixed fare',
        distanceKm: Math.min(distanceCm, baseDistanceCm) / 100_000,
        ratePerKm: null,
        amount: tariff.baseFarePaise / 100,
      },
      ...slabNumerators.map((slab, index) => ({
        label: slab.label,
        distanceKm: slab.distanceCm / 100_000,
        ratePerKm: slab.ratePaisePerKm / 100,
        amount: roundedSlabAmounts[index] / 100,
      })),
    ],
  };
}

export function calculateCabFareAfterAcActivation(
  totalDistanceMeters: unknown,
  activationDistanceMeters: unknown,
  nonAcTariffCode: CabNonAcTariffCode,
): CabFareAdjustment {
  const totalDistanceCm = toDistanceCentimeters(totalDistanceMeters);
  const activationDistanceCm = toDistanceCentimeters(activationDistanceMeters, true);
  if (activationDistanceCm > totalDistanceCm) {
    throw new AppError(400, 'INVALID_AC_ACTIVATION_DISTANCE', 'AC activation distance cannot exceed the trip distance.');
  }

  const acTariffCode = acTariffByNonAc[nonAcTariffCode];
  const nonAcTariff = cabTariffs[nonAcTariffCode];
  const acTariff = cabTariffs[acTariffCode];
  const baseDistanceCm = Math.min(totalDistanceCm, 300_000);
  const baseFarePaise = nonAcTariff.baseFarePaise;
  const nonAcSlabs = calculateDistanceSlabs(
    300_000,
    activationDistanceCm,
    nonAcTariff,
  );
  const acSlabs = calculateDistanceSlabs(
    activationDistanceCm,
    totalDistanceCm,
    acTariff,
  );
  const nonAcDistancePaise = nonAcSlabs.reduce((total, slab) => total + slab.amountPaise, 0);
  const acDistancePaise = acSlabs.reduce((total, slab) => total + slab.amountPaise, 0);
  const fareBeforeActivationPaise = baseFarePaise + nonAcDistancePaise;
  const finalFarePaise = fareBeforeActivationPaise + acDistancePaise;
  const originalFare = calculateCabFare(totalDistanceCm / 100, nonAcTariffCode);

  return {
    nonAcTariffCode,
    acTariffCode,
    totalDistanceMeters: totalDistanceCm / 100,
    activationDistanceMeters: activationDistanceCm / 100,
    remainingDistanceMeters: (totalDistanceCm - activationDistanceCm) / 100,
    originalFareAmount: originalFare.totalAmount,
    fareBeforeActivationAmount: fareBeforeActivationPaise / 100,
    acRemainingFareAmount: acDistancePaise / 100,
    finalFareAmount: finalFarePaise / 100,
    distanceBreakdown: [
      {
        label: 'Initial fixed fare (first 3 km)',
        distanceKm: baseDistanceCm / 100_000,
        ratePerKm: null,
        amount: baseFarePaise / 100,
      },
      ...nonAcSlabs.map((slab) => ({
        label: `Non-AC · ${slab.label}`,
        distanceKm: slab.distanceCm / 100_000,
        ratePerKm: slab.ratePaisePerKm / 100,
        amount: slab.amountPaise / 100,
      })),
      ...acSlabs.map((slab) => ({
        label: `AC · ${slab.label}`,
        distanceKm: slab.distanceCm / 100_000,
        ratePerKm: slab.ratePaisePerKm / 100,
        amount: slab.amountPaise / 100,
      })),
    ],
  };
}
