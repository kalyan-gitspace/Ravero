ALTER TABLE "driver_profiles"
  ADD COLUMN "locationAccuracy" DECIMAL(8,2),
  ADD COLUMN "locationHeading" DECIMAL(5,2),
  ADD COLUMN "locationSpeed" DECIMAL(8,2);
