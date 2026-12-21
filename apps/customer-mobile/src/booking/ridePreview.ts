import type {
  BookingEstimate,
  BookingLocation,
  BookingRequest,
  MapRoute,
  SelectedLocation,
} from '../api/types';
import type { RideServiceTypeCode } from './rideSelection';

type Coordinates = { latitude: number; longitude: number };
const COORDINATE_PRECISION = 1_000_000;
export const SAME_LOCATION_ERROR =
  'Pickup and destination cannot be the same. Please choose a different destination.';

export type { RideCategory } from './rideSelection';

export function areSameRideCoordinates(
  first: Coordinates,
  second: Coordinates,
): boolean {
  const coordinates = [
    first.latitude,
    first.longitude,
    second.latitude,
    second.longitude,
  ];
  if (
    !coordinates.every(Number.isFinite) ||
    first.latitude < -90 ||
    first.latitude > 90 ||
    second.latitude < -90 ||
    second.latitude > 90 ||
    first.longitude < -180 ||
    first.longitude > 180 ||
    second.longitude < -180 ||
    second.longitude > 180
  ) {
    return false;
  }

  return (
    Math.round(first.latitude * COORDINATE_PRECISION) ===
      Math.round(second.latitude * COORDINATE_PRECISION) &&
    Math.round(first.longitude * COORDINATE_PRECISION) ===
      Math.round(second.longitude * COORDINATE_PRECISION)
  );
}

export function isSupportedRideCategory(code: RideServiceTypeCode): boolean {
  return code === 'BIKE' ||
    code === 'SCOOTY' ||
    code === 'AUTO' ||
    code === 'CAB_ECO_NON_AC' ||
    code === 'CAB_ECO_AC' ||
    code === 'CAB_PREMIUM_NON_AC' ||
    code === 'CAB_PREMIUM_AC' ||
    code === 'CAB_XL_NON_AC' ||
    code === 'CAB_XL_AC';
}

export function shouldUseRentalTariff(
  code: RideServiceTypeCode,
  rentalMode: boolean,
): boolean {
  return rentalMode && code.startsWith('CAB_');
}

export function selectShortestValidRoute(routes: MapRoute[]): MapRoute | null {
  const validRoutes = routes.filter((route) => {
    if (
      !route ||
      typeof route.fareRouteToken !== 'string' ||
      !route.fareRouteToken.trim() ||
      !Number.isFinite(route.distanceMeters) ||
      route.distanceMeters <= 0 ||
      !Number.isFinite(route.durationSeconds) ||
      route.durationSeconds <= 0 ||
      !Array.isArray(route.geometry?.coordinates) ||
      route.geometry.coordinates.length < 2
    ) {
      return false;
    }
    return route.geometry.coordinates.every(
      (coordinate) =>
        Array.isArray(coordinate) &&
        coordinate.length === 2 &&
        Number.isFinite(coordinate[0]) &&
        coordinate[0] >= -180 &&
        coordinate[0] <= 180 &&
        Number.isFinite(coordinate[1]) &&
        coordinate[1] >= -90 &&
        coordinate[1] <= 90,
    );
  });
  return validRoutes.sort(
    (first, second) =>
      first.distanceMeters - second.distanceMeters ||
      first.durationSeconds - second.durationSeconds,
  )[0] ?? null;
}

export function createRideBookingRequest(
  serviceTypeCode: RideServiceTypeCode,
  pickup: SelectedLocation,
  drop: SelectedLocation,
  stops: BookingLocation[],
  scheduledAt?: string,
  rental = false,
  rentalPackageHours = 2,
): BookingRequest | null {
  if (rental && !['CAB_ECO_AC', 'CAB_PREMIUM_AC', 'CAB_XL_AC'].includes(serviceTypeCode)) {
    return null;
  }
  if (!isSupportedRideCategory(serviceTypeCode) || areSameRideCoordinates(pickup, drop)) {
    return null;
  }

  const toBookingLocation = (location: SelectedLocation): BookingLocation => ({
    label: location.label,
    address: location.address,
    latitude: location.latitude,
    longitude: location.longitude,
    ...(location.placeId ? { placeId: location.placeId } : {}),
  });

  return {
    serviceTypeCode,
    pickup: toBookingLocation(pickup),
    dropoff: toBookingLocation(drop),
    stops,
    ...(rental ? { rental: true } : {}),
    ...(rental ? { rentalPackageHours } : {}),
    ...(scheduledAt ? { scheduledAt } : {}),
  };
}

export interface RidePreviewApi {
  computeRoute(origin: Coordinates, destination: Coordinates): Promise<MapRoute[]>;
  estimateBooking(request: BookingRequest, fareRouteToken: string): Promise<BookingEstimate>;
}

export type RidePreviewResult =
  | { ok: true; routes: MapRoute[]; estimate: BookingEstimate; fareRouteToken: string }
  | { ok: false; step: 'route' | 'fare'; error: unknown };

export async function estimateSelectedRoute(
  api: RidePreviewApi,
  request: BookingRequest,
  route: MapRoute,
): Promise<BookingEstimate> {
  const origin = getCoordinates(request.pickup);
  const destination = getCoordinates(request.dropoff);
  if (origin && destination && areSameRideCoordinates(origin, destination)) {
    throw new Error(SAME_LOCATION_ERROR);
  }
  if (!route.fareRouteToken) {
    throw new Error('The selected ORS route is missing its fare quote.');
  }
  return api.estimateBooking(request, route.fareRouteToken);
}

function getCoordinates(
  location: BookingRequest['pickup'],
): Coordinates | null {
  const { latitude, longitude } = location;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export async function loadRidePreview(
  api: RidePreviewApi,
  request: BookingRequest,
  onRoute?: (routes: MapRoute[]) => void,
): Promise<RidePreviewResult> {
  const origin = getCoordinates(request.pickup);
  const destination = getCoordinates(request.dropoff);
  if (!origin || !destination) {
    return {
      ok: false,
      step: 'route',
      error: new Error('Choose valid pickup and destination locations.'),
    };
  }
  if (areSameRideCoordinates(origin, destination)) {
    return {
      ok: false,
      step: 'route',
      error: new Error(SAME_LOCATION_ERROR),
    };
  }

  let routes: MapRoute[];
  try {
    routes = await api.computeRoute(origin, destination);
  } catch (error) {
    return { ok: false, step: 'route', error };
  }
  if (routes.length === 0) {
    return {
      ok: false,
      step: 'route',
      error: new Error('No road route was found for these locations.'),
    };
  }

  const shortestRoute = selectShortestValidRoute(routes);
  if (!shortestRoute) {
    return {
      ok: false,
      step: 'route',
      error: new Error('No valid road route was found for these locations.'),
    };
  }

  onRoute?.([shortestRoute]);
  try {
    const fareRouteToken = shortestRoute.fareRouteToken;
    if (!fareRouteToken) {
      return {
        ok: false,
        step: 'fare',
        error: new Error('The selected ORS route is missing its fare quote.'),
      };
    }
    const estimate = await estimateSelectedRoute(api, request, shortestRoute);
    return { ok: true, routes: [shortestRoute], estimate, fareRouteToken };
  } catch (error) {
    return { ok: false, step: 'fare', error };
  }
}
