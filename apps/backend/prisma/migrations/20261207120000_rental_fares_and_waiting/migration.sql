CREATE TYPE "rental_trip_type" AS ENUM ('ONE_WAY', 'ROUND_TRIP');

ALTER TABLE "bookings"
ADD COLUMN "isRental" BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN "rentalTripType" "rental_trip_type" NOT NULL DEFAULT 'ONE_WAY',
ADD COLUMN "rentalRatePerKm" DECIMAL(6,2),
ADD COLUMN "rentalWaitingRatePerMinute" DECIMAL(6,2),
ADD COLUMN "rentalActualDistanceMeters" DECIMAL(12,2),
ADD COLUMN "rentalTollsAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "rentalParkingAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "rentalFareFinalizedAt" TIMESTAMPTZ;

INSERT INTO "vehicle_categories" ("name", "slug", "description", "baseFare")
VALUES
  ('Rental Eco Non-AC', 'cab-eco-non-ac', 'Rental Eco Non-AC vehicle category', 0),
  ('Rental Eco AC', 'cab-eco-ac', 'Rental Eco AC vehicle category', 0),
  ('Rental Premium Non-AC', 'cab-premium-non-ac', 'Rental Premium Non-AC vehicle category', 0),
  ('Rental Premium AC', 'cab-premium-ac', 'Rental Premium AC vehicle category', 0),
  ('Rental XL Non-AC', 'cab-xl-non-ac', 'Rental XL Non-AC vehicle category', 0),
  ('Rental XL AC', 'cab-xl-ac', 'Rental XL AC vehicle category', 0)
ON CONFLICT ("slug") DO UPDATE
SET "name" = EXCLUDED."name", "active" = TRUE;

UPDATE "service_types" AS service
SET "vehicleCategoryId" = category."id"
FROM "vehicle_categories" AS category
WHERE
  (service."code" = 'CAB_ECO_NON_AC' AND category."slug" = 'cab-eco-non-ac')
  OR (service."code" = 'CAB_ECO_AC' AND category."slug" = 'cab-eco-ac')
  OR (service."code" = 'CAB_PREMIUM_NON_AC' AND category."slug" = 'cab-premium-non-ac')
  OR (service."code" = 'CAB_PREMIUM_AC' AND category."slug" = 'cab-premium-ac')
  OR (service."code" = 'CAB_XL_NON_AC' AND category."slug" = 'cab-xl-non-ac')
  OR (service."code" = 'CAB_XL_AC' AND category."slug" = 'cab-xl-ac');

CREATE TABLE "rental_waiting_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID NOT NULL,
  "driverId" UUID NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'REQUESTED',
  "requestedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "acceptedAt" TIMESTAMPTZ,
  "endedAt" TIMESTAMPTZ,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "chargeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  CONSTRAINT "rental_waiting_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rental_waiting_sessions_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE,
  CONSTRAINT "rental_waiting_sessions_driverId_fkey"
    FOREIGN KEY ("driverId") REFERENCES "users"("id") ON DELETE RESTRICT
);

CREATE INDEX "rental_waiting_sessions_bookingId_requestedAt_idx"
ON "rental_waiting_sessions"("bookingId", "requestedAt");
CREATE INDEX "rental_waiting_sessions_driverId_status_idx"
ON "rental_waiting_sessions"("driverId", "status");
