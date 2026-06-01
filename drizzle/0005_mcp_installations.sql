CREATE TYPE "public"."mcp_server_auth_type" AS ENUM('none', 'bearer_token', 'custom_headers');
--> statement-breakpoint
CREATE TYPE "public"."mcp_server_validation_status" AS ENUM('unknown', 'success', 'error');
--> statement-breakpoint
CREATE TABLE "user_mcp_servers" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"server_url" text NOT NULL,
	"auth_type" "mcp_server_auth_type" DEFAULT 'none' NOT NULL,
	"encrypted_auth_config" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_validated_at" timestamp with time zone,
	"last_validation_status" "mcp_server_validation_status" DEFAULT 'unknown' NOT NULL,
	"last_validation_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_mcp_servers" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"agent_id" integer NOT NULL,
	"mcp_server_id" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_mcp_servers_agent_server_idx" UNIQUE("agent_id","mcp_server_id")
);
--> statement-breakpoint
ALTER TABLE "agent_mcp_servers" ADD CONSTRAINT "agent_mcp_servers_agent_id_user_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."user_agents"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_mcp_servers" ADD CONSTRAINT "agent_mcp_servers_mcp_server_id_user_mcp_servers_id_fk" FOREIGN KEY ("mcp_server_id") REFERENCES "public"."user_mcp_servers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "user_mcp_servers_clerk_id_idx" ON "user_mcp_servers" USING btree ("clerk_id");
--> statement-breakpoint
CREATE INDEX "user_mcp_servers_status_idx" ON "user_mcp_servers" USING btree ("clerk_id","is_active","last_validation_status");
--> statement-breakpoint
CREATE INDEX "agent_mcp_servers_clerk_id_idx" ON "agent_mcp_servers" USING btree ("clerk_id");
--> statement-breakpoint
CREATE INDEX "agent_mcp_servers_agent_id_idx" ON "agent_mcp_servers" USING btree ("agent_id");
--> statement-breakpoint
CREATE INDEX "agent_mcp_servers_server_id_idx" ON "agent_mcp_servers" USING btree ("mcp_server_id");
