CREATE TABLE "driver_profile_photos" (
    "id" UUID NOT NULL,
    "driverProfileId" UUID NOT NULL,
    "contentType" VARCHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_profile_photos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "driver_verification_applications" (
    "id" UUID NOT NULL,
    "driverProfileId" UUID NOT NULL,
    "vehicleCategoryId" UUID NOT NULL,
    "serviceTypeCode" VARCHAR(32) NOT NULL,
    "fuelType" VARCHAR(16) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "selfieStatus" VARCHAR(32) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "aadhaarStatus" VARCHAR(32) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "licenceStatus" VARCHAR(32) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "vehicleRcStatus" VARCHAR(32) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "vehiclePhotosStatus" VARCHAR(32) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_verification_applications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "driver_verification_files" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "field" VARCHAR(32) NOT NULL,
    "contentType" VARCHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_verification_files_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "driver_profile_photos_driverProfileId_key"
    ON "driver_profile_photos"("driverProfileId");
CREATE INDEX "driver_verification_applications_driverProfileId_createdAt_idx"
    ON "driver_verification_applications"("driverProfileId", "createdAt");
CREATE UNIQUE INDEX "driver_verification_files_applicationId_field_key"
    ON "driver_verification_files"("applicationId", "field");

ALTER TABLE "driver_profile_photos"
    ADD CONSTRAINT "driver_profile_photos_driverProfileId_fkey"
    FOREIGN KEY ("driverProfileId") REFERENCES "driver_profiles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "driver_verification_applications"
    ADD CONSTRAINT "driver_verification_applications_driverProfileId_fkey"
    FOREIGN KEY ("driverProfileId") REFERENCES "driver_profiles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "driver_verification_applications"
    ADD CONSTRAINT "driver_verification_applications_vehicleCategoryId_fkey"
    FOREIGN KEY ("vehicleCategoryId") REFERENCES "vehicle_categories"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_verification_files"
    ADD CONSTRAINT "driver_verification_files_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "driver_verification_applications"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
