CREATE TYPE "public"."feishu_webhook_event_status" AS ENUM('received', 'queued', 'processing', 'done', 'failed');
--> statement-breakpoint
CREATE TABLE "feishu_webhook_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"app_id" text NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"message_id" text,
	"status" "feishu_webhook_event_status" DEFAULT 'received' NOT NULL,
	"payload" text NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "feishu_conversation_messages_user_message_idx" ON "feishu_conversation_messages" USING btree ("clerk_id","message_id","role");
--> statement-breakpoint
CREATE UNIQUE INDEX "feishu_webhook_events_app_event_idx" ON "feishu_webhook_events" USING btree ("app_id","event_id");
--> statement-breakpoint
CREATE INDEX "feishu_webhook_events_status_idx" ON "feishu_webhook_events" USING btree ("status","updated_at");
--> statement-breakpoint
CREATE INDEX "feishu_webhook_events_message_idx" ON "feishu_webhook_events" USING btree ("message_id");
