-- Durable record of warehouse stock that was written off.
CREATE TABLE "warehouse_write_offs" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "warehouseIdRef" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "warehouseName" TEXT NOT NULL DEFAULT '',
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

  CONSTRAINT "warehouse_write_offs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "warehouse_write_offs_businessId_warehouseId_createdAt_idx"
  ON "warehouse_write_offs"("businessId", "warehouseId", "createdAt");

ALTER TABLE "warehouse_write_offs"
  ADD CONSTRAINT "warehouse_write_offs_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_write_offs"
  ADD CONSTRAINT "warehouse_write_offs_warehouseIdRef_fkey"
  FOREIGN KEY ("warehouseIdRef") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
