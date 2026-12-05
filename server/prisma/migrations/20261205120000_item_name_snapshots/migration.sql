-- Name captured when an item enters a store or a shipment.
-- Later product renames do not rewrite these snapshots.
ALTER TABLE "items" ADD COLUMN "storeNameSnapshot" TEXT NOT NULL DEFAULT '';
ALTER TABLE "items" ADD COLUMN "shipmentNameSnapshot" TEXT NOT NULL DEFAULT '';
