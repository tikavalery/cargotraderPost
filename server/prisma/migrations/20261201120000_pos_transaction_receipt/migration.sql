-- Store the customer receipt issued with each POS sale.
ALTER TABLE "pos_transactions" ADD COLUMN "receipt" JSONB;
