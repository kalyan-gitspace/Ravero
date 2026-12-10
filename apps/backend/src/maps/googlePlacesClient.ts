import { AppError } from '../errors/AppError.js';
import type {
  Coordinates,
  LocationSearchResult,
  ReverseGeocodeResult,
  SearchOptions,
} from './types.js';

interface GooglePlacesClientOptions {
  apiKey?: string;
  timeoutMs: number;
  fetcher?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function coordinate(value: unknown): Coordinates | null {
  if (!isRecord(value) || !isRecord(value.location)) return null;
  const latitude = value.location.latitude;
  const longitude = value.location.longitude;
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) return null;
  return { latitude, longitude };
}

export class GooglePlacesClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: GooglePlacesClientOptions) {
    this.fetcher = options.fetcher ?? fetch;
  }

  async search(query: string, searchOptions: SearchOptions = {}): Promise<LocationSearchResult[]> {
    const payload = await this.request('/v1/places:autocomplete', {
      input: query.trim(),
      includedRegionCodes: ['in'],
      locationBias: searchOptions.biasCoordinates
        ? {
            circle: {
              center: {
                latitude: searchOptions.biasCoordinates.latitude,
                longitude: searchOptions.biasCoordinates.longitude,
              },
              radius: 50000,
            },
          }
        : {
            circle: {
              center: { latitude: 17.385, longitude: 78.4867 },
              radius: 100000,
            },
          },
    });

    const suggestions = Array.isArray(payload.suggestions) ? payload.suggestions : [];
    const results = await Promise.all(
      suggestions.slice(0, searchOptions.limit ?? 15).map(async (suggestion) => {
        if (!isRecord(suggestion) || !isRecord(suggestion.placePrediction)) return null;
        const place = suggestion.placePrediction;
        if (typeof place.placeId !== 'string') return null;
        return this.getPlace(place.placeId);
      }),
    );
    return results.filter((result): result is LocationSearchResult => result !== null);
  }

  async reverse(coordinates: Coordinates): Promise<ReverseGeocodeResult> {
    if (!this.options.apiKey) {
      throw new AppError(503, 'PLACES_NOT_CONFIGURED', 'Reverse geocoding is unavailable until Google Places is configured.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const latlng = `${coordinates.latitude},${coordinates.longitude}`;
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(latlng)}&key=${encodeURIComponent(this.options.apiKey)}`;
      const response = await this.fetcher(url, {
        method: 'GET',
        signal: controller.signal,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new AppError(502, 'MAPS_PROVIDER_ERROR', 'Google Geocoding could not complete the request.');
      }
      if (!isRecord(payload)) {
        throw new AppError(502, 'MAPS_INVALID_PROVIDER_RESPONSE', 'Google Geocoding returned invalid data.');
      }
      if (payload.status !== 'OK') {
        if (payload.status === 'ZERO_RESULTS') {
          throw new AppError(404, 'REVERSE_GEOCODE_NOT_FOUND', 'No address was found for these coordinates.');
        }
        throw new AppError(502, 'MAPS_PROVIDER_ERROR', 'Google Geocoding could not resolve these coordinates.');
      }
      const results = payload.results;
      if (!Array.isArray(results) || !isRecord(results[0])) {
        throw new AppError(404, 'REVERSE_GEOCODE_NOT_FOUND', 'No address was found for these coordinates.');
      }
      const place = results[0];
      const formattedAddress =
        typeof place.formatted_address === 'string' ? place.formatted_address.trim() : '';
      if (!formattedAddress) {
        throw new AppError(502, 'MAPS_INVALID_PROVIDER_RESPONSE', 'Google Geocoding returned no formatted address.');
      }
      const placeId =
        typeof place.place_id === 'string' && place.place_id.trim()
          ? place.place_id.trim()
          : `coords-${coordinates.latitude.toFixed(6)}-${coordinates.longitude.toFixed(6)}`;
      const components: Record<string, unknown> = {};
      if (Array.isArray(place.address_components)) {
        for (const component of place.address_components) {
          if (!isRecord(component) || !Array.isArray(component.types)) continue;
          for (const type of component.types) {
            if (typeof type === 'string' && typeof component.long_name === 'string') {
              components[type] = component.long_name;
            }
          }
        }
      }
      return {
        placeId,
        displayName: formattedAddress,
        formattedAddress,
        coordinates,
        components,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        controller.signal.aborted ? 504 : 502,
        controller.signal.aborted ? 'MAPS_PROVIDER_TIMEOUT' : 'MAPS_PROVIDER_UNAVAILABLE',
        controller.signal.aborted
          ? 'Google Geocoding request timed out.'
          : 'Google Geocoding is currently unavailable.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private async getPlace(placeId: string): Promise<LocationSearchResult | null> {
    const payload = await this.request(`/v1/places/${encodeURIComponent(placeId)}`, undefined, 'GET');
    if (!isRecord(payload) || typeof payload.id !== 'string') return null;
    const location = coordinate(payload);
    if (!location) return null;
    const displayName = typeof payload.formattedAddress === 'string'
      ? payload.formattedAddress
      : typeof payload.displayName === 'object' && isRecord(payload.displayName) && typeof payload.displayName.text === 'string'
        ? payload.displayName.text
        : 'Unknown place';
    const name = typeof payload.displayName === 'object' && isRecord(payload.displayName) && typeof payload.displayName.text === 'string'
      ? payload.displayName.text
      : displayName;
    return {
      id: payload.id,
      name,
      displayName,
      coordinates: location,
    };
  }

  private async request(path: string, body?: unknown, method = 'POST'): Promise<Record<string, unknown>> {
    if (!this.options.apiKey) {
      throw new AppError(503, 'PLACES_NOT_CONFIGURED', 'Place search is unavailable until Google Places is configured.');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const url = `https://places.googleapis.com${path}`;
      const response = await this.fetcher(url, {
        method,
        headers: {
          'X-Goog-Api-Key': this.options.apiKey,
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          'X-Goog-FieldMask': method === 'GET'
            ? 'id,displayName,formattedAddress,location'
            : '*',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(
          response.status === 429 ? 429 : 502,
          response.status === 429 ? 'MAPS_PROVIDER_RATE_LIMITED' : 'MAPS_PROVIDER_ERROR',
          response.status === 429
            ? 'Google Places is rate limiting requests. Please try again shortly.'
            : 'Google Places could not complete the request.',
        );
      }
      const payload: unknown = await response.json();
      return isRecord(payload) ? payload : {};
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        controller.signal.aborted ? 504 : 502,
        controller.signal.aborted ? 'MAPS_PROVIDER_TIMEOUT' : 'MAPS_PROVIDER_UNAVAILABLE',
        controller.signal.aborted
          ? 'Google Places request timed out.'
          : 'Google Places is currently unavailable.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
