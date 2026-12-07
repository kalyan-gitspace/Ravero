import type { BookingRequest } from '../api/types';

export const RIDE_CATEGORIES = [
  'Auto',
  'Cab',
  'Rentals',
  'Schedule',
  'Transport',
  'Machinery',
  'Outstation',
] as const;

export type RideCategory = typeof RIDE_CATEGORIES[number];
export type RideServiceTypeCode = BookingRequest['serviceTypeCode'];

export const defaultServiceTypeByCategory: Record<RideCategory, RideServiceTypeCode> = {
  Auto: 'AUTO',
  Cab: 'CAB_ECO_NON_AC',
  Rentals: 'CAB_ECO_NON_AC',
  Schedule: 'SCHEDULE',
  Transport: 'TRANSPORT',
  Machinery: 'MACHINERY',
  Outstation: 'OUTSTATION',
};

export function getRideCategoryForServiceType(code: RideServiceTypeCode): RideCategory {
  if (code === 'AUTO') return 'Auto';
  if (code.startsWith('CAB')) return 'Cab';
  if (code === 'RENTALS') return 'Rentals';
  if (code === 'SCHEDULE') return 'Schedule';
  if (code === 'TRANSPORT') return 'Transport';
  if (code === 'MACHINERY') return 'Machinery';
  return 'Outstation';
}

