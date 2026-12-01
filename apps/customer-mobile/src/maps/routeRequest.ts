import type { SelectedLocation } from '../api/types';

export interface RouteCoordinates {
  latitude: number;
  longitude: number;
}

export function createMapRouteRequest(
  origin: Pick<SelectedLocation, 'latitude' | 'longitude'>,
  destination: Pick<SelectedLocation, 'latitude' | 'longitude'>,
): { origin: RouteCoordinates; destination: RouteCoordinates } {
  return {
    origin: {
      latitude: origin.latitude,
      longitude: origin.longitude,
    },
    destination: {
      latitude: destination.latitude,
      longitude: destination.longitude,
    },
  };
}
