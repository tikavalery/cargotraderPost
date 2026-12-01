-- CreateTable
CREATE TABLE "store_write_offs" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "storeIdRef" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "storeName" TEXT NOT NULL DEFAULT '',
    "itemName" TEXT NOT NULL DEFAULT '',
    "sku" TEXT NOT NULL DEFAULT '',
    "itemId" TEXT NOT NULL DEFAULT '',
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "userName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_write_offs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_write_offs_businessId_storeId_createdAt_idx" ON "store_write_offs"("businessId", "storeId", "createdAt");

-- AddForeignKey
ALTER TABLE "store_write_offs" ADD CONSTRAINT "store_write_offs_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_write_offs" ADD CONSTRAINT "store_write_offs_storeIdRef_fkey" FOREIGN KEY ("storeIdRef") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
