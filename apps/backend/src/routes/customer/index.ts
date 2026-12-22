import { type Router, Router as createRouter } from 'express';
import {
  sendPhoneChangeOtpSchema,
  updateCustomerProfileSchema,
  verifyPhoneChangeSchema,
} from '../../auth/schemas.js';
import { customerAuthService } from '../../auth/runtime.js';
import type { CustomerAuthService } from '../../auth/service.js';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { requireCustomer } from '../../middleware/requireCustomer.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { bookingRouter } from './bookings.js';
import { randomBytes } from 'node:crypto';
import { prisma } from '../../db/client.js';

function isLoopbackAddress(address: string | undefined): boolean {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

export function createCustomerRouter(authService: CustomerAuthService): Router {
  const router = createRouter();

  router.use('/bookings', bookingRouter);

  router.get('/referral-code', requireCustomer(authService), async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
    }
    const profile = await prisma.customerProfile.upsert({
      where: { userId: auth.userId },
      create: {
        userId: auth.userId,
        phone: (await prisma.user.findUnique({ where: { id: auth.userId }, select: { phone: true } }))?.phone ?? '',
      },
      update: {},
      select: { referralCode: true },
    });
    if (profile.referralCode) {
      response.json({ success: true, data: { referralCode: profile.referralCode } });
      return;
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const suffix = randomBytes(5).toString('base64url').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8);
      const referralCode = `RVR-${suffix.padEnd(8, 'X')}`;
      try {
        const updated = await prisma.customerProfile.update({
          where: { userId: auth.userId },
          data: { referralCode },
          select: { referralCode: true },
        });
        response.json({ success: true, data: { referralCode: updated.referralCode } });
        return;
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
      }
    }
    throw new AppError(500, 'REFERRAL_CODE_GENERATION_FAILED', 'A referral code could not be generated.');
  });

  router.get('/profile', requireCustomer(authService), async (request, response) => {
    const auth = request.customerAuth;
    if (!auth) {
      response.status(401).json({
        success: false,
        error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' },
      });
      return;
    }

    const customer = await authService.getProfile(auth.userId);
    response.json({ success: true, data: { customer } });
  });

  router.patch(
    '/profile',
    requireCustomer(authService),
    validateBody(updateCustomerProfileSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) {
        response.status(401).json({
          success: false,
          error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' },
        });
        return;
      }

      const customer = await authService.updateProfile(
        auth.userId,
        request.body as {
          fullName?: string;
          email?: string | null;
          profileImageUrl?: string | null;
          preferredLanguage?: 'en' | 'hi' | 'te';
          preciseLocationEnabled?: boolean;
          gender?: string | null;
        },
      );
      response.json({ success: true, data: { customer } });
    },
  );

  router.post(
    '/profile/send-phone-otp',
    requireCustomer(authService),
    validateBody(sendPhoneChangeOtpSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) {
        response.status(401).json({
          success: false,
          error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' },
        });
        return;
      }

      const { newPhone } = request.body as { newPhone: string };
      const result = await authService.sendPhoneChangeOtp(auth.userId, newPhone);
      const localDevelopmentRequest =
        env.NODE_ENV === 'development' && isLoopbackAddress(request.socket.remoteAddress);

      response.json({
        success: true,
        data: {
          message: 'If this number can receive a code, one has been sent.',
          expiresIn: result.expiresIn,
          ...(localDevelopmentRequest && result.developmentCode
            ? { developmentOtp: result.developmentCode }
            : {}),
        },
      });
    },
  );

  router.post(
    '/profile/verify-phone-change',
    requireCustomer(authService),
    validateBody(verifyPhoneChangeSchema),
    async (request, response) => {
      const auth = request.customerAuth;
      if (!auth) {
        response.status(401).json({
          success: false,
          error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' },
        });
        return;
      }

      const { newPhone, otp } = request.body as { newPhone: string; otp: string };
      const customer = await authService.verifyPhoneChange(auth.userId, newPhone, otp);
      response.json({ success: true, data: { customer } });
    },
  );

  return router;
}

export const customerRouter = createCustomerRouter(customerAuthService);
