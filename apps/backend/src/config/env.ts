import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const optionalSecretSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(32).optional(),
);
const optionalDocumentEncryptionKeySchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().regex(/^[\da-fA-F]{64}$/).optional(),
);

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('127.0.0.1'),
  OTP_PROVIDER: z.enum(['development', 'sms']).optional(),
  ACCESS_TOKEN_SECRET: optionalSecretSchema,
  OTP_HASH_SECRET: optionalSecretSchema,
  DOCUMENT_ENCRYPTION_KEY: optionalDocumentEncryptionKeySchema,
  DATABASE_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().optional(),
  ),
  GOOGLE_PLACES_API_KEY: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || undefined : value),
    z.string().optional(),
  ),
  GOOGLE_ROUTES_API_KEY: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || undefined : value),
    z.string().optional(),
  ),
  MAPS_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  MAPS_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  const invalidVariables = [
    ...new Set(parsedEnvironment.error.issues.map((issue) => issue.path.join('.'))),
  ];
  throw new Error(`Invalid environment configuration: ${invalidVariables.join(', ')}`);
}

const { DATABASE_URL, ...applicationEnvironment } = parsedEnvironment.data;
const {
  ACCESS_TOKEN_SECRET,
  OTP_HASH_SECRET,
  DOCUMENT_ENCRYPTION_KEY,
  OTP_PROVIDER,
  ...publicEnvironment
} =
  applicationEnvironment;

if (publicEnvironment.NODE_ENV === 'production') {
  if (!ACCESS_TOKEN_SECRET || !OTP_HASH_SECRET) {
    throw new Error('ACCESS_TOKEN_SECRET and OTP_HASH_SECRET are required in production.');
  }
  if (!DOCUMENT_ENCRYPTION_KEY) {
    throw new Error('DOCUMENT_ENCRYPTION_KEY is required in production.');
  }
  if (OTP_PROVIDER === 'development') {
    throw new Error('The development OTP provider cannot be enabled in production.');
  }
}

if (DATABASE_URL) {
  let databaseUrl: URL;
  try {
    databaseUrl = new URL(DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.');
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
  }
  if (!localHosts.has(databaseUrl.hostname)) {
    throw new Error('DATABASE_URL must point to a local PostgreSQL host.');
  }
  if (decodeURIComponent(databaseUrl.pathname.slice(1)) !== 'ravero_db') {
    throw new Error('DATABASE_URL must target the local ravero_db database.');
  }
}

export const env = {
  ...publicEnvironment,
  ACCESS_TOKEN_SECRET: ACCESS_TOKEN_SECRET ?? randomBytes(32).toString('hex'),
  OTP_HASH_SECRET: OTP_HASH_SECRET ?? randomBytes(32).toString('hex'),
  DOCUMENT_ENCRYPTION_KEY,
  OTP_PROVIDER: OTP_PROVIDER ?? (publicEnvironment.NODE_ENV === 'production' ? 'sms' : 'development'),
  DATABASE_URL,
  GOOGLE_PLACES_API_KEY: parsedEnvironment.data.GOOGLE_PLACES_API_KEY,
  GOOGLE_ROUTES_API_KEY: parsedEnvironment.data.GOOGLE_ROUTES_API_KEY,
  MAPS_CACHE_TTL_SECONDS: publicEnvironment.MAPS_CACHE_TTL_SECONDS,
  MAPS_REQUEST_TIMEOUT_MS: publicEnvironment.MAPS_REQUEST_TIMEOUT_MS,
  isDatabaseConfigured: Boolean(DATABASE_URL),
} as const;
