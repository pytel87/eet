CREATE TYPE "public"."eet_environment" AS ENUM('playground', 'production');--> statement-breakpoint
CREATE TYPE "public"."eet_status" AS ENUM('pending', 'confirmed', 'failed_permanent', 'not_reportable');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'card', 'qr');--> statement-breakpoint
CREATE TYPE "public"."eet_response_kind" AS ENUM('ok', 'error', 'network', 'invalid');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eet_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"eic" text NOT NULL,
	"id_jednotky" text NOT NULL,
	"id_pokl" text DEFAULT 'HYG1' NOT NULL,
	"environment" "eet_environment" DEFAULT 'playground' NOT NULL,
	"cert_p12_enc" "bytea",
	"cert_password_enc" "bytea",
	"cert_subject" text,
	"cert_valid_from" timestamp with time zone,
	"cert_valid_to" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eet_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"sale_id" uuid,
	"environment" "eet_environment" NOT NULL,
	"uuid_zpravy" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"first_send" boolean NOT NULL,
	"verification" boolean NOT NULL,
	"http_status" integer,
	"response_kind" "eet_response_kind" NOT NULL,
	"error_code" integer,
	"error_text" text,
	"warnings" jsonb,
	"pok" text,
	"signature_valid" boolean,
	"x_global_transaction_id" text,
	"request_xml" text NOT NULL,
	"response_xml" text,
	"duration_ms" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "receipt_counters" (
	"user_id" text NOT NULL,
	"year" integer NOT NULL,
	"last_no" integer NOT NULL,
	CONSTRAINT "receipt_counters_user_id_year_pk" PRIMARY KEY("user_id","year")
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"service_id" uuid,
	"name_snapshot" text NOT NULL,
	"unit_price_czk" numeric(10, 2) NOT NULL,
	"qty" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"receipt_no" text NOT NULL,
	"sold_at" timestamp with time zone NOT NULL,
	"total_czk" numeric(10, 2) NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"eet_status" "eet_status" DEFAULT 'pending' NOT NULL,
	"pok" text,
	"eet_confirmed_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"eet_environment" "eet_environment" NOT NULL,
	"eic" text NOT NULL,
	"id_jednotky" text NOT NULL,
	"id_pokl" text NOT NULL,
	"eet_attempts" integer DEFAULT 0 NOT NULL,
	"eet_next_attempt_at" timestamp with time zone,
	"eet_locked_until" timestamp with time zone,
	"eet_last_error" text,
	"eet_warnings" jsonb
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"price_czk" numeric(10, 2) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eet_profiles" ADD CONSTRAINT "eet_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eet_submissions" ADD CONSTRAINT "eet_submissions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eet_submissions" ADD CONSTRAINT "eet_submissions_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_counters" ADD CONSTRAINT "receipt_counters_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eet_submissions_sale_idx" ON "eet_submissions" USING btree ("sale_id","sent_at");--> statement-breakpoint
CREATE INDEX "eet_submissions_user_idx" ON "eet_submissions" USING btree ("user_id","sent_at");--> statement-breakpoint
CREATE INDEX "sale_items_sale_idx" ON "sale_items" USING btree ("sale_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_user_receipt_uq" ON "sales" USING btree ("user_id","receipt_no");--> statement-breakpoint
CREATE INDEX "sales_user_sold_idx" ON "sales" USING btree ("user_id","sold_at");--> statement-breakpoint
CREATE INDEX "sales_pending_idx" ON "sales" USING btree ("eet_next_attempt_at") WHERE "sales"."eet_status" = 'pending';--> statement-breakpoint
CREATE INDEX "services_user_idx" ON "services" USING btree ("user_id","sort");