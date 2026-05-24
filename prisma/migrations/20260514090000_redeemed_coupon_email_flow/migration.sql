ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "shopifyCustomerId" TEXT;
ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "customerEmail" TEXT;
ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "discountExpiresAt" DATETIME;
ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "emailStatus" TEXT;
ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "emailSentAt" DATETIME;
ALTER TABLE "PendingLoyaltyRedemption" ADD COLUMN "prismFinalizedAt" DATETIME;
