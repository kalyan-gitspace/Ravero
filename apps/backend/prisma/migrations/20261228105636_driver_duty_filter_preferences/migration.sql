ALTER TABLE "driver_profiles"
  ADD COLUMN "dutyStartedAt" TIMESTAMP(3),
  ADD COLUMN "getRides" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "getParcels" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "preferredRegions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "returnLocation" JSONB,
  ADD COLUMN "returnLocationRadiusKm" DECIMAL(6,2) NOT NULL DEFAULT 5;
