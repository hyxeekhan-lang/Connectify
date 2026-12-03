ALTER TABLE "connectify"."user_profiles" ADD COLUMN "discover_by_phone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "connectify"."users" ADD COLUMN "phone_e164" varchar(16);--> statement-breakpoint
ALTER TABLE "connectify"."users" ADD COLUMN "phone_country_code" varchar(2);--> statement-breakpoint
ALTER TABLE "connectify"."users" ADD COLUMN "phone_verified_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_e164_unique" ON "connectify"."users" USING btree ("phone_e164");