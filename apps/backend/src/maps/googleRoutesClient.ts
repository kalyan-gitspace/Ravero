import { AppError } from '../errors/AppError.js';
import type { Coordinates, MatrixResult, RouteOptions, RouteResult } from './types.js';

interface GoogleRoutesClientOptions {
  apiKey?: string;
  timeoutMs: number;
  fetcher?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function decodePolyline(encoded: string): [number, number][] {
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  const coordinates: [number, number][] = [];
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    latitude += (result & 1) ? ~(result >> 1) : (result >> 1);

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    longitude += (result & 1) ? ~(result >> 1) : (result >> 1);
    coordinates.push([longitude / 1e5, latitude / 1e5]);
  }
  return coordinates;
}

function durationSeconds(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^([0-9]+)(?:\.([0-9]+))?s$/.exec(value);
  if (!match) return null;
  return Number(match[1]) + (match[2] ? Number(`0.${match[2]}`) : 0);
}

export class GoogleRoutesClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: GoogleRoutesClientOptions) {
    this.fetcher = options.fetcher ?? fetch;
  }

  async matrix(
    sources: Coordinates[],
    destinations: Coordinates[],
    profile: string,
  ): Promise<MatrixResult> {
    const durations: (number | null)[][] = [];
    const distances: (number | null)[][] = [];
    for (const source of sources) {
      const durationRow: (number | null)[] = [];
      const distanceRow: (number | null)[] = [];
      for (const destination of destinations) {
        try {
          const [route] = await this.route(source, destination, { profile, alternatives: false });
          durationRow.push(route?.durationSeconds ?? null);
          distanceRow.push(route?.distanceMeters ?? null);
        } catch {
          durationRow.push(null);
          distanceRow.push(null);
        }
      }
      durations.push(durationRow);
      distances.push(distanceRow);
    }
    return { durations, distances, sources, destinations };
  }

  async route(
    origin: Coordinates,
    destination: Coordinates,
    options: RouteOptions,
  ): Promise<RouteResult[]> {
    if (!this.options.apiKey) {
      throw new AppError(503, 'ROUTING_NOT_CONFIGURED', 'Routing is unavailable until Google Routes is configured.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await this.fetcher('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'X-Goog-Api-Key': this.options.apiKey,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.routeLabels',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
          intermediates: (options.stops ?? []).map((stop) => ({
            location: { latLng: { latitude: stop.latitude, longitude: stop.longitude } },
          })),
          destination: { location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
          computeAlternativeRoutes: options.alternatives !== false,
    
          languageCode: 'en-IN',
          units: 'METRIC',
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(
          response.status === 429 ? 429 : 502,
          response.status === 429 ? 'MAPS_PROVIDER_RATE_LIMITED' : 'MAPS_PROVIDER_ERROR',
          response.status === 429
            ? 'Google Routes is rate limiting requests. Please try again shortly.'
            : 'Google Routes could not complete the request.',
        );
      }
      const payload: unknown = await response.json();
      if (!isRecord(payload) || !Array.isArray(payload.routes)) {
        throw new AppError(502, 'MAPS_INVALID_PROVIDER_RESPONSE', 'Google Routes returned invalid data.');
      }
      const routes = payload.routes.flatMap((route) => {
        if (!isRecord(route) || !isRecord(route.polyline)) return [];
        const encoded = route.polyline.encodedPolyline;
        if (typeof encoded !== 'string' || typeof route.distanceMeters !== 'number') return [];
        const seconds = durationSeconds(route.duration);
        if (seconds === null || seconds < 0) return [];
        const distanceMeters = route.distanceMeters;
        if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return [];
        const coordinates = decodePolyline(encoded);
        if (coordinates.length < 2) return [];
        return [{
          distanceMeters,
          distanceKm: distanceMeters / 1000,
          durationSeconds: seconds,
          durationMinutes: seconds / 60,
          geometry: { type: 'LineString' as const, coordinates },
          profile: 'driving-car',
        }];
      });
      if (routes.length === 0) {
        throw new AppError(502, 'MAPS_INVALID_PROVIDER_RESPONSE', 'Google Routes returned no usable routes.');
      }
      return routes;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        controller.signal.aborted ? 504 : 502,
        controller.signal.aborted ? 'MAPS_PROVIDER_TIMEOUT' : 'MAPS_PROVIDER_UNAVAILABLE',
        controller.signal.aborted
          ? 'Google Routes request timed out.'
          : 'Google Routes is currently unavailable.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
