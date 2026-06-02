import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

function loadDotEnv() {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) {
    return;
  }

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error(
    "DATABASE_URL is not set. Copy env.example to .env and add your Supabase connection string.",
  );
  process.exit(1);
}

const client = postgres(databaseUrl, { max: 1, connect_timeout: 15 });
const db = drizzle(client);

try {
  await client`select 1`;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Cannot connect to database:", message);
  console.error(
    "Check DATABASE_URL in .env, Supabase project status, and your network/VPN.",
  );
  process.exit(1);
}

try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations applied successfully.");
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  const cause =
    error instanceof Error && error.cause instanceof Error
      ? error.cause.message
      : null;

  console.error("Migration failed:", message);
  if (cause) {
    console.error("Cause:", cause);
  }

  if (cause?.includes("already exists")) {
    console.error(
      "Tables exist but migration history is out of sync. Run: pnpm db:repair-migrations && pnpm db:migrate",
    );
    console.error("For a fresh local database only, you can use: pnpm db:push");
  }

  process.exit(1);
} finally {
  await client.end();
}
