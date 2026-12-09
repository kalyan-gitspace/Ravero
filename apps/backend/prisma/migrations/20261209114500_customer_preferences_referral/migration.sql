ALTER TABLE "customer_profiles"
  ADD COLUMN "preferredLanguage" VARCHAR(8) NOT NULL DEFAULT 'en',
  ADD COLUMN "preciseLocationEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "referralCode" VARCHAR(24);

CREATE UNIQUE INDEX "customer_profiles_referralCode_key"
  ON "customer_profiles"("referralCode");
