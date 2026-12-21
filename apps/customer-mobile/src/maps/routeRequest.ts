import type { SelectedLocation } from '../api/types';

export interface RouteCoordinates {
  latitude: number;
  longitude: number;
}

export function createMapRouteRequest(
  origin: Pick<SelectedLocation, 'latitude' | 'longitude'>,
  destination: Pick<SelectedLocation, 'latitude' | 'longitude'>,
  stops: RouteCoordinates[] = [],
): { origin: RouteCoordinates; destination: RouteCoordinates; stops?: RouteCoordinates[] } {
  return {
    origin: {
      latitude: origin.latitude,
      longitude: origin.longitude,
    },
    destination: {
      latitude: destination.latitude,
      longitude: destination.longitude,
    },
    ...(stops.length > 0 ? { stops } : {}),
  };
}
