-- Shipping activity log: created, started, status, cancel, delete, items, documents, tracking, landed cost.
CREATE TABLE "shipping_activities" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "shipmentId" TEXT NOT NULL DEFAULT '',
  "action" TEXT NOT NULL,
  "desc" TEXT NOT NULL,
  "details" TEXT NOT NULL DEFAULT '',
  "route" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT '',
  "userName" TEXT NOT NULL DEFAULT 'System',
  "eventKey" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "shipping_activities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shipping_activities_businessId_eventKey_key"
  ON "shipping_activities"("businessId", "eventKey");

CREATE INDEX "shipping_activities_businessId_occurredAt_idx"
  ON "shipping_activities"("businessId", "occurredAt");

CREATE INDEX "shipping_activities_businessId_shipmentId_idx"
  ON "shipping_activities"("businessId", "shipmentId");

CREATE INDEX "shipping_activities_businessId_action_idx"
  ON "shipping_activities"("businessId", "action");

ALTER TABLE "shipping_activities"
  ADD CONSTRAINT "shipping_activities_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
