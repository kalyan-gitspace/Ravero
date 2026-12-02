ALTER TABLE "bookings"
  ADD COLUMN "titaniumPointsRedeemed" DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN "titaniumDiscountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
