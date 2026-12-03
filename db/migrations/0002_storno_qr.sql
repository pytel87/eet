ALTER TABLE "eet_profiles" ADD COLUMN "bank_iban" text;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "storno_of_item_id" uuid;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "storno_of_sale_id" uuid;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_storno_of_item_id_sale_items_id_fk" FOREIGN KEY ("storno_of_item_id") REFERENCES "public"."sale_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_storno_of_sale_id_sales_id_fk" FOREIGN KEY ("storno_of_sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_items_storno_idx" ON "sale_items" USING btree ("storno_of_item_id");--> statement-breakpoint
CREATE INDEX "sales_storno_idx" ON "sales" USING btree ("storno_of_sale_id");