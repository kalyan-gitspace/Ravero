import type { SelectedLocation } from '../api/types';
import type { LocationTarget } from './types';

function hasValidMapCoordinates(
  location: Pick<SelectedLocation, 'latitude' | 'longitude'> | null,
): location is Pick<SelectedLocation, 'latitude' | 'longitude'> {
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

function parseCoordinate(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) ? coordinate : null;
}

export function getInitialMapCoordinates(
  target: LocationTarget,
  pickup: SelectedLocation | null,
  drop: SelectedLocation | null,
  latitudeParam?: string | string[],
  longitudeParam?: string | string[],
): Pick<SelectedLocation, 'latitude' | 'longitude'> | null {
  const latitude = parseCoordinate(latitudeParam);
  const longitude = parseCoordinate(longitudeParam);
  if (
    latitude !== null &&
    longitude !== null &&
    hasValidMapCoordinates({ latitude, longitude })
  ) {
    return { latitude, longitude };
  }

  const selectedLocation = target === 'pickup' ? pickup : drop;
  return selectedLocation && hasValidMapCoordinates(selectedLocation)
    ? {
        latitude: selectedLocation.latitude,
        longitude: selectedLocation.longitude,
      }
    : null;
}
