import { Router, type Request } from 'express';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../db/client.js';
import { AppError } from '../../errors/AppError.js';

const selectionSchema = z.object({
  vehicleCode: z.enum(['BIKE', 'SCOOTY', 'AUTO', 'CAR']),
  fuelType: z.enum(['FUEL', 'EV']),
});

const imageSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64: z.string().min(1).max(2_900_000),
});

const vehicleSelection = {
  BIKE: { categorySlug: 'bike', serviceTypeCode: 'BIKE' },
  SCOOTY: { categorySlug: 'scooty', serviceTypeCode: 'SCOOTY' },
  AUTO: { categorySlug: 'auto', serviceTypeCode: 'AUTO' },
  CAR: { categorySlug: 'cab-eco-non-ac', serviceTypeCode: 'CAB_ECO_NON_AC' },
} as const;

const requiredFiles = {
  selfie: ['selfie'],
  aadhaar: ['aadhaar_front', 'aadhaar_back'],
  driving_licence: ['licence_front', 'licence_back'],
  vehicle_rc: ['rc_front', 'rc_back'],
  vehicle_photos: ['vehicle_front', 'vehicle_back'],
} as const;

const fileFields = Object.values(requiredFiles).flat();
type FileField = (typeof fileFields)[number];
type SectionName = keyof typeof requiredFiles;
const fileSectionStatus = {
  selfie: 'selfieStatus',
  aadhaar_front: 'aadhaarStatus',
  aadhaar_back: 'aadhaarStatus',
  licence_front: 'licenceStatus',
  licence_back: 'licenceStatus',
  rc_front: 'vehicleRcStatus',
  rc_back: 'vehicleRcStatus',
  vehicle_front: 'vehiclePhotosStatus',
  vehicle_back: 'vehiclePhotosStatus',
} as const;

function getUserId(request: Request): string {
  const userId = request.driverAuth?.userId;
  if (!userId) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Driver authentication is required.');
  return userId;
}

function ensureImageSignature(bytes: Buffer, contentType: string): void {
  const valid =
    (contentType === 'image/jpeg' && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (contentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (contentType === 'image/webp' &&
      bytes.length >= 12 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP');
  if (!valid) {
    throw new AppError(400, 'IMAGE_INVALID', 'Choose a valid JPEG, PNG, or WebP image.');
  }
}

function getDocumentEncryptionKey(): Buffer {
  const key = env.DOCUMENT_ENCRYPTION_KEY;
  if (!key || !/^[\da-f]{64}$/i.test(key)) {
    throw new AppError(503, 'DOCUMENT_STORAGE_UNAVAILABLE', 'Secure document storage is not configured.');
  }
  return Buffer.from(key, 'hex');
}

function encryptImage(bytes: Buffer): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getDocumentEncryptionKey(), nonce);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

function decryptImage(data: Uint8Array): Buffer {
  try {
    const stored = Buffer.from(data);
    if (stored.length <= 28) throw new Error('Invalid encrypted image.');
    const decipher = createDecipheriv('aes-256-gcm', getDocumentEncryptionKey(), stored.subarray(0, 12));
    decipher.setAuthTag(stored.subarray(12, 28));
    return Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]);
  } catch {
    throw new AppError(500, 'DOCUMENT_READ_FAILED', 'The stored image could not be read securely.');
  }
}

