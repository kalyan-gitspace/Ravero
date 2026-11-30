import { type Router, Router as createRouter } from 'express';
import {
  sendPhoneChangeOtpSchema,
  updateCustomerProfileSchema,
  verifyPhoneChangeSchema,
} from '../../auth/schemas.js';
import { customerAuthService } from '../../auth/runtime.js';
import type { CustomerAuthService } from '../../auth/service.js';
import { env } from '../../config/env.js';
import { requireCustomer } from '../../middleware/requireCustomer.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { bookingRouter } from './bookings.js';

function isLoopbackAddress(address: string | undefined): boolean {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

export function createCustomerRouter(authService: CustomerAuthService): Router {
  const router = createRouter();

  router.use('/bookings', bookingRouter);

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
