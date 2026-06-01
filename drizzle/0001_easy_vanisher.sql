CREATE TYPE "public"."agent_route_scope_type" AS ENUM('command', 'chat', 'user', 'default');--> statement-breakpoint
CREATE TABLE "agent_routes" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"agent_id" integer NOT NULL,
	"scope_type" "agent_route_scope_type" NOT NULL,
	"scope_value" text NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_agents" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"instructions" text NOT NULL,
	"model" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_routes" ADD CONSTRAINT "agent_routes_agent_id_user_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."user_agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_routes_lookup_idx" ON "agent_routes" USING btree ("clerk_id","scope_type","scope_value","is_active");--> statement-breakpoint
CREATE INDEX "agent_routes_agent_id_idx" ON "agent_routes" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_agents_clerk_id_slug_idx" ON "user_agents" USING btree ("clerk_id","slug");--> statement-breakpoint
CREATE INDEX "user_agents_clerk_id_idx" ON "user_agents" USING btree ("clerk_id");