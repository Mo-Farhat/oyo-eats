ALTER TYPE "public"."ledger_account" ADD VALUE 'other_income';--> statement-breakpoint
CREATE TABLE "rider_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"rider_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjustment_positive" CHECK ("rider_adjustments"."amount_cents" > 0),
	CONSTRAINT "adjustment_kind" CHECK ("rider_adjustments"."kind" in ('bonus', 'deduction', 'cash_shortfall'))
);
--> statement-breakpoint
ALTER TABLE "settlement_lines" ADD COLUMN "adjustment_id" uuid;--> statement-breakpoint
ALTER TABLE "rider_adjustments" ADD CONSTRAINT "rider_adjustments_rider_id_riders_account_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."riders"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rider_adjustments" ADD CONSTRAINT "rider_adjustments_created_by_accounts_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rider_adjustments_rider_id_created_at_index" ON "rider_adjustments" USING btree ("rider_id","created_at");--> statement-breakpoint
ALTER TABLE "settlement_lines" ADD CONSTRAINT "settlement_lines_adjustment_id_rider_adjustments_id_fk" FOREIGN KEY ("adjustment_id") REFERENCES "public"."rider_adjustments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rider_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY platform_only ON "rider_adjustments" TO oyo_app
  USING (app_is_platform()) WITH CHECK (app_is_platform());
