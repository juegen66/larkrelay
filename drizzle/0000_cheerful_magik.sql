CREATE TABLE "feishu_app_credentials" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"app_id" text NOT NULL,
	"encrypted_app_secret" text NOT NULL,
	"encrypted_verification_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feishu_app_credentials_clerk_id_unique" UNIQUE("clerk_id"),
	CONSTRAINT "feishu_app_credentials_app_id_unique" UNIQUE("app_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_id" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_clerk_id_unique" UNIQUE("clerk_id")
);