export function createDriverVerificationRouter(): Router {
  const router = Router();

  router.get('/profile-photo', async (request, response) => {
    response.set('Cache-Control', 'private, no-store');
    const userId = getUserId(request);
    const profile = await prisma.driverProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const photo = await prisma.driverProfilePhoto.findUnique({
      where: { driverProfileId: profile.id },
    });
    response.json({
      success: true,
      data: {
        photo: photo
          ? { contentType: photo.contentType, base64: decryptImage(photo.data).toString('base64') }
          : null,
      },
    });
  });

  router.put('/profile-photo', async (request, response) => {
    const userId = getUserId(request);
    const input = imageSchema.parse(request.body);
    const bytes = Buffer.from(input.base64, 'base64');
    if (bytes.length > 2 * 1024 * 1024) {
      throw new AppError(413, 'IMAGE_TOO_LARGE', 'Profile photo must be smaller than 2 MB.');
    }
    ensureImageSignature(bytes, input.contentType);
    const encryptedBytes = Uint8Array.from(encryptImage(bytes));
    const profile = await prisma.driverProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const photo = await prisma.driverProfilePhoto.upsert({
      where: { driverProfileId: profile.id },
      update: { contentType: input.contentType, data: encryptedBytes },
      create: { driverProfileId: profile.id, contentType: input.contentType, data: encryptedBytes },
    });
    response.json({ success: true, data: { updatedAt: photo.updatedAt } });
  });

  router.get('/application', async (request, response) => {
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const application = await prisma.driverVerificationApplication.findFirst({
      where: { driverProfileId: profile.id },
      include: { vehicleCategory: { select: { name: true, slug: true } }, files: { select: { field: true, contentType: true, updatedAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
    response.json({ success: true, data: { application } });
  });

  router.post('/application', async (request, response) => {
    const input = selectionSchema.parse(request.body);
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const selection = vehicleSelection[input.vehicleCode];
    const category = await prisma.vehicleCategory.findUnique({
      where: { slug: selection.categorySlug },
      select: { id: true },
    });
    if (!category) throw new AppError(409, 'VEHICLE_CATEGORY_UNAVAILABLE', 'That vehicle category is unavailable.');

    const application = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${profile.id}, 0))::text`;
      const draft = await transaction.driverVerificationApplication.findFirst({
        where: { driverProfileId: profile.id, status: 'DRAFT' },
        orderBy: { createdAt: 'desc' },
      });
      if (draft) {
        if (draft.vehicleCategoryId !== category.id || draft.fuelType !== input.fuelType) {
          await transaction.driverVerificationFile.deleteMany({
            where: { applicationId: draft.id },
          });
        }
        return transaction.driverVerificationApplication.update({
          where: { id: draft.id },
          data: {
            vehicleCategoryId: category.id,
            serviceTypeCode: selection.serviceTypeCode,
            fuelType: input.fuelType,
            ...(draft.vehicleCategoryId !== category.id || draft.fuelType !== input.fuelType
              ? {
                  selfieStatus: 'NOT_SUBMITTED',
                  aadhaarStatus: 'NOT_SUBMITTED',
                  licenceStatus: 'NOT_SUBMITTED',
                  vehicleRcStatus: 'NOT_SUBMITTED',
                  vehiclePhotosStatus: 'NOT_SUBMITTED',
                }
              : {}),
          },
          include: {
            vehicleCategory: { select: { name: true, slug: true } },
            files: { select: { field: true, contentType: true, updatedAt: true } },
          },
        });
      }
      return transaction.driverVerificationApplication.create({
        data: {
          driverProfileId: profile.id,
          vehicleCategoryId: category.id,
          serviceTypeCode: selection.serviceTypeCode,
          fuelType: input.fuelType,
        },
        include: {
          vehicleCategory: { select: { name: true, slug: true } },
          files: { select: { field: true, contentType: true, updatedAt: true } },
        },
      });
    });
    response.json({ success: true, data: { application } });
  });

  router.put('/application/files/:field', async (request, response) => {
    const field = request.params.field as FileField;
    if (!fileFields.includes(field)) {
      throw new AppError(400, 'VERIFICATION_FILE_TYPE_INVALID', 'That verification image type is not supported.');
    }
    const input = imageSchema.parse(request.body);
    const bytes = Buffer.from(input.base64, 'base64');
    if (bytes.length > 2 * 1024 * 1024) {
      throw new AppError(413, 'IMAGE_TOO_LARGE', 'Each verification image must be smaller than 2 MB.');
    }
    ensureImageSignature(bytes, input.contentType);
    const encryptedBytes = Uint8Array.from(encryptImage(bytes));

    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const application = await prisma.driverVerificationApplication.findFirst({
      where: { driverProfileId: profile.id, status: 'DRAFT' },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!application) throw new AppError(409, 'VERIFICATION_DRAFT_REQUIRED', 'Select a vehicle before uploading images.');

    await prisma.$transaction(async (transaction) => {
      await transaction.driverVerificationFile.upsert({
        where: { applicationId_field: { applicationId: application.id, field } },
        update: { contentType: input.contentType, data: encryptedBytes },
        create: { applicationId: application.id, field, contentType: input.contentType, data: encryptedBytes },
      });
      await transaction.driverVerificationApplication.update({
        where: { id: application.id },
        data: { [fileSectionStatus[field]]: 'NOT_SUBMITTED' },
      });
    });
    response.json({ success: true, data: { field, uploaded: true } });
  });

  router.get('/application/files/:field', async (request, response) => {
    response.set('Cache-Control', 'private, no-store');
    const field = request.params.field as FileField;
    if (!fileFields.includes(field)) {
      throw new AppError(400, 'VERIFICATION_FILE_TYPE_INVALID', 'That verification image type is not supported.');
    }
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const application = await prisma.driverVerificationApplication.findFirst({
      where: { driverProfileId: profile.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    const file = application ? await prisma.driverVerificationFile.findUnique({
      where: { applicationId_field: { applicationId: application.id, field } },
    }) : null;
    response.json({
      success: true,
      data: {
        file: file
          ? { contentType: file.contentType, base64: decryptImage(file.data).toString('base64') }
          : null,
      },
    });
  });

  router.post('/application/sections/:section/submit', async (request, response) => {
    const section = request.params.section as SectionName;
    if (!Object.hasOwn(requiredFiles, section)) {
      throw new AppError(400, 'VERIFICATION_SECTION_INVALID', 'That verification section is not supported.');
    }
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const application = await prisma.driverVerificationApplication.findFirst({
      where: { driverProfileId: profile.id, status: 'DRAFT' },
      orderBy: { createdAt: 'desc' },
      include: { files: { select: { field: true } } },
    });
    if (!application) throw new AppError(409, 'VERIFICATION_DRAFT_REQUIRED', 'Start a verification application first.');
    const existingFields = new Set(application.files.map((file) => file.field));
    if (!requiredFiles[section].every((field) => existingFields.has(field))) {
      throw new AppError(400, 'VERIFICATION_IMAGES_REQUIRED', 'Upload all required images in this section first.');
    }
    const statusField = {
      selfie: 'selfieStatus',
      aadhaar: 'aadhaarStatus',
      driving_licence: 'licenceStatus',
      vehicle_rc: 'vehicleRcStatus',
      vehicle_photos: 'vehiclePhotosStatus',
    } as const;
    const updated = await prisma.driverVerificationApplication.update({
      where: { id: application.id },
      data: { [statusField[section]]: 'SUBMITTED' },
    });
    response.json({ success: true, data: { status: updated[statusField[section]] } });
  });

  router.post('/application/submit', async (request, response) => {
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: getUserId(request) },
      select: { id: true },
    });
    if (!profile) throw new AppError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile was not found.');
    const application = await prisma.driverVerificationApplication.findFirst({
      where: { driverProfileId: profile.id, status: 'DRAFT' },
      orderBy: { createdAt: 'desc' },
      include: { files: { select: { field: true } } },
    });
    if (!application) throw new AppError(409, 'VERIFICATION_DRAFT_REQUIRED', 'Start a verification application first.');
    const requiredSectionStatuses = [
      application.selfieStatus,
      application.aadhaarStatus,
      application.licenceStatus,
      application.vehicleRcStatus,
      application.vehiclePhotosStatus,
    ];
    const existingFields = new Set(application.files.map((file) => file.field));
    if (
      requiredSectionStatuses.some((status) => status !== 'SUBMITTED') ||
      !fileFields.every((field) => existingFields.has(field))
    ) {
      throw new AppError(400, 'VERIFICATION_INCOMPLETE', 'Complete and submit all five verification sections first.');
    }

    const submittedAt = new Date();
    const updated = await prisma.$transaction(async (transaction) => {
      return transaction.driverVerificationApplication.update({
        where: { id: application.id },
        data: { status: 'PENDING_REVIEW', submittedAt },
      });
    });
    response.json({ success: true, data: { status: updated.status, submittedAt: updated.submittedAt } });
  });

  return router;
}
