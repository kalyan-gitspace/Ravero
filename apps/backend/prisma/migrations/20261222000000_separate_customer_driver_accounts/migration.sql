DO $$
BEGIN
  CREATE TYPE "AuthContext" AS ENUM ('CUSTOMER', 'DRIVER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "otp_challenges"
  ADD COLUMN IF NOT EXISTS "authContext" "AuthContext";
UPDATE "otp_challenges" SET "authContext" = 'CUSTOMER' WHERE "authContext" IS NULL;
ALTER TABLE "otp_challenges"
  ALTER COLUMN "authContext" SET DEFAULT 'CUSTOMER',
  ALTER COLUMN "authContext" SET NOT NULL;

ALTER TABLE "user_sessions"
  ADD COLUMN IF NOT EXISTS "authContext" "AuthContext";

UPDATE "user_sessions" AS sessions
SET "authContext" = CASE
  WHEN EXISTS (
    SELECT 1
    FROM "user_role_assignments" assignments
    JOIN "roles" role ON role.id = assignments."roleId"
    WHERE assignments."userId" = sessions."userId"
      AND role.name = 'DRIVER'
  ) THEN 'DRIVER'::"AuthContext"
  ELSE 'CUSTOMER'::"AuthContext"
END;

ALTER TABLE "user_sessions"
  ALTER COLUMN "authContext" SET DEFAULT 'CUSTOMER',
  ALTER COLUMN "authContext" SET NOT NULL;

ALTER TABLE "customer_profiles"
  ADD COLUMN IF NOT EXISTS "phone" VARCHAR(20);

UPDATE "customer_profiles" profile
SET "phone" = "user"."phone"
FROM "users" "user"
WHERE profile."userId" = "user".id;

ALTER TABLE "customer_profiles"
  ALTER COLUMN "phone" SET NOT NULL,
  ADD CONSTRAINT "customer_profiles_phone_e164_check"
    CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$');

CREATE UNIQUE INDEX IF NOT EXISTS "customer_profiles_phone_key"
  ON "customer_profiles" ("phone");

ALTER TABLE "driver_profiles"
  ADD COLUMN IF NOT EXISTS "phone" VARCHAR(20);

UPDATE "driver_profiles" profile
SET "phone" = "user"."phone"
FROM "users" "user"
WHERE profile."userId" = "user".id;

ALTER TABLE "driver_profiles"
  ALTER COLUMN "phone" SET NOT NULL,
  ADD CONSTRAINT "driver_profiles_phone_e164_check"
    CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$');

CREATE UNIQUE INDEX IF NOT EXISTS "driver_profiles_phone_key"
  ON "driver_profiles" ("phone");

ALTER TABLE "users"
  DROP CONSTRAINT IF EXISTS "users_phone_key";

CREATE INDEX "otp_challenges_authContext_phone_createdAt_idx"
  ON "otp_challenges" ("authContext", "phone", "createdAt");

CREATE INDEX "user_sessions_authContext_userId_idx"
  ON "user_sessions" ("authContext", "userId");
