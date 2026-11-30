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
    const payload = await this.request('/v1/places:searchText', {
      textQuery: `${coordinates.latitude},${coordinates.longitude}`,
      pageSize: 1,
      locationBias: {
        circle: {
          center: coordinates,
          radius: 100,
        },
      },
    });
    const place = Array.isArray(payload.places) ? payload.places[0] : null;
    if (!isRecord(place)) {
      return {
        placeId: `coords-${coordinates.latitude.toFixed(6)}-${coordinates.longitude.toFixed(6)}`,
        displayName: `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`,
        formattedAddress: `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`,
        coordinates,
        components: {},
      };
    }
    const location = coordinate(place);
    const formattedAddress =
      typeof place.formattedAddress === 'string' ? place.formattedAddress : '';
    return {
      placeId: typeof place.id === 'string' ? place.id : `coords-${coordinates.latitude.toFixed(6)}-${coordinates.longitude.toFixed(6)}`,
      displayName: typeof place.displayName === 'object' && isRecord(place.displayName) && typeof place.displayName.text === 'string'
        ? place.displayName.text
        : formattedAddress,
      formattedAddress: formattedAddress || `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`,
      coordinates: location ?? coordinates,
      components: {},
    };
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
