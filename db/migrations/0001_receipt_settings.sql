ALTER TABLE "eet_profiles" ADD COLUMN "receipt_header" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "eet_profiles" ADD COLUMN "receipt_show_pok" boolean DEFAULT true NOT NULL;