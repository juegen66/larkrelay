CREATE TABLE "agent_capability_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"agent_id" integer NOT NULL,
	"group_key" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feishu_user_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"app_id" text NOT NULL,
	"feishu_user_id" text,
	"open_id" text,
	"union_id" text,
	"encrypted_access_token" text NOT NULL,
	"encrypted_refresh_token" text NOT NULL,
	"access_token_expires_at" timestamp with time zone NOT NULL,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feishu_user_tokens_clerk_id_unique" UNIQUE("clerk_id")
);
--> statement-breakpoint
ALTER TABLE "agent_capability_groups" ADD CONSTRAINT "agent_capability_groups_agent_id_user_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."user_agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_capability_groups_agent_group_idx" ON "agent_capability_groups" USING btree ("agent_id","group_key");--> statement-breakpoint
CREATE INDEX "agent_capability_groups_clerk_id_idx" ON "agent_capability_groups" USING btree ("clerk_id");--> statement-breakpoint
CREATE INDEX "agent_capability_groups_agent_id_idx" ON "agent_capability_groups" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "feishu_user_tokens_clerk_id_idx" ON "feishu_user_tokens" USING btree ("clerk_id");--> statement-breakpoint
CREATE INDEX "feishu_user_tokens_app_id_idx" ON "feishu_user_tokens" USING btree ("app_id");