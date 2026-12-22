ALTER TABLE "bookings"
ADD COLUMN "rentalPackageHours" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "bookings"
ADD COLUMN "rentalIncludedKm" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN "rentalOriginalDistanceMeters" DECIMAL(12,2),
ADD COLUMN "rentalOriginalPickupLatitude" DECIMAL(9,6),
ADD COLUMN "rentalOriginalPickupLongitude" DECIMAL(9,6),
ADD COLUMN "rentalOriginalDestinationLatitude" DECIMAL(9,6),
ADD COLUMN "rentalOriginalDestinationLongitude" DECIMAL(9,6);
