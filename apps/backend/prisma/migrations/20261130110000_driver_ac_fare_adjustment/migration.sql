CREATE TABLE "booking_fare_activations" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "nonAcServiceTypeCode" VARCHAR(32) NOT NULL,
    "acServiceTypeCode" VARCHAR(32) NOT NULL,
    "activationDistanceMeters" DECIMAL(12,2) NOT NULL,
    "totalDistanceMeters" DECIMAL(12,2) NOT NULL,
    "remainingDistanceMeters" DECIMAL(12,2) NOT NULL,
    "originalFareAmount" DECIMAL(10,2) NOT NULL,
    "fareBeforeActivationAmount" DECIMAL(10,2) NOT NULL,
    "acRemainingFareAmount" DECIMAL(10,2) NOT NULL,
    "finalFareAmount" DECIMAL(10,2) NOT NULL,
    "fareBreakdown" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_fare_activations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_fare_activations_bookingId_key"
    ON "booking_fare_activations"("bookingId");

ALTER TABLE "booking_fare_activations"
    ADD CONSTRAINT "booking_fare_activations_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "bookings"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "booking_fare_activations"
    ADD CONSTRAINT "booking_fare_activations_driverId_fkey"
    FOREIGN KEY ("driverId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
