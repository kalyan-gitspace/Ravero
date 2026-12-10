import type { SelectedLocation } from '../api/types';
import type { LocationTarget } from './types';

type MapCoordinates = Pick<SelectedLocation, 'latitude' | 'longitude'>;

export type MapConfirmationDestination =
  | 'return-to-existing-flow'
  | 'open-route-preview';

export interface MapSelectionConfirmation {
  location: SelectedLocation;
  pickup: SelectedLocation | null;
  drop: SelectedLocation | null;
  destination: MapConfirmationDestination;
}

export function hasValidMapCoordinates(
  location: MapCoordinates | null,
): boolean {
  return Boolean(
    location &&
      Number.isFinite(location.latitude) &&
      location.latitude >= -90 &&
      location.latitude <= 90 &&
      Number.isFinite(location.longitude) &&
      location.longitude >= -180 &&
      location.longitude <= 180,
  );
}

export function resolveMapSelection(
  target: LocationTarget,
  geocodedLocation: SelectedLocation,
  center: MapCoordinates,
  pickup: SelectedLocation | null,
  drop: SelectedLocation | null,
  returnTo?: string,
): MapSelectionConfirmation {
  const location = {
    ...geocodedLocation,
    latitude: center.latitude,
    longitude: center.longitude,
  };
  const nextPickup = target === 'pickup' ? location : pickup;
  const nextDrop = target === 'drop' ? location : drop;
  const hasBothLocations =
    hasValidMapCoordinates(nextPickup) && hasValidMapCoordinates(nextDrop);

  return {
    location,
    pickup: nextPickup,
    drop: nextDrop,
    destination:
      returnTo === 'ride-selection' || !hasBothLocations
        ? 'return-to-existing-flow'
        : 'open-route-preview',
  };
}
