import { type Request, type Router, Router as createRouter } from 'express';
import { z } from 'zod';
import { driverAuthService } from '../../auth/runtime.js';
import type { DriverAuthService } from '../../auth/driverService.js';
import { AppError } from '../../errors/AppError.js';
import { DriverService } from '../../driver/service.js';
import { PrismaDriverRepository } from '../../driver/prismaRepository.js';
import { requireDriver } from '../../middleware/requireDriver.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { createDriverVerificationRouter } from './verification.js';
import { env } from '../../config/env.js';
import { GooglePlacesClient } from '../../maps/googlePlacesClient.js';

const regionBoundaryCache = new Map<string, unknown>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const coordinatesSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).max(100000).optional(),
  heading: z.number().finite().min(0).max(360).optional(),
  speed: z.number().finite().min(0).max(500).optional(),
  timestamp: z.string().datetime().optional(),
  activeRideId: z.string().uuid().optional(),
});

const profileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(200).optional(),
    driverLicenseNumber: z.string().trim().min(3).max(64).optional(),
    vehicle: z
      .object({
        make: z.string().trim().min(1).max(80),
        model: z.string().trim().min(1).max(80),
        year: z.number().int().min(1980).max(new Date().getFullYear() + 1),
        color: z.string().trim().min(1).max(64),
        plateNumber: z.string().trim().min(3).max(32),
        registrationNumber: z.string().trim().min(3).max(64),
        serviceTypeCode: z.enum([
          'BIKE',
          'SCOOTY',
          'AUTO',
          'CAB_ECO_NON_AC',
          'CAB_ECO_AC',
          'CAB_PREMIUM_NON_AC',
          'CAB_PREMIUM_AC',
          'CAB_XL_NON_AC',
          'CAB_XL_AC',
        ]).optional(),
      })
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one profile field is required.');

const availabilitySchema = z.object({
  isAvailable: z.boolean(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
});

const filterPreferencesSchema = z.object({
  getRides: z.boolean(),
  getParcels: z.boolean(),
  preferredRegions: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    placeId: z.string().trim().min(1).max(300).optional(),
    boundary: z.object({
      type: z.enum(['Polygon', 'MultiPolygon']),
      coordinates: z.array(z.unknown()).min(1),
    }),
  }).strict()).max(25),
  returnLocation: z.object({
    name: z.string().trim().min(1).max(200),
    address: z.string().trim().min(1).max(500),
    placeId: z.string().trim().min(1).max(300).optional(),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }).strict().nullable(),
  returnLocationRadiusKm: z.number().finite().min(0.1).max(100).default(5),
  regionCards: z.array(z.object({
    id: z.string().min(1).max(64),
    regions: z.array(z.object({
      name: z.string().trim().min(1).max(200),
      placeId: z.string().trim().min(1).max(300).optional(),
      boundary: z.object({
        type: z.enum(['Polygon', 'MultiPolygon']),
        coordinates: z.array(z.unknown()).min(1),
      }),
    }).strict()).min(1).max(25),
  }).strict()).max(25),
  returnLocationCards: z.array(z.object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(200),
    address: z.string().trim().min(1).max(500),
    placeId: z.string().trim().min(1).max(300).optional(),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }).strict()).max(25),
  activeFilterType: z.enum(['REGION', 'RETURN_LOCATION']).nullable(),
  activeFilterCardId: z.string().min(1).max(64).nullable(),
}).strict();

const rideStatusSchema = z.object({
  status: z.enum(['DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'TRIP_STARTED', 'TRIP_COMPLETED', 'CANCELLED']),
});

const acActivationSchema = z.object({
  distanceTravelledMeters: z.number().int().min(0).max(10_000_000),
});

const rentalFareSchema = z.object({
  actualDistanceMeters: z.number().int().positive().max(10_000_000),
  tollsAmount: z.number().finite().min(0).max(1_000_000),
  parkingAmount: z.number().finite().min(0).max(1_000_000),
});

const rentalWaitingActionSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE', 'RESUME']),
});

function requireDriverId(request: Request): string {
  const auth = request.driverAuth;
  if (!auth) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Driver authentication is required.');
  }
  return auth.userId;
}

function requireRouteId(value: string | string[] | undefined, field: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError(400, 'INVALID_REQUEST_ID', `${field} must be a valid identifier.`);
  }
  return value;
}

export function createDriverRouter(
  authService: DriverAuthService = driverAuthService,
  driverService: DriverService = new DriverService(new PrismaDriverRepository()),
): Router {
  const router = createRouter();
  const places = new GooglePlacesClient({
    apiKey: env.GOOGLE_PLACES_API_KEY,
    timeoutMs: env.MAPS_REQUEST_TIMEOUT_MS,
  });
  router.use(requireDriver(authService));
  router.use('/verification', createDriverVerificationRouter());

  router.get('/profile', async (request, response) => {
    const profile = await driverService.getProfile(requireDriverId(request));
    response.json({ success: true, data: { profile } });
  });

  router.get('/preferences', async (request, response) => {
    const profile = await driverService.getProfile(requireDriverId(request));
    response.json({
      success: true,
      data: {
        getRides: profile.getRides,
        getParcels: profile.getParcels,
        preferredRegions: profile.preferredRegions,
        returnLocation: profile.returnLocation,
        returnLocationRadiusKm: profile.returnLocationRadiusKm,
        regionCards: profile.regionCards,
        returnLocationCards: profile.returnLocationCards,
        activeFilterType: profile.activeFilterType,
        activeFilterCardId: profile.activeFilterCardId,
      },
    });
  });

  router.put('/preferences', validateBody(filterPreferencesSchema), async (request, response) => {
    const body = request.body as z.infer<typeof filterPreferencesSchema>;
    const regionCard = body.activeFilterType === 'REGION'
      ? body.regionCards.find((item) => item.id === body.activeFilterCardId)
      : undefined;
    const returnCard = body.activeFilterType === 'RETURN_LOCATION'
      ? body.returnLocationCards.find((item) => item.id === body.activeFilterCardId)
      : undefined;
    const preferredRegions = regionCard?.regions ?? [];
    const returnLocation = returnCard
      ? {
          name: returnCard.name,
          address: returnCard.address,
          placeId: returnCard.placeId,
          latitude: returnCard.latitude,
          longitude: returnCard.longitude,
        }
      : null;
    const profile = await driverService.updatePreferences(requireDriverId(request), {
      ...body,
      preferredRegions,
      returnLocation,
    });
    response.json({ success: true, data: { profile } });
  });

  router.get('/place-search', async (request, response) => {
    const query = z.object({
      q: z.string().trim().min(2).max(256),
      lat: z.coerce.number().finite().min(-90).max(90).optional(),
      lon: z.coerce.number().finite().min(-180).max(180).optional(),
    }).parse(request.query);
    const bias = query.lat !== undefined && query.lon !== undefined
      ? { latitude: query.lat, longitude: query.lon }
      : { latitude: 17.385, longitude: 78.4867 };
    const results = await places.search(query.q, { limit: 15, biasCoordinates: bias });
    response.json({ success: true, data: { results } });
  });

  router.post('/region-boundary', validateBody(z.object({
    name: z.string().trim().min(2).max(200),
    placeId: z.string().trim().min(1).max(300),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }).strict()), async (request, response) => {
    const body = request.body as {
      name: string;
      placeId: string;
      latitude: number;
      longitude: number;
    };
    const cacheKey = `${body.placeId}:${body.latitude.toFixed(5)}:${body.longitude.toFixed(5)}`;
    const cached = regionBoundaryCache.get(cacheKey);
    if (cached) {
      response.json({ success: true, data: cached });
      return;
    }
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', `${body.name}, India`);
    url.searchParams.set('format', 'geojson');
    url.searchParams.set('polygon_geojson', '1');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('limit', '10');
    url.searchParams.set('viewbox', `${body.longitude - 0.15},${body.latitude + 0.15},${body.longitude + 0.15},${body.latitude - 0.15}`);
    const result = await fetch(url, {
      headers: { 'User-Agent': 'RaveroDriverApp/1.0', Accept: 'application/json' },
    });
    if (!result.ok) throw new AppError(502, 'BOUNDARY_PROVIDER_ERROR', 'Administrative boundary service is unavailable.');
    const payload = await result.json() as {
      features?: { geometry?: { type?: string; coordinates?: unknown } }[];
    };
    const feature = payload.features?.find((item) =>
      item.geometry?.type === 'Polygon' || item.geometry?.type === 'MultiPolygon',
    );
    if (!feature?.geometry) {
      try {
        const overpassQuery = `[out:json][timeout:20];(relation["boundary"="administrative"]["name"~"${body.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}",i](around:3000,${body.latitude},${body.longitude});way["place"~"suburb|town|city"]["name"~"${body.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}",i](around:3000,${body.latitude},${body.longitude}););out geom;`;
        const overpassController = new AbortController();
        const timeout = setTimeout(() => overpassController.abort(), 20_000);
        let overpassPayload: unknown = null;
        for (const mirror of ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter']) {
          try {
            const overpass = await fetch(mirror, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'RaveroDriverApp/1.0' },
              body: `data=${encodeURIComponent(overpassQuery)}`,
              signal: overpassController.signal,
            });
            if (overpass.ok) {
              overpassPayload = await overpass.json();
              break;
            }
          } catch {
            if (overpassController.signal.aborted) break;
          }
        }
        clearTimeout(timeout);
        if (isRecord(overpassPayload) && Array.isArray(overpassPayload.elements)) {
          const element = overpassPayload.elements.find((item: unknown) => {
            if (!isRecord(item)) return false;
            if (Array.isArray(item.geometry)) return true;
            if (Array.isArray(item.members)) {
              return item.members.some((member: unknown) =>
                isRecord(member) && Array.isArray(member.geometry),
              );
            }
            return false;
          });
          if (isRecord(element)) {
            let coordinates: number[][][] | null = null;
            if (Array.isArray(element.geometry)) {
              coordinates = [[
                ...element.geometry
                  .filter((point: unknown) => isRecord(point) && typeof point.lon === 'number' && typeof point.lat === 'number')
                  .map((point: Record<string, unknown>) => [point.lon as number, point.lat as number]),
              ]];
            } else if (Array.isArray(element.members)) {
              const ring = element.members
                .flatMap((member: unknown) => isRecord(member) && Array.isArray(member.geometry) ? member.geometry : [])
                .filter((point: unknown) => isRecord(point) && typeof point.lon === 'number' && typeof point.lat === 'number')
                .map((point: Record<string, unknown>) => [point.lon as number, point.lat as number]);
              if (ring.length >= 3) coordinates = [ring];
            }
            if (coordinates) {
              const firstRing = coordinates[0];
              if (firstRing.length >= 3 && (
                firstRing[0][0] !== firstRing[firstRing.length - 1][0] ||
                firstRing[0][1] !== firstRing[firstRing.length - 1][1]
              )) firstRing.push(firstRing[0]);
              const resolved = {
                success: true,
                data: {
                  boundaryAvailable: true,
                  region: {
                    name: body.name,
                    placeId: body.placeId,
                    boundary: { type: 'Polygon', coordinates },
                  },
                },
              };
              regionBoundaryCache.set(cacheKey, resolved.data);
              response.json(resolved);
              return;
            }
          }
        }
      } catch {
        // Preserve the structured unavailable response below.
      }
      const unavailable = {
        success: true,
        data: {
          boundaryAvailable: false,
          region: null,
          message: 'A reliable administrative boundary was not found for this location.',
        },
      };
      regionBoundaryCache.set(cacheKey, unavailable.data);
      response.json(unavailable);
      return;
    }
    if (feature.geometry.type === 'MultiPolygon') {
      // MultiPolygon geometry is a genuine administrative boundary and is supported.
    }
    const resolved = {
      success: true,
      data: {
        boundaryAvailable: true,
        region: {
          name: body.name,
          placeId: body.placeId,
          boundary: feature.geometry,
        },
      },
    };
    regionBoundaryCache.set(cacheKey, resolved.data);
    response.json(resolved);
  });

  router.patch('/profile', validateBody(profileSchema), async (request, response) => {
    const profile = await driverService.updateProfile(
      requireDriverId(request),
      request.body as z.infer<typeof profileSchema>,
    );
    response.json({ success: true, data: { profile } });
  });

  router.put('/availability', validateBody(availabilitySchema), async (request, response) => {
    const body = request.body as z.infer<typeof availabilitySchema>;
    const coordinates =
      body.latitude !== undefined && body.longitude !== undefined
        ? { latitude: body.latitude, longitude: body.longitude }
        : null;
    const profile = await driverService.setAvailability(
      requireDriverId(request),
      body.isAvailable,
      coordinates,
    );
    response.json({ success: true, data: { profile } });
  });

  router.post(
    '/location',
    createRateLimit({
      windowMs: 60 * 1000,
      maxRequests: 24,
      code: 'DRIVER_LOCATION_RATE_LIMITED',
      message: 'Location is updating too frequently. Please wait before trying again.',
    }),
    validateBody(coordinatesSchema),
    async (request, response) => {
      const coordinates = request.body as z.infer<typeof coordinatesSchema>;
      await driverService.updateLocation(requireDriverId(request), coordinates);
      response.json({ success: true, data: { updated: true } });
    },
  );

  router.get(
    '/requests',
    createRateLimit({
      windowMs: 60 * 1000,
      maxRequests: 20,
      code: 'DRIVER_REQUEST_RATE_LIMITED',
      message: 'Ride requests are being refreshed too frequently. Please wait.',
    }),
    async (request, response) => {
      const requests = await driverService.listRequests(requireDriverId(request));
      response.json({ success: true, data: { requests } });
    },
  );

  router.post('/requests/:bookingId/accept', async (request, response) => {
    const ride = await driverService.acceptRequest(
      requireDriverId(request),
      requireRouteId(request.params.bookingId, 'bookingId'),
    );
    response.json({ success: true, data: { ride } });
  });

  router.post('/requests/:bookingId/reject', async (request, response) => {
    await driverService.rejectRequest(
      requireDriverId(request),
      requireRouteId(request.params.bookingId, 'bookingId'),
    );
    response.json({ success: true, data: { rejected: true } });
  });

  router.patch('/rides/:bookingId/status', validateBody(rideStatusSchema), async (request, response) => {
    const { status } = request.body as z.infer<typeof rideStatusSchema>;
    const ride = await driverService.updateRideStatus(
      requireDriverId(request),
      requireRouteId(request.params.bookingId, 'bookingId'),
      status,
    );
    response.json({ success: true, data: { ride } });
  });

  router.post('/rides/:bookingId/ac-activation', validateBody(acActivationSchema), async (request, response) => {
    const { distanceTravelledMeters } = request.body as z.infer<typeof acActivationSchema>;
    const activation = await driverService.activateAirConditioning(
      requireDriverId(request),
      requireRouteId(request.params.bookingId, 'bookingId'),
      distanceTravelledMeters,
    );
    response.json({ success: true, data: { activation } });
  });

  router.patch(
    '/rides/:bookingId/waiting-sessions/:waitingSessionId',
    validateBody(rentalWaitingActionSchema),
    async (request, response) => {
      const { action } = request.body as z.infer<typeof rentalWaitingActionSchema>;
      const waitingSession = await driverService.respondToRentalWaiting(
        requireDriverId(request),
        requireRouteId(request.params.bookingId, 'bookingId'),
        requireRouteId(request.params.waitingSessionId, 'waitingSessionId'),
        action,
      );
      response.json({ success: true, data: { waitingSession } });
    },
  );

  router.post(
    '/rides/:bookingId/rental-fare',
    validateBody(rentalFareSchema),
    async (request, response) => {
      const { actualDistanceMeters, tollsAmount, parkingAmount } =
        request.body as z.infer<typeof rentalFareSchema>;
      const ride = await driverService.finalizeRentalFare(
        requireDriverId(request),
        requireRouteId(request.params.bookingId, 'bookingId'),
        actualDistanceMeters,
        tollsAmount,
        parkingAmount,
      );
      response.json({ success: true, data: { ride } });
    },
  );

  router.get('/rides', async (request, response) => {
    const rides = await driverService.listRides(requireDriverId(request));
    response.json({ success: true, data: { rides } });
  });

  router.get('/earnings', async (request, response) => {
    const earnings = await driverService.getEarnings(requireDriverId(request));
    response.json({ success: true, data: { earnings } });
  });

  router.get('/notifications', async (request, response) => {
    const notifications = await driverService.getNotifications(requireDriverId(request));
    response.json({ success: true, data: { notifications } });
  });

  router.patch('/notifications/:notificationId/read', async (request, response) => {
    await driverService.markNotificationRead(
      requireDriverId(request),
      requireRouteId(request.params.notificationId, 'notificationId'),
    );
    response.json({ success: true, data: { read: true } });
  });

  return router;
}

export const driverRouter: Router = createDriverRouter();
