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
CREATE TABLE "analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"category" text,
	"urgency" text,
	"urgency_reason_ru" text,
	"urgency_reason_en" text,
	"sentiment" text,
	"language" text,
	"order_number" text,
	"product" text,
	"rating" integer,
	"is_spam" boolean,
	"summary_ru" text,
	"summary_en" text,
	"draft_reply" text,
	"model" text,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analyses_message_id_unique" UNIQUE("message_id"),
	CONSTRAINT "analyses_status_check" CHECK ("analyses"."status" in ('pending','done','failed'))
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text,
	"email" text,
	"phone" text,
	"telegram_chat_id" bigint,
	"telegram_username" text,
	"language" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email"),
	CONSTRAINT "customers_telegram_chat_id_unique" UNIQUE("telegram_chat_id"),
	CONSTRAINT "customers_language_check" CHECK ("customers"."language" in ('ru','en'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"channel" text NOT NULL,
	"external_id" text NOT NULL,
	"email_message_id" text,
	"email_in_reply_to" text,
	"email_references" text,
	"body" text NOT NULL,
	"is_auto_ack" boolean DEFAULT false NOT NULL,
	"sent_by_user_id" text,
	"draft_used_as_is" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_channel_external_id_unique" UNIQUE("channel","external_id"),
	CONSTRAINT "messages_direction_check" CHECK ("messages"."direction" in ('in','out')),
	CONSTRAINT "messages_channel_check" CHECK ("messages"."channel" in ('web','email','telegram'))
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"number" text PRIMARY KEY NOT NULL,
	"customer_email" text,
	"customer_name" text,
	"status" text NOT NULL,
	"items" jsonb NOT NULL,
	"total" numeric(10, 2) NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"carrier" text,
	"tracking_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"estimated_delivery" date,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "orders_number_format_check" CHECK ("orders"."number" ~ '^OB-[0-9]{6}$'),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('processing','shipped','in_transit','delivered','cancelled','returned'))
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
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"store_name" text NOT NULL,
	"signature_ru" text,
	"signature_en" text,
	"policy_delivery" text,
	"policy_payment" text,
	"policy_returns" text,
	"policy_warranty" text,
	"tone" text DEFAULT 'friendly',
	"response_time_hours" integer DEFAULT 4,
	"auto_ack_enabled" boolean DEFAULT true,
	"auto_ack_ru" text,
	"auto_ack_en" text,
	"notify_min_urgency" text DEFAULT 'high',
	"notify_negative_reviews" boolean DEFAULT true,
	"sheets_enabled" boolean DEFAULT true,
	"sheets_spreadsheet_id" text,
	"sheets_language" text DEFAULT 'ru',
	"notify_language" text DEFAULT 'ru',
	CONSTRAINT "settings_singleton" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_tone_check" CHECK ("settings"."tone" in ('friendly','neutral','formal')),
	CONSTRAINT "settings_notify_min_urgency_check" CHECK ("settings"."notify_min_urgency" in ('low','normal','high','critical')),
	CONSTRAINT "settings_sheets_language_check" CHECK ("settings"."sheets_language" in ('ru','en')),
	CONSTRAINT "settings_notify_language_check" CHECK ("settings"."notify_language" in ('ru','en'))
);
--> statement-breakpoint
CREATE TABLE "threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" serial NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"subject" text,
	"status" text DEFAULT 'new' NOT NULL,
	"category" text,
	"urgency" text,
	"sentiment" text,
	"category_manual" boolean DEFAULT false NOT NULL,
	"urgency_manual" boolean DEFAULT false NOT NULL,
	"order_number" text,
	"has_attachments" boolean DEFAULT false NOT NULL,
	"first_response_at" timestamp with time zone,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sheet_row" integer,
	"sheet_sync_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "threads_number_unique" UNIQUE("number"),
	CONSTRAINT "threads_channel_check" CHECK ("threads"."channel" in ('web','email','telegram')),
	CONSTRAINT "threads_status_check" CHECK ("threads"."status" in ('new','in_progress','waiting','resolved','spam'))
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"locale" text DEFAULT 'ru' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_locale_check" CHECK ("user"."locale" in ('ru','en'))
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
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "analyses_thread_idx" ON "analyses" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "customers_email_idx" ON "customers" USING btree ("email");--> statement-breakpoint
CREATE INDEX "messages_email_message_id_idx" ON "messages" USING btree ("email_message_id");--> statement-breakpoint
CREATE INDEX "messages_thread_idx" ON "messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_body_search_idx" ON "messages" USING gin (to_tsvector('simple', "body"));--> statement-breakpoint
CREATE INDEX "orders_customer_email_idx" ON "orders" USING btree ("customer_email");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "threads_status_urgency_last_message_idx" ON "threads" USING btree ("status","urgency","last_message_at");--> statement-breakpoint
CREATE INDEX "threads_customer_idx" ON "threads" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");