ALTER TABLE "offers" DROP CONSTRAINT "order_xor_batch";--> statement-breakpoint
DROP INDEX "offers_one_pending_per_batch";--> statement-breakpoint
ALTER TABLE "offers" ALTER COLUMN "order_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "offers_batch_id_index" ON "offers" USING btree ("batch_id");