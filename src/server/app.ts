import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";

import { db } from "@/server/db";
import { agentRoutes, userAgents } from "@/server/db/schema";
import {
  getStoredFeishuCredentialByClerkId,
  toPublicFeishuCredential,
  upsertFeishuCredential,
} from "@/server/feishu/credentials";
import { clearTenantAccessToken } from "@/server/feishu/client";
import { handleFeishuEventRequest } from "@/server/feishu/events";

const app = new Hono().basePath("/api");

const feishuCredentialSchema = z.object({
  appId: z.string().trim().min(1, "App ID is required"),
  appSecret: z.string().trim().min(1, "App Secret is required"),
  verificationToken: z
    .string()
    .trim()
    .min(1, "Verification Token is required"),
});

const agentRouteInputSchema = z.object({
  scopeType: z.enum(["command", "chat", "user", "default"]),
  scopeValue: z.string().trim().min(1),
  priority: z.number().int().min(0).max(1000).default(100),
});

const userAgentInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,40}$/, "slug 只能包含小写字母、数字、_、-，长度 2-40"),
  name: z.string().trim().min(1, "Agent 名称不能为空").max(80),
  description: z.string().trim().max(240).optional(),
  instructions: z.string().trim().min(10, "Agent 指令至少 10 个字符"),
  routes: z.array(agentRouteInputSchema).default([]),
});

function isDuplicateFeishuAppIdError(message: string) {
  return (
    message.includes("feishu_app_credentials_app_id") ||
    message.includes("feishu_app_credentials_app_id_unique")
  );
}

async function getSignedInUserId() {
  const { userId } = await auth();

  if (!userId) {
    throw new Error("unauthorized");
  }

  return userId;
}

function parseNumericId(value: string) {
  const id = Number(value);

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("invalid id");
  }

  return id;
}

async function listUserAgents(clerkId: string) {
  const agents = await db
    .select()
    .from(userAgents)
    .where(and(eq(userAgents.clerkId, clerkId), eq(userAgents.isActive, true)))
    .orderBy(userAgents.id);

  const routes = await db
    .select()
    .from(agentRoutes)
    .where(and(eq(agentRoutes.clerkId, clerkId), eq(agentRoutes.isActive, true)))
    .orderBy(agentRoutes.priority, agentRoutes.id);

  return agents.map((agent) => ({
    ...agent,
    routes: routes.filter((route) => route.agentId === agent.id),
  }));
}

async function replaceAgentRoutes(
  clerkId: string,
  agentId: number,
  routes: z.infer<typeof agentRouteInputSchema>[],
) {
  await db
    .update(agentRoutes)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(and(eq(agentRoutes.clerkId, clerkId), eq(agentRoutes.agentId, agentId)));

  if (routes.length === 0) {
    return;
  }

  await db.insert(agentRoutes).values(
    routes.map((route) => ({
      clerkId,
      agentId,
      scopeType: route.scopeType,
      scopeValue: route.scopeType === "default" ? "default" : route.scopeValue,
      priority: route.priority,
    })),
  );
}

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

app.get("/feishu/credentials", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const credential = await getStoredFeishuCredentialByClerkId(clerkId);
    return c.json(toPublicFeishuCredential(credential));
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    if (status === 500) {
      console.error("[feishu] failed to load credentials:", message);
    }

    return c.json(
      {
        error:
          status === 401 ? "请先登录" : "读取飞书绑定状态失败，请稍后重试",
      },
      status,
    );
  }
});

app.put("/feishu/credentials", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const body = feishuCredentialSchema.parse(await c.req.json());
    const credential = await upsertFeishuCredential({ clerkId, ...body });
    clearTenantAccessToken(body.appId);

    return c.json(toPublicFeishuCredential(credential));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "save failed";
    const isDuplicateApp = isDuplicateFeishuAppIdError(message);
    const status = message === "unauthorized" ? 401 : isDuplicateApp ? 409 : 500;

    if (status === 500) {
      console.error("[feishu] failed to save credentials:", message);
    }

    return c.json(
      {
        error:
          status === 401
            ? "请先登录"
            : isDuplicateApp
              ? "这个飞书 App ID 已绑定到另一个账号"
              : "保存飞书应用配置失败，请稍后重试",
      },
      status,
    );
  }
});

app.get("/agents", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    return c.json({ agents: await listUserAgents(clerkId) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.post("/agents", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const body = userAgentInputSchema.parse(await c.req.json());
    const [agent] = await db
      .insert(userAgents)
      .values({
        clerkId,
        slug: body.slug,
        name: body.name,
        description: body.description || null,
        instructions: body.instructions,
      })
      .returning();

    if (!agent) {
      throw new Error("create failed");
    }

    await replaceAgentRoutes(clerkId, agent.id, body.routes);

    return c.json({ agents: await listUserAgents(clerkId) }, 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "create failed";
    const isDuplicateSlug = message.includes("user_agents_clerk_id_slug_idx");
    const status = message === "unauthorized" ? 401 : isDuplicateSlug ? 409 : 500;

    return c.json(
      { error: isDuplicateSlug ? "这个 Agent slug 已存在" : message },
      status,
    );
  }
});

app.put("/agents/:id", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    const body = userAgentInputSchema.parse(await c.req.json());
    const [agent] = await db
      .update(userAgents)
      .set({
        slug: body.slug,
        name: body.name,
        description: body.description || null,
        instructions: body.instructions,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(userAgents.id, id),
          eq(userAgents.clerkId, clerkId),
          eq(userAgents.isActive, true),
        ),
      )
      .returning();

    if (!agent) {
      return c.json({ error: "agent not found" }, 404);
    }

    await replaceAgentRoutes(clerkId, agent.id, body.routes);

    return c.json({ agents: await listUserAgents(clerkId) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "update failed";
    const isDuplicateSlug = message.includes("user_agents_clerk_id_slug_idx");
    const status = message === "unauthorized" ? 401 : isDuplicateSlug ? 409 : 500;

    return c.json(
      { error: isDuplicateSlug ? "这个 Agent slug 已存在" : message },
      status,
    );
  }
});

app.delete("/agents/:id", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    await db
      .update(userAgents)
      .set({ isActive: false, updatedAt: sql`now()` })
      .where(and(eq(userAgents.id, id), eq(userAgents.clerkId, clerkId)));
    await db
      .update(agentRoutes)
      .set({ isActive: false, updatedAt: sql`now()` })
      .where(and(eq(agentRoutes.agentId, id), eq(agentRoutes.clerkId, clerkId)));

    return c.json({ agents: await listUserAgents(clerkId) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "delete failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.post("/feishu/events", async (c) => {
  try {
    const body = await c.req.json();
    const result = await handleFeishuEventRequest(body, c.req.query("appId"));
    return c.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid request";
    console.error("[feishu] webhook error:", message);
    return c.json({ error: message }, 400);
  }
});

export default app;

export type AppType = typeof app;
