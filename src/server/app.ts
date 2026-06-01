import { sql } from "drizzle-orm";
import { Hono } from "hono";

import { db } from "@/server/db";
import { handleFeishuEventRequest } from "@/server/feishu/events";

const app = new Hono().basePath("/api");

app.get("/health", (c) => c.json({ ok: true }));

app.get("/health/db", async (c) => {
  try {
    const [row] = await db.execute(sql`select 1 as ok`);
    return c.json({ ok: true, db: row });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "database unreachable";
    return c.json({ ok: false, error: message }, 503);
  }
});

app.post("/feishu/events", async (c) => {
  try {
    const body = await c.req.json();
    const result = handleFeishuEventRequest(body);
    return c.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid request";
    console.error("[feishu] webhook error:", message);
    return c.json({ error: message }, 400);
  }
});

export default app;

export type AppType = typeof app;
