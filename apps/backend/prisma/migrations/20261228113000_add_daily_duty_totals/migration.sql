ALTER TABLE "driver_profiles"
  ADD COLUMN IF NOT EXISTS "dutyDate" VARCHAR(10),
  ADD COLUMN IF NOT EXISTS "cumulativeDutyMs" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "driver_duty_days" (
  "id" UUID NOT NULL,
  "driverProfileId" UUID NOT NULL,
  "dateKey" VARCHAR(10) NOT NULL,
  "cumulativeDutyMs" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "driver_duty_days_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "driver_duty_days_driverProfileId_fkey"
    FOREIGN KEY ("driverProfileId") REFERENCES "driver_profiles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "driver_duty_days_driverProfileId_dateKey_key"
    UNIQUE ("driverProfileId", "dateKey")
);

CREATE INDEX "driver_duty_days_dateKey_idx" ON "driver_duty_days"("dateKey");
