CREATE TABLE "inbound_rate_limits" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "inbound_rate_limits_key_created_idx" ON "inbound_rate_limits" USING btree ("key","created_at");