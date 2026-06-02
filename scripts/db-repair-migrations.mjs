import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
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
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
const client = postgres(databaseUrl, {
  max: 1,
  connect_timeout: 15,
  idle_timeout: 20,
});

async function loadSchemaSnapshot() {
  const tables = await client`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
  `;
  const columns = await client`
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public'
  `;

  const tableSet = new Set(tables.map((row) => row.table_name));
  const columnSet = new Set(
    columns.map((row) => `${row.table_name}.${row.column_name}`),
  );

  return { tableSet, columnSet };
}

function migrationIsReflected(idx, schema) {
  const hasTable = (name) => schema.tableSet.has(name);
  const hasColumn = (table, column) => schema.columnSet.has(`${table}.${column}`);

  switch (idx) {
    case 0:
      return hasTable("feishu_app_credentials") && hasTable("users");
    case 1:
      return hasTable("user_agents") && hasTable("agent_routes");
    case 2:
      return hasTable("feishu_user_tokens") && hasTable("agent_capability_groups");
    case 3:
      return hasTable("feishu_conversation_messages");
    case 4:
      return hasTable("user_mcp_servers") && hasTable("agent_mcp_servers");
    case 5:
      return hasColumn("feishu_app_credentials", "encrypted_encrypt_key");
    default:
      return false;
  }
}

try {
  await client`select 1`;

  const schema = await loadSchemaSnapshot();
  const appliedRows = await client`
    select hash
    from drizzle.__drizzle_migrations
    order by created_at
  `;
  const appliedHashes = new Set(appliedRows.map((row) => row.hash));

  let inserted = 0;

  for (let idx = 0; idx < migrations.length; idx += 1) {
    const migration = migrations[idx];
    if (appliedHashes.has(migration.hash)) {
      continue;
    }

    const isPendingLatest = idx === migrations.length - 1;
    if (isPendingLatest) {
      if (migrationIsReflected(idx, schema)) {
        await client`
          insert into drizzle.__drizzle_migrations (hash, created_at)
          values (${migration.hash}, ${migration.folderMillis})
        `;
        inserted += 1;
        console.log(
          `Recorded already-applied migration ${idx + 1}/${migrations.length} (${migration.hash.slice(0, 8)}…).`,
        );
      }
      continue;
    }

    if (!migrationIsReflected(idx, schema)) {
      console.error(
        `Cannot baseline migration ${idx + 1}/${migrations.length}: expected schema is missing.`,
      );
      console.error("Use pnpm db:push for a fresh local database, or fix schema manually.");
      process.exit(1);
    }

    await client`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      values (${migration.hash}, ${migration.folderMillis})
    `;
    inserted += 1;
    console.log(
      `Baselined migration ${idx + 1}/${migrations.length} (${migration.hash.slice(0, 8)}…).`,
    );
  }

  if (inserted === 0) {
    console.log("Migration history already matches the database. Nothing to repair.");
  } else {
    console.log(`Repaired ${inserted} migration record(s). Run: pnpm db:migrate`);
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Repair failed:", message);
  process.exit(1);
} finally {
  await client.end({ timeout: 5 });
}
