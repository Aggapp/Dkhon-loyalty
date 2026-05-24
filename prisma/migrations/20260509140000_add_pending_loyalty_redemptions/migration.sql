CREATE TABLE "PendingLoyaltyRedemption" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "discountCode" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "points" REAL NOT NULL,
    "currencyAmount" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "shopifyOrderId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "PendingLoyaltyRedemption_discountCode_key" ON "PendingLoyaltyRedemption"("discountCode");
