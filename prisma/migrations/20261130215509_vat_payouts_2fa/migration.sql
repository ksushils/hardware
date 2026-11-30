-- CreateTable
CREATE TABLE "PayoutBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "periodEnd" DATETIME NOT NULL,
    "total" REAL NOT NULL DEFAULT 0,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "approvedBy" TEXT,
    "approvedAt" DATETIME,
    "exportedAt" DATETIME,
    "paidAt" DATETIME,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TaxDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "vatModel" TEXT NOT NULL,
    "isTaxInvoice" BOOLEAN NOT NULL DEFAULT true,
    "supplierType" TEXT NOT NULL,
    "supplierId" TEXT,
    "supplier" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "orderId" TEXT,
    "sellerOrderId" TEXT,
    "refundId" TEXT,
    "periodStart" DATETIME,
    "periodEnd" DATETIME,
    "originalId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'AED',
    "net" INTEGER NOT NULL,
    "vat" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "lines" TEXT NOT NULL,
    "emirate" TEXT,
    "zeroRated" BOOLEAN NOT NULL DEFAULT false,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedBy" TEXT,
    "einvoiceStatus" TEXT NOT NULL DEFAULT 'NOT_SENT',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "series" TEXT NOT NULL PRIMARY KEY,
    "next" INTEGER NOT NULL DEFAULT 1
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Payout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sellerId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "reference" TEXT,
    "adminNote" TEXT,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" DATETIME,
    "batchId" TEXT,
    "ibanSnapshot" TEXT,
    "accountNameSnapshot" TEXT,
    "bankNameSnapshot" TEXT,
    CONSTRAINT "Payout_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payout_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "PayoutBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Payout" ("adminNote", "amount", "id", "method", "paidAt", "reference", "requestedAt", "sellerId", "status") SELECT "adminNote", "amount", "id", "method", "paidAt", "reference", "requestedAt", "sellerId", "status" FROM "Payout";
DROP TABLE "Payout";
ALTER TABLE "new_Payout" RENAME TO "Payout";
CREATE TABLE "new_Seller" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "shopName" TEXT NOT NULL,
    "vatRegistered" BOOLEAN NOT NULL DEFAULT false,
    "resident" BOOLEAN NOT NULL DEFAULT true,
    "trnVerifiedAt" DATETIME,
    "payoutHold" BOOLEAN NOT NULL DEFAULT false,
    "payoutHoldReason" TEXT,
    "reservePercent" REAL,
    "bankVerifiedAt" DATETIME,
    "pendingBankName" TEXT,
    "pendingAccountName" TEXT,
    "pendingIban" TEXT,
    "pendingBankAt" DATETIME,
    "pendingBankToken" TEXT,
    "licenceReminderAt" DATETIME,
    "slug" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "logoUrl" TEXT,
    "bannerUrl" TEXT,
    "about" TEXT NOT NULL DEFAULT '',
    "aboutAr" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "emirate" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "trn" TEXT,
    "tradeLicenseNo" TEXT,
    "tradeLicenseUrl" TEXT,
    "tradeLicenseExpiry" DATETIME,
    "returnPolicy" TEXT NOT NULL DEFAULT '',
    "shippingPolicy" TEXT NOT NULL DEFAULT '',
    "social" TEXT NOT NULL DEFAULT '{}',
    "bankName" TEXT,
    "iban" TEXT,
    "accountName" TEXT,
    "commissionType" TEXT,
    "commissionRate" REAL,
    "commissionFixed" REAL,
    "flatShippingFee" REAL NOT NULL DEFAULT 0,
    "freeShippingOver" REAL,
    "vacationMode" BOOLEAN NOT NULL DEFAULT false,
    "vacationMessage" TEXT,
    "vacationUntil" DATETIME,
    "ratingAvg" REAL NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "approvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Seller_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Seller" ("about", "aboutAr", "accountName", "address", "approvedAt", "bankName", "bannerUrl", "commissionFixed", "commissionRate", "commissionType", "createdAt", "email", "emirate", "flatShippingFee", "freeShippingOver", "iban", "id", "logoUrl", "phone", "ratingAvg", "ratingCount", "rejectionReason", "returnPolicy", "shippingPolicy", "shopName", "slug", "social", "status", "tradeLicenseExpiry", "tradeLicenseNo", "tradeLicenseUrl", "trn", "updatedAt", "userId", "vacationMessage", "vacationMode", "vacationUntil") SELECT "about", "aboutAr", "accountName", "address", "approvedAt", "bankName", "bannerUrl", "commissionFixed", "commissionRate", "commissionType", "createdAt", "email", "emirate", "flatShippingFee", "freeShippingOver", "iban", "id", "logoUrl", "phone", "ratingAvg", "ratingCount", "rejectionReason", "returnPolicy", "shippingPolicy", "shopName", "slug", "social", "status", "tradeLicenseExpiry", "tradeLicenseNo", "tradeLicenseUrl", "trn", "updatedAt", "userId", "vacationMessage", "vacationMode", "vacationUntil" FROM "Seller";
DROP TABLE "Seller";
ALTER TABLE "new_Seller" RENAME TO "Seller";
CREATE UNIQUE INDEX "Seller_userId_key" ON "Seller"("userId");
CREATE UNIQUE INDEX "Seller_slug_key" ON "Seller"("slug");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "permissions" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '',
    "note" TEXT,
    "acceptsMarketing" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "totpSecret" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "totpRecovery" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_User" ("acceptsMarketing", "createdAt", "disabled", "email", "id", "locale", "name", "note", "password", "permissions", "phone", "role", "tags") SELECT "acceptsMarketing", "createdAt", "disabled", "email", "id", "locale", "name", "note", "password", "permissions", "phone", "role", "tags" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "PayoutBatch_number_key" ON "PayoutBatch"("number");

-- CreateIndex
CREATE UNIQUE INDEX "TaxDocument_number_key" ON "TaxDocument"("number");

-- CreateIndex
CREATE INDEX "TaxDocument_orderId_idx" ON "TaxDocument"("orderId");

-- CreateIndex
CREATE INDEX "TaxDocument_supplierType_supplierId_idx" ON "TaxDocument"("supplierType", "supplierId");

-- CreateIndex
CREATE INDEX "TaxDocument_kind_issuedAt_idx" ON "TaxDocument"("kind", "issuedAt");
