CREATE TABLE "feishu_conversation_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"app_id" text NOT NULL,
	"chat_id" text NOT NULL,
	"message_id" text,
	"sender_open_id" text,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "feishu_conversation_messages_chat_idx" ON "feishu_conversation_messages" USING btree ("clerk_id","chat_id","created_at");--> statement-breakpoint
CREATE INDEX "feishu_conversation_messages_message_idx" ON "feishu_conversation_messages" USING btree ("message_id");