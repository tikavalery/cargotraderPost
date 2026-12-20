-- Stored mask shown on the public review list. The user id stays for ownership checks.
ALTER TABLE "app_reviews" ADD COLUMN "displayName" TEXT NOT NULL DEFAULT '';
