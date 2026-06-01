import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

/** Supabase 6543 事务池化需关闭 prepared statements */
const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });
