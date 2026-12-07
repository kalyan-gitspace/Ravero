import { type Router, Router as createRouter } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { requireCustomer } from '../../middleware/requireCustomer.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { customerAuthService } from '../../auth/runtime.js';
import { CustomerBookingService } from '../../booking/service.js';
import { PrismaBookingRepository } from '../../booking/prismaRepository.js';
import { prisma } from '../../db/client.js';
import type { CreateBookingInput } from '../../booking/types.js';

const stopLocationSchema = z.object({
  label: z.string().trim().min(1).max(120),
  address: z.string().trim().min(3).max(255),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  placeId: z.string().trim().min(1).max(256).optional(),
});

const locationSchema = stopLocationSchema.extend({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

const createBookingSchema = z.object({
  serviceTypeCode: z.string().trim().min(1).max(32),
  pickup: locationSchema,
  dropoff: locationSchema,
  stops: z.array(stopLocationSchema).max(3).default([]),
  fareRouteToken: z.string().min(1).max(2048),
  rental: z.boolean().optional(),
  rentalTripType: z.enum(['ONE_WAY', 'ROUND_TRIP']).optional(),
  scheduledAt: z.iso.datetime().optional(),
  titaniumPoints: z.number().int().positive().optional(),
  paymentMode: z.literal('CASH').optional(),
});

const bookingService = new CustomerBookingService(new PrismaBookingRepository(), {
  routeQuoteSecret: env.ACCESS_TOKEN_SECRET,
});

function parseBookingInput(value: z.infer<typeof createBookingSchema>): CreateBookingInput {
  const { scheduledAt: scheduledAtInput, ...request } = value;
  const scheduledAt = scheduledAtInput ? new Date(scheduledAtInput) : undefined;
  if (scheduledAt && scheduledAt.getTime() <= Date.now()) {
    throw new AppError(400, 'SCHEDULED_TIME_INVALID', 'Scheduled time must be in the future.');
  }
  return {
    ...request,
    ...(scheduledAt ? { scheduledAt } : {}),
  };
}

export function createBookingRouter(): Router {
  const router = createRouter();
  router.use((_request, _response, next) => {
    if (env.NODE_ENV !== 'development') {
      next(new AppError(503, 'BOOKING_DEVELOPMENT_ONLY', 'Booking requests are not enabled outside local development.'));
      return;
    }
    next();
  });
  router.use(requireCustomer(customerAuthService));

  router.post(
    '/estimate',
    createRateLimit({
      windowMs: 60 * 1000,
      maxRequests: 30,
      code: 'BOOKING_ESTIMATE_RATE_LIMITED',
      message: 'Too many fare estimate requests. Please wait before trying again.',
    }),
    validateBody(createBookingSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
      const estimate = await bookingService.estimate(
        auth.userId,
        parseBookingInput(request.body as z.infer<typeof createBookingSchema>),
      );
      response.json({ success: true, data: { estimate } });
    },
  );

  router.post(
    '/',
    createRateLimit({
      windowMs: 60 * 1000,
      maxRequests: 10,
      code: 'BOOKING_RATE_LIMITED',
      message: 'Too many booking requests. Please wait before trying again.',
    }),
    validateBody(createBookingSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');

      const providedKey = request.header('idempotency-key');
      if (!providedKey || !/^[A-Za-z0-9._:-]{8,64}$/.test(providedKey)) {
        throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'The idempotency key format is invalid.');
      }

      const booking = await bookingService.create(
        auth.userId,
        parseBookingInput(request.body as z.infer<typeof createBookingSchema>),
        providedKey,
      );
      response.status(201).json({ success: true, data: { booking } });
    },
  );

  router.patch(
    '/:bookingId/reschedule',
    createRateLimit({
      windowMs: 60 * 1000,
      maxRequests: 10,
      code: 'BOOKING_RESCHEDULE_RATE_LIMITED',
      message: 'Too many reschedule requests. Please wait before trying again.',
    }),
    validateBody(createBookingSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
      const bookingId = request.params.bookingId;
      if (typeof bookingId !== 'string') {
        throw new AppError(400, 'INVALID_REQUEST_ID', 'bookingId must be a valid identifier.');
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
        throw new AppError(400, 'INVALID_REQUEST_ID', 'bookingId must be a valid identifier.');
      }
      const booking = await bookingService.reschedule(
        auth.userId,
        bookingId,
        parseBookingInput(request.body as z.infer<typeof createBookingSchema>),
      );
      response.json({ success: true, data: { booking } });
    },
  );

  router.get('/', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const bookings = await bookingService.list(auth.userId);
    response.json({ success: true, data: { bookings } });
  });

  router.get('/titanium-balance', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const balance = await bookingService.getTitaniumBalance(auth.userId);
    response.json({ success: true, data: { balance } });
  });

  router.post('/:bookingId/waiting-requests', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const bookingId = request.params.bookingId;
    if (
      typeof bookingId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)
    ) {
      throw new AppError(400, 'INVALID_REQUEST_ID', 'bookingId must be a valid identifier.');
    }

    const waitingSession = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid FOR UPDATE`;
      const booking = await transaction.booking.findFirst({
        where: {
          id: bookingId,
          customerId: auth.userId,
          isRental: true,
          status: 'TRIP_STARTED',
          driverId: { not: null },
        },
        select: { id: true, driverId: true },
      });
      if (!booking?.driverId) {
        throw new AppError(409, 'RENTAL_WAITING_UNAVAILABLE', 'A waiting request is available only during an active rental.');
      }

      const activeSession = await transaction.rentalWaitingSession.findFirst({
        where: { bookingId, status: { in: ['REQUESTED', 'ACCEPTED'] } },
        select: { id: true },
      });
      if (activeSession) {
        throw new AppError(409, 'RENTAL_WAITING_ALREADY_ACTIVE', 'A waiting request is already in progress.');
      }

      const created = await transaction.rentalWaitingSession.create({
        data: { bookingId, driverId: booking.driverId },
      });
      await transaction.notification.create({
        data: {
          userId: booking.driverId,
          title: 'Customer requested waiting',
          body: 'The rental customer is requesting a waiting session. Accept or decline in the driver app.',
          type: 'RENTAL_WAITING',
          metadata: { bookingId, waitingSessionId: created.id },
        },
      });
      return created;
    });

    response.status(201).json({
      success: true,
      data: {
        waitingSession: {
          id: waitingSession.id,
          status: waitingSession.status,
          requestedAt: waitingSession.requestedAt,
          acceptedAt: waitingSession.acceptedAt,
          endedAt: waitingSession.endedAt,
          durationSeconds: waitingSession.durationSeconds,
          chargeAmount: Number(waitingSession.chargeAmount),
        },
      },
    });
  });

  router.get('/:bookingId', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const booking = await bookingService.get(auth.userId, request.params.bookingId);
    response.json({ success: true, data: { booking } });
  });

  router.get('/:bookingId/driver-location', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const bookingId = request.params.bookingId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      throw new AppError(400, 'INVALID_REQUEST_ID', 'bookingId must be a valid identifier.');
    }
    const booking = await prisma.booking.findFirst({
      where: {
        id: bookingId,
        customerId: auth.userId,
        status: { in: ['ACCEPTED', 'DRIVER_ARRIVING', 'DRIVER_ARRIVED', 'TRIP_STARTED'] },
      },
      select: { driverId: true, status: true },
    });
    if (!booking || !booking.driverId) {
      throw new AppError(404, 'ACTIVE_RIDE_LOCATION_NOT_FOUND', 'Live location is not available for this ride.');
    }
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: booking.driverId },
      select: {
        currentLatitude: true,
        currentLongitude: true,
        locationUpdatedAt: true,
        locationAccuracy: true,
        locationHeading: true,
        locationSpeed: true,
      },
    });
    if (
      !profile ||
      profile.currentLatitude === null ||
      profile.currentLongitude === null ||
      !profile.locationUpdatedAt
    ) {
      response.json({ success: true, data: { location: null, rideStatus: booking.status } });
      return;
    }
    const updatedAt = profile.locationUpdatedAt;
    const stale = Date.now() - updatedAt.getTime() > 30_000;
    response.json({
      success: true,
      data: {
        rideStatus: booking.status,
        stale,
        location: {
          latitude: Number(profile.currentLatitude),
          longitude: Number(profile.currentLongitude),
          accuracy: profile.locationAccuracy === null ? null : Number(profile.locationAccuracy),
          heading: profile.locationHeading === null ? null : Number(profile.locationHeading),
          speed: profile.locationSpeed === null ? null : Number(profile.locationSpeed),
          timestamp: updatedAt.toISOString(),
        },
      },
    });
  });

  router.post('/:bookingId/cancel', async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    const booking = await bookingService.cancel(auth.userId, request.params.bookingId);
    response.json({ success: true, data: { booking } });
  });

  return router;
}

export const bookingRouter = createBookingRouter();
