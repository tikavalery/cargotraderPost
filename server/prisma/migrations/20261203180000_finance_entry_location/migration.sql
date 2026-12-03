-- Where a finance entry happened: a store, a warehouse, or a non-location area.
ALTER TABLE "finance_entries" ADD COLUMN "locationKey" TEXT NOT NULL DEFAULT '';
CREATE INDEX "finance_entries_locationKey_idx" ON "finance_entries"("locationKey");
