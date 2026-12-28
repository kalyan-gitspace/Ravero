ALTER TABLE "driver_profiles"
  ADD COLUMN "regionCards" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "returnLocationCards" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "activeFilterType" VARCHAR(16),
  ADD COLUMN "activeFilterCardId" VARCHAR(64);
