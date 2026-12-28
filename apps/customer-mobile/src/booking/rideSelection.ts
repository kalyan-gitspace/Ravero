import type { BookingRequest } from '../api/types';

export const RIDE_CATEGORIES = [
  'Bike',
  'Scooty',
  'Auto',
  'Cab',
  'Schedule',
  'Engage',
  'Rentals',
  'Parcel',
] as const;

export type RideCategory =
  | typeof RIDE_CATEGORIES[number]
  | 'Machinery'
  | 'Outstation';
export type RideServiceTypeCode = BookingRequest['serviceTypeCode'];

export const defaultServiceTypeByCategory: Record<RideCategory, RideServiceTypeCode> = {
  Bike: 'BIKE',
  Scooty: 'SCOOTY',
  Auto: 'AUTO',
  Cab: 'CAB_ECO_NON_AC',
  Schedule: 'SCHEDULE',
  Engage: 'ENGAGE',
  Rentals: 'CAB_ECO_AC',
  Parcel: 'TRANSPORT',
  Machinery: 'MACHINERY',
  Outstation: 'OUTSTATION',
};

export function getRideCategoryForServiceType(code: RideServiceTypeCode): RideCategory {
  if (code === 'BIKE') return 'Bike';
  if (code === 'SCOOTY') return 'Scooty';
  if (code === 'AUTO') return 'Auto';
  if (code.startsWith('CAB')) return 'Cab';
  if (code === 'SCHEDULE') return 'Schedule';
  if (code === 'ENGAGE') return 'Engage';
  if (code === 'RENTALS') return 'Rentals';
  // Transport remains implemented in the API and is intentionally retained for reactivation.
  if (code === 'TRANSPORT') return 'Parcel';
  if (code === 'MACHINERY') return 'Machinery';
  return 'Outstation';
}

