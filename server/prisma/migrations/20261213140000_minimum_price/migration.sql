-- Lowest acceptable selling price for thrift bargaining. 0 means no floor is set.
ALTER TABLE "items" ADD COLUMN "minimumPrice" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "purchases" ADD COLUMN "minimumPrice" DOUBLE PRECISION NOT NULL DEFAULT 0;
