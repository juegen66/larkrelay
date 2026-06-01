import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { auth } from "@clerk/nextjs/server";
import { RequestContext } from "@mastra/core/request-context";
import { createTextStreamResponse } from "ai";
import type { UIMessage } from "ai";
import { z } from "zod";

import {
  getPublicCapabilityGroups,
  isCapabilityGroupKey,
} from "@/mastra/capabilities";
import { db } from "@/server/db";
import {
  agentCapabilityGroups,
  agentMcpServers,
  agentRoutes,
  userAgents,
} from "@/server/db/schema";
import {
  listAgentIdsByCapabilityGroup,
  syncCapabilityGroupAgentLinks,
} from "@/server/agents/capability-links";
import {
  isAgentReferenceValidationError,
  validateAgentReferences,
} from "@/server/agents/agent-references";
import { resolveFeishuAgentRoute } from "@/server/agents/feishu-agent-router";
import {
  getStoredFeishuCredentialByClerkId,
  toPublicFeishuCredential,
  upsertFeishuCredential,
} from "@/server/feishu/credentials";
import { clearTenantAccessToken } from "@/server/feishu/client";
import { handleFeishuEventRequest } from "@/server/feishu/events";
import {
  buildFeishuOauthAuthorizeUrl,
  createFeishuOauthState,
  disconnectFeishuUserToken,
  getStoredFeishuUserToken,
  saveFeishuOauthCode,
  toPublicFeishuUserToken,
  verifyFeishuOauthState,
} from "@/server/feishu/oauth";
import {
  createUserMcpServer,
  deleteUserMcpServer,
  listInstalledMcpServerIdsByAgent,
  listUserMcpServers,
  listUserMcpServersWithAgentLinks,
  replaceAgentMcpServers,
  syncMcpServerAgentLinks,
  updateUserMcpServer,
  validateUserMcpServer,
} from "@/server/mcp";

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
  capabilityGroups: z
    .array(z.string().trim())
    .default([])
    .transform((groups) => [...new Set(groups)])
    .refine(
      (groups) => groups.every(isCapabilityGroupKey),
      "包含不支持的能力组",
    ),
  installedMcpServerIds: z
    .array(z.number().int().positive())
    .default([])
    .transform((ids) => [...new Set(ids)]),
  routes: z.array(agentRouteInputSchema).default([]),
});

const mcpCustomHeadersSchema = z.record(z.string(), z.string()).default({});

const chatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>()).min(1),
});

const resourceAgentLinksSchema = z.object({
  agentIds: z
    .array(z.number().int().positive())
    .default([])
    .transform((ids) => [...new Set(ids)]),
});

function toAgentSummaryList(agents: Awaited<ReturnType<typeof listUserAgents>>) {
  return agents.map((agent) => ({
    id: agent.id,
    slug: agent.slug,
    name: agent.name,
  }));
}

async function getMcpServersPayload(clerkId: string) {
  const agents = await listUserAgents(clerkId);
  return {
    mcpServers: await listUserMcpServersWithAgentLinks(clerkId),
    agents: toAgentSummaryList(agents),
  };
}

const mcpServerInputSchema = z
  .object({
    name: z.string().trim().min(1, "MCP 名称不能为空").max(80),
    description: z.string().trim().max(240).optional(),
    serverUrl: z.url("MCP URL 不合法"),
    authType: z.enum(["none", "bearer_token", "custom_headers"]),
    bearerToken: z.string().trim().optional(),
    customHeaders: mcpCustomHeadersSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.authType === "bearer_token" && !input.bearerToken?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Bearer Token 不能为空",
        path: ["bearerToken"],
      });
    }

    if (
      input.authType === "custom_headers" &&
      Object.keys(input.customHeaders ?? {}).length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "至少填写一个 Header",
        path: ["customHeaders"],
      });
    }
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

function getMessageText(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

function getLatestUserMessageText(messages: UIMessage[]) {
  const latestUserMessage = [...messages]
    .reverse()
    .find((message) => message.role === "user");

  return latestUserMessage ? getMessageText(latestUserMessage) : "";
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

  const capabilityGroups = await db
    .select()
    .from(agentCapabilityGroups)
    .where(
      and(
        eq(agentCapabilityGroups.clerkId, clerkId),
        eq(agentCapabilityGroups.isActive, true),
      ),
    )
    .orderBy(agentCapabilityGroups.id);

  const installedMcpServerIdsByAgent = await listInstalledMcpServerIdsByAgent(clerkId);

  return agents.map((agent) => ({
    ...agent,
    routes: routes.filter((route) => route.agentId === agent.id),
    capabilityGroups: capabilityGroups
      .filter((group) => group.agentId === agent.id)
      .map((group) => group.groupKey),
    installedMcpServerIds: installedMcpServerIdsByAgent[agent.id] ?? [],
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

async function replaceAgentCapabilityGroups(
  clerkId: string,
  agentId: number,
  capabilityGroups: string[],
) {
  await db
    .update(agentCapabilityGroups)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(
      and(
        eq(agentCapabilityGroups.clerkId, clerkId),
        eq(agentCapabilityGroups.agentId, agentId),
      ),
    );

  if (capabilityGroups.length === 0) {
    return;
  }

  await db
    .insert(agentCapabilityGroups)
    .values(
      capabilityGroups.map((groupKey) => ({
        clerkId,
        agentId,
        groupKey,
        isActive: true,
      })),
    )
    .onConflictDoUpdate({
      target: [
        agentCapabilityGroups.agentId,
        agentCapabilityGroups.groupKey,
      ],
      set: { isActive: true, updatedAt: sql`now()` },
    });
}

function getRequestOrigin(c: Context) {
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (configuredOrigin) {
    return configuredOrigin.replace(/\/$/, "");
  }

  const forwardedProto = c.req.header("x-forwarded-proto") ?? "http";
  const forwardedHost = c.req.header("x-forwarded-host");
  const host = forwardedHost ?? c.req.header("host");

  if (!host) {
    throw new Error("request host is missing");
  }

  return `${forwardedProto}://${host}`;
}

function getFeishuOauthRedirectUri(c: Context) {
  const configuredRedirectUri = process.env.FEISHU_OAUTH_REDIRECT_URI;
  if (configuredRedirectUri) {
    return configuredRedirectUri;
  }

  return `${getRequestOrigin(c)}/api/feishu/oauth/callback`;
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

app.post("/chat", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const body = chatRequestSchema.parse(await c.req.json());
    const text = getLatestUserMessageText(body.messages);

    if (!text) {
      return c.json({ error: "消息不能为空" }, 400);
    }

    const route = await resolveFeishuAgentRoute({
      clerkId,
      chatId: "web-sidebar",
      text,
    });
    const stream = await route.agent.stream(route.inputText, {
      requestContext: new RequestContext([
        ["clerkId", clerkId],
        ["source", "web-sidebar"],
        ["feishuChatId", "web-sidebar"],
      ]),
    });

    return createTextStreamResponse({
      textStream: stream.textStream as unknown as ReadableStream<string>,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "chat failed";
    const status = message === "unauthorized" ? 401 : 500;

    if (status === 500) {
      console.error("[chat] failed to run agent:", message);
    }

    return c.json(
      {
        error:
          status === 401
            ? "请先登录"
            : "Agent 对话失败，请稍后重试",
      },
      status,
    );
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

app.get("/feishu/oauth/status", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const token = await getStoredFeishuUserToken(clerkId);
    return c.json(toPublicFeishuUserToken(token));
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json(
      { error: status === 401 ? "请先登录" : "读取飞书授权状态失败" },
      status,
    );
  }
});

app.get("/feishu/oauth/start", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const state = createFeishuOauthState(clerkId);
    const redirectUri = getFeishuOauthRedirectUri(c);
    const url = await buildFeishuOauthAuthorizeUrl({
      clerkId,
      redirectUri,
      state,
    });

    return c.redirect(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "OAuth start failed";
    const status = message === "unauthorized" ? 401 : 400;
    return c.json(
      {
        error:
          message === "Feishu app credentials not configured"
            ? "请先绑定飞书应用"
            : status === 401
              ? "请先登录"
              : message,
      },
      status,
    );
  }
});

app.get("/feishu/oauth/callback", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const code = c.req.query("code");
    const state = c.req.query("state");

    if (!code) {
      throw new Error("missing oauth code");
    }

    if (!verifyFeishuOauthState(state, clerkId)) {
      throw new Error("invalid oauth state");
    }

    await saveFeishuOauthCode({
      clerkId,
      code,
      redirectUri: getFeishuOauthRedirectUri(c),
    });

    return c.redirect(`${getRequestOrigin(c)}/feishu?feishu_oauth=success`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "OAuth failed";
    console.error("[feishu] oauth callback failed:", message);
    return c.redirect(
      `${getRequestOrigin(c)}/feishu?feishu_oauth=error`,
    );
  }
});

app.delete("/feishu/oauth", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    await disconnectFeishuUserToken(clerkId);
    return c.json({ connected: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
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
    return c.json({
      agents: await listUserAgents(clerkId),
      capabilityGroups: getPublicCapabilityGroups(),
      mcpServers: await listUserMcpServers(clerkId),
    });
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
    await validateAgentReferences({
      clerkId,
      currentSlug: body.slug,
      instructions: body.instructions,
    });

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
    await replaceAgentCapabilityGroups(
      clerkId,
      agent.id,
      body.capabilityGroups,
    );
    await replaceAgentMcpServers(clerkId, agent.id, body.installedMcpServerIds);

    return c.json(
      {
        agents: await listUserAgents(clerkId),
        capabilityGroups: getPublicCapabilityGroups(),
        mcpServers: await listUserMcpServers(clerkId),
      },
      201,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    if (isAgentReferenceValidationError(error)) {
      return c.json({ error: error.message }, 400);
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
    await validateAgentReferences({
      clerkId,
      currentAgentId: id,
      currentSlug: body.slug,
      instructions: body.instructions,
    });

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
    await replaceAgentCapabilityGroups(
      clerkId,
      agent.id,
      body.capabilityGroups,
    );
    await replaceAgentMcpServers(clerkId, agent.id, body.installedMcpServerIds);

    return c.json({
      agents: await listUserAgents(clerkId),
      capabilityGroups: getPublicCapabilityGroups(),
      mcpServers: await listUserMcpServers(clerkId),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    if (isAgentReferenceValidationError(error)) {
      return c.json({ error: error.message }, 400);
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
    await db
      .update(agentCapabilityGroups)
      .set({ isActive: false, updatedAt: sql`now()` })
      .where(
        and(
          eq(agentCapabilityGroups.agentId, id),
          eq(agentCapabilityGroups.clerkId, clerkId),
        ),
      );
    await db
      .update(agentMcpServers)
      .set({ isActive: false, updatedAt: sql`now()` })
      .where(and(eq(agentMcpServers.agentId, id), eq(agentMcpServers.clerkId, clerkId)));

    return c.json({
      agents: await listUserAgents(clerkId),
      capabilityGroups: getPublicCapabilityGroups(),
      mcpServers: await listUserMcpServers(clerkId),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "delete failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.get("/mcp/servers", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    return c.json(await getMcpServersPayload(clerkId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.put("/mcp/servers/:id/agents", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    const body = resourceAgentLinksSchema.parse(await c.req.json());
    await syncMcpServerAgentLinks(clerkId, id, body.agentIds);

    return c.json(await getMcpServersPayload(clerkId));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "update failed";
    const status =
      message === "unauthorized"
        ? 401
        : message === "mcp server not found"
          ? 404
          : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.get("/feishu/capability-links", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const agents = await listUserAgents(clerkId);
    const feishuDocsAgentIds = await listAgentIdsByCapabilityGroup(
      clerkId,
      "feishu_docs",
    );

    return c.json({
      agents: toAgentSummaryList(agents),
      feishuDocsAgentIds,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unauthorized";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.put("/feishu/capability-links", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const body = resourceAgentLinksSchema.parse(await c.req.json());
    await syncCapabilityGroupAgentLinks(clerkId, "feishu_docs", body.agentIds);

    const agents = await listUserAgents(clerkId);
    const feishuDocsAgentIds = await listAgentIdsByCapabilityGroup(
      clerkId,
      "feishu_docs",
    );

    return c.json({
      agents: toAgentSummaryList(agents),
      feishuDocsAgentIds,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "update failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.post("/mcp/servers", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const body = mcpServerInputSchema.parse(await c.req.json());
    await createUserMcpServer(clerkId, body);

    return c.json(await getMcpServersPayload(clerkId), 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "create failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.put("/mcp/servers/:id", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    const body = mcpServerInputSchema.parse(await c.req.json());
    const server = await updateUserMcpServer(clerkId, id, body);

    if (!server) {
      return c.json({ error: "mcp server not found" }, 404);
    }

    return c.json(await getMcpServersPayload(clerkId));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: error.issues[0]?.message ?? "invalid input" }, 400);
    }

    const message = error instanceof Error ? error.message : "update failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.delete("/mcp/servers/:id", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    await deleteUserMcpServer(clerkId, id);

    return c.json(await getMcpServersPayload(clerkId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "delete failed";
    const status = message === "unauthorized" ? 401 : 500;
    return c.json({ error: status === 401 ? "请先登录" : message }, status);
  }
});

app.post("/mcp/servers/:id/validate", async (c) => {
  try {
    const clerkId = await getSignedInUserId();
    const id = parseNumericId(c.req.param("id"));
    const result = await validateUserMcpServer(clerkId, id);

    return c.json({
      validation: result,
      ...(await getMcpServersPayload(clerkId)),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "validate failed";
    const status =
      message === "unauthorized" ? 401 : message === "mcp server not found" ? 404 : 500;
    return c.json(
      {
        error:
          status === 401
            ? "请先登录"
            : status === 404
              ? "MCP 连接不存在"
              : message,
      },
      status,
    );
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
