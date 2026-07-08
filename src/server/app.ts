import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { auth } from "@clerk/nextjs/server";
import { RequestContext } from "@mastra/core/request-context";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  tool,
} from "ai";
import type { UIMessage } from "ai";
import { z } from "zod";

import {
  CAPABILITY_GROUP_KEYS,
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
import {
  claimFeishuWebhookEvent,
  createOrGetFeishuWebhookEvent,
  getFeishuWebhookEvent,
  isTerminalWebhookEventStatus,
  markFeishuWebhookEventDone,
  markFeishuWebhookEventFailed,
  markFeishuWebhookEventQueued,
} from "@/server/feishu/event-inbox";
import {
  dispatchFeishuEvent,
  getFeishuEventId,
  getFeishuEventType,
  getFeishuMessageId,
  getUrlVerificationResponse,
  prepareFeishuEventRequest,
} from "@/server/feishu/events";
import {
  buildFeishuOauthAuthorizeUrl,
  createFeishuOauthState,
  disconnectFeishuUserToken,
  getStoredFeishuUserToken,
  saveFeishuOauthCode,
  toPublicFeishuUserToken,
  verifyFeishuOauthState,
} from "@/server/feishu/oauth";
import { deepseek_model } from "@/mastra/model";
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
import {
  publishFeishuEventJob,
  type QueuedFeishuEventJob,
  verifyQStashSignature,
} from "@/server/feishu/qstash";

const app = new Hono().basePath("/api");

const feishuCredentialSchema = z.object({
  appId: z.string().trim().min(1, "App ID is required"),
  appSecret: z.string().trim().min(1, "App Secret is required"),
  verificationToken: z
    .string()
    .trim()
    .min(1, "Verification Token is required"),
  encryptKey: z.string().trim().optional(),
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

const agentChangeSchema = userAgentInputSchema
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "至少提供一个要修改的字段",
  });

const mcpCustomHeadersSchema = z.record(z.string(), z.string()).default({});

const chatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>()).min(1),
});

const resourceAgentLinksSchema = z.object({
  groupKey: z
    .string()
    .trim()
    .default("feishu_docs")
    .refine(isCapabilityGroupKey, "包含不支持的能力组"),
  agentIds: z
    .array(z.number().int().positive())
    .default([])
    .transform((ids) => [...new Set(ids)]),
});

const confirmedAgentUpdateSchema = z.object({
  approved: z.boolean(),
  agentId: z.number().int().positive(),
  changes: agentChangeSchema,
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

async function getFeishuCapabilityLinksPayload(clerkId: string) {
  const agents = await listUserAgents(clerkId);
  const entries = await Promise.all(
    CAPABILITY_GROUP_KEYS.map(async (groupKey) => [
      groupKey,
      await listAgentIdsByCapabilityGroup(clerkId, groupKey),
    ] as const),
  );

  const capabilityLinks = Object.fromEntries(entries);

  return {
    agents: toAgentSummaryList(agents),
    capabilityGroups: getPublicCapabilityGroups().filter((group) =>
      group.key.startsWith("feishu_"),
    ),
    capabilityLinks,
    feishuDocsAgentIds: capabilityLinks.feishu_docs,
  };
}

async function getAgentWorkspacePayload(clerkId: string) {
  const feishuUserToken = await getStoredFeishuUserToken(clerkId);

  return {
    agents: await listUserAgents(clerkId),
    capabilityGroups: getPublicCapabilityGroups(),
    mcpServers: await listUserMcpServers(clerkId),
    feishuUserAuth: toPublicFeishuUserToken(feishuUserToken),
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

function stripAgentBuilderCommand(text: string) {
  const normalized = text.trim();
  const match = normalized.match(/^\/agent-builder\b/i);

  if (!match) {
    return null;
  }

  const inputText = normalized.slice(match[0].length).trim();
  return inputText || "请介绍你能如何帮我创建和管理 Agent。";
}

function hasAgentBuilderToolPart(message: UIMessage) {
  return message.parts.some(
    (part) =>
      part.type === "tool-listAgentWorkspace" ||
      part.type === "tool-createAgent" ||
      part.type === "tool-requestAgentChangeConfirmation" ||
      part.type === "tool-updateAgentAfterConfirmation" ||
      part.type === "tool-inspectMcpServerTools",
  );
}

function getAgentBuilderInput(messages: UIMessage[]) {
  const latestText = getLatestUserMessageText(messages);
  const strippedLatestText = stripAgentBuilderCommand(latestText);

  if (strippedLatestText !== null) {
    return strippedLatestText;
  }

  const hasBuilderHistory = messages.some(
    (message) =>
      hasAgentBuilderToolPart(message) ||
      (message.role === "user" &&
        stripAgentBuilderCommand(getMessageText(message)) !== null),
  );

  return hasBuilderHistory ? latestText : null;
}

function normalizeAgentBuilderMessages(messages: UIMessage[]) {
  return messages.map((message) => {
    if (message.role !== "user") {
      return message;
    }

    const strippedText = stripAgentBuilderCommand(getMessageText(message));
    if (strippedText === null) {
      return message;
    }

    return {
      ...message,
      parts: [{ type: "text" as const, text: strippedText }],
    };
  });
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

async function createAgentFromInput(
  clerkId: string,
  input: z.infer<typeof userAgentInputSchema>,
) {
  await validateAgentReferences({
    clerkId,
    currentSlug: input.slug,
    instructions: input.instructions,
  });

  const [agent] = await db
    .insert(userAgents)
    .values({
      clerkId,
      slug: input.slug,
      name: input.name,
      description: input.description || null,
      instructions: input.instructions,
    })
    .returning();

  if (!agent) {
    throw new Error("create failed");
  }

  await replaceAgentRoutes(clerkId, agent.id, input.routes);
  await replaceAgentCapabilityGroups(clerkId, agent.id, input.capabilityGroups);
  await replaceAgentMcpServers(clerkId, agent.id, input.installedMcpServerIds);

  return agent;
}

async function getAgentConfigById(clerkId: string, agentId: number) {
  const agents = await listUserAgents(clerkId);
  const agent = agents.find((entry) => entry.id === agentId);

  if (!agent) {
    throw new Error("agent not found");
  }

  return userAgentInputSchema.parse({
    slug: agent.slug,
    name: agent.name,
    description: agent.description ?? undefined,
    instructions: agent.instructions,
    capabilityGroups: agent.capabilityGroups,
    installedMcpServerIds: agent.installedMcpServerIds,
    routes: agent.routes.map((route) => ({
      scopeType: route.scopeType,
      scopeValue: route.scopeValue,
      priority: route.priority,
    })),
  });
}

function mergeAgentChanges(
  current: z.infer<typeof userAgentInputSchema>,
  changes: z.infer<typeof agentChangeSchema>,
): z.infer<typeof userAgentInputSchema> {
  return userAgentInputSchema.parse({
    slug: changes.slug ?? current.slug,
    name: changes.name ?? current.name,
    description:
      changes.description !== undefined
        ? changes.description
        : current.description,
    instructions: changes.instructions ?? current.instructions,
    capabilityGroups: changes.capabilityGroups ?? current.capabilityGroups,
    installedMcpServerIds:
      changes.installedMcpServerIds ?? current.installedMcpServerIds,
    routes: changes.routes ?? current.routes,
  });
}

async function updateAgentFromInput(
  clerkId: string,
  agentId: number,
  input: z.infer<typeof userAgentInputSchema>,
) {
  await validateAgentReferences({
    clerkId,
    currentAgentId: agentId,
    currentSlug: input.slug,
    instructions: input.instructions,
  });

  const [agent] = await db
    .update(userAgents)
    .set({
      slug: input.slug,
      name: input.name,
      description: input.description || null,
      instructions: input.instructions,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(userAgents.id, agentId),
        eq(userAgents.clerkId, clerkId),
        eq(userAgents.isActive, true),
      ),
    )
    .returning();

  if (!agent) {
    throw new Error("agent not found");
  }

  await replaceAgentRoutes(clerkId, agent.id, input.routes);
  await replaceAgentCapabilityGroups(clerkId, agent.id, input.capabilityGroups);
  await replaceAgentMcpServers(clerkId, agent.id, input.installedMcpServerIds);

  return agent;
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

function createAgentBuilderTools(clerkId: string) {
  return {
    listAgentWorkspace: tool({
      description:
        "读取当前用户的 Agent 工作区，包括已有 Agent、能力组、MCP 连接和飞书用户授权状态。用于回答用户当前有什么 Agent、MCP 或飞书能力。",
      inputSchema: z.object({}),
      execute: async () => getAgentWorkspacePayload(clerkId),
    }),
    createAgent: tool({
      description:
        "创建一个新的 Agent。只有当用户明确表达要创建 Agent，并且 slug、名称、指令和能力配置已经足够明确时才能调用。创建操作可以直接执行。",
      inputSchema: userAgentInputSchema,
      execute: async (input) => {
        const agent = await createAgentFromInput(clerkId, input);
        return {
          createdAgent: agent,
          workspace: await getAgentWorkspacePayload(clerkId),
        };
      },
    }),
    requestAgentChangeConfirmation: tool({
      description:
        "请求用户确认对已有 Agent 的修改。修改已有 Agent、调整 MCP 绑定或飞书能力绑定前必须先调用这个客户端确认工具，不要直接写入。只需传入将要变更的字段（changes），不要重复输出完整 instructions。",
      inputSchema: z.object({
        summary: z.string().min(1).describe("用中文概括即将修改什么"),
        agentId: z.number().int().positive().describe("要修改的 Agent ID"),
        changes: agentChangeSchema.describe(
          "确认后将合并进现有配置的增量变更，例如仅 { installedMcpServerIds: [1,2] } 或 { capabilityGroups: [\"feishu_docs\", \"feishu_base\"] }",
        ),
      }),
    }),
    updateAgentAfterConfirmation: tool({
      description:
        "在用户已经通过确认卡片明确同意后，将增量变更合并进已有 Agent 配置。若确认结果不是 approved=true，必须拒绝执行。",
      inputSchema: confirmedAgentUpdateSchema,
      execute: async (input) => {
        if (!input.approved) {
          return { updated: false, reason: "用户未确认，未修改 Agent。" };
        }

        const current = await getAgentConfigById(clerkId, input.agentId);
        const merged = mergeAgentChanges(current, input.changes);
        const agent = await updateAgentFromInput(
          clerkId,
          input.agentId,
          merged,
        );

        return {
          updated: true,
          updatedAgent: agent,
          workspace: await getAgentWorkspacePayload(clerkId),
        };
      },
    }),
    inspectMcpServerTools: tool({
      description:
        "检查某个 MCP 连接当前暴露了哪些工具。需要用户指定 MCP server id，或先调用 listAgentWorkspace 找到候选 MCP。",
      inputSchema: z.object({
        mcpServerId: z.number().int().positive().describe("MCP server ID"),
      }),
      execute: async (input) => validateUserMcpServer(clerkId, input.mcpServerId),
    }),
  };
}

async function createAgentBuilderChatResponse(
  clerkId: string,
  messages: UIMessage[],
) {
  const tools = createAgentBuilderTools(clerkId);
  const modelMessages = await convertToModelMessages(messages, {
    tools,
    ignoreIncompleteToolCalls: true,
  });

  const result = streamText({
    model: deepseek_model,
    system: [
      "你是 Agent Builder，一个专门帮助用户创建、检查和调整 Agent 的管理型助手。",
      "你必须用中文简洁沟通。",
      "你可以读取当前 workspace，解释已有 Agent、MCP、飞书能力，并帮助用户组装新 Agent。",
      "创建新 Agent：当用户明确要求创建且信息足够时，可以直接调用 createAgent。",
      "修改已有 Agent、调整 MCP 绑定或调整飞书能力绑定：必须先调用 requestAgentChangeConfirmation，让用户在前端确认；确认后才调用 updateAgentAfterConfirmation。",
      "修改已有 Agent 时，requestAgentChangeConfirmation 和 updateAgentAfterConfirmation 只传 changes 里的变更字段，不要重复输出完整 instructions。",
      "绑定飞书能力：changes 里设置 capabilityGroups，例如飞书文档是 [\"feishu_docs\"]，飞书多维表格是 [\"feishu_base\"]。绑定 MCP：changes 里设置 installedMcpServerIds，值为 MCP server 的数字 id。",
      "多 Agent 编排：在 instructions 中写入 @agent:slug 可让该 Agent 在运行时将子任务委派给另一个已存在的 Agent（会自动挂成子 Agent 工具）。",
      "写入 @agent:slug 前必须先 listAgentWorkspace 确认目标 slug 存在；不能引用自己，不能形成循环引用。",
      "当用户希望「A 在需要时调用 B」时，在 A 的 instructions 里加入 @agent:B的slug，并说明何时委派。",
      "不要删除 Agent；如果用户要求删除，提示去 /agents 页面手动处理。",
      "slug 必须是 2-40 位小写字母、数字、下划线或中划线。若用户没给 slug，请根据名称生成一个可读 slug。",
      "instructions 至少 10 个字符，并应包含角色、边界、输出风格和工具使用策略。",
      "飞书文档能力的 capabilityGroups key 是 feishu_docs。只有当用户需要搜索、读取、创建或追加飞书文档时才绑定。",
      "飞书多维表格能力的 capabilityGroups key 是 feishu_base。只有当用户需要搜索 Base、读取表/字段/记录，或创建/更新多维表格记录时才绑定。",
      "如果需要了解 MCP 的具体工具名，先调用 inspectMcpServerTools。",
    ].join("\n"),
    messages: modelMessages,
    tools,
    stopWhen: stepCountIs(6),
  });

  return result.toUIMessageStreamResponse();
}

async function createMastraTextUIResponse(
  route: Awaited<ReturnType<typeof resolveFeishuAgentRoute>>,
  clerkId: string,
) {
  const mastraStream = await route.agent.stream(route.inputText, {
    requestContext: new RequestContext([
      ["clerkId", clerkId],
      ["source", "web-sidebar"],
      ["feishuChatId", "web-sidebar"],
    ]),
  });

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const textId = "mastra-text";
      writer.write({ type: "text-start", id: textId });

      const reader = (
        mastraStream.textStream as unknown as ReadableStream<string>
      ).getReader();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          if (value) {
            writer.write({ type: "text-delta", id: textId, delta: value });
          }
        }
      } finally {
        reader.releaseLock();
      }

      writer.write({ type: "text-end", id: textId });
    },
  });

  return createUIMessageStreamResponse({ stream });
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

    const builderInput = getAgentBuilderInput(body.messages);
    if (builderInput !== null) {
      return createAgentBuilderChatResponse(
        clerkId,
        normalizeAgentBuilderMessages(body.messages),
      );
    }

    const route = await resolveFeishuAgentRoute({
      clerkId,
      chatId: "web-sidebar",
      text,
    });

    return createMastraTextUIResponse(route, clerkId);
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
    const credential = await upsertFeishuCredential({
      clerkId,
      appId: body.appId,
      appSecret: body.appSecret,
      verificationToken: body.verificationToken,
      encryptKey:
        body.encryptKey === undefined
          ? undefined
          : body.encryptKey.length > 0
            ? body.encryptKey
            : null,
    });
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
    return c.json(await getFeishuCapabilityLinksPayload(clerkId));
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
    if (!isCapabilityGroupKey(body.groupKey)) {
      throw new Error("unsupported capability group");
    }

    await syncCapabilityGroupAgentLinks(clerkId, body.groupKey, body.agentIds);

    return c.json(await getFeishuCapabilityLinksPayload(clerkId));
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
    const rawBody = await c.req.text();
    const body = rawBody ? JSON.parse(rawBody) : {};
    const prepared = await prepareFeishuEventRequest(body, {
      appIdHint: c.req.query("appId"),
      rawBody,
      headers: {
        timestamp: c.req.header("X-Lark-Request-Timestamp"),
        nonce: c.req.header("X-Lark-Request-Nonce"),
        signature: c.req.header("X-Lark-Signature"),
      },
    });
    const challenge = getUrlVerificationResponse(prepared);

    if (challenge) {
      return c.json(challenge);
    }

    const eventId = getFeishuEventId(prepared.payload);
    if (!eventId) {
      throw new Error("missing Feishu event id");
    }

    const eventType = getFeishuEventType(prepared.payload);
    const messageId = getFeishuMessageId(prepared.payload);
    const record = await createOrGetFeishuWebhookEvent({
      clerkId: prepared.credential.clerkId,
      appId: prepared.credential.appId,
      eventId,
      eventType,
      messageId,
      payload: rawBody || JSON.stringify(prepared.payload),
    });

    if (!record) {
      throw new Error("failed to persist Feishu webhook event");
    }

    if (
      record.status === "queued" ||
      record.status === "processing" ||
      isTerminalWebhookEventStatus(record.status)
    ) {
      return c.json({ ok: true });
    }

    const destinationUrl = `${getRequestOrigin(c)}/api/feishu/events/process`;
    await publishFeishuEventJob({
      destinationUrl,
      deduplicationId: eventId,
      body: {
        appId: prepared.credential.appId,
        clerkId: prepared.credential.clerkId,
        eventId,
        eventType,
        payload: prepared.payload,
      },
    });

    await markFeishuWebhookEventQueued(prepared.credential.appId, eventId);
    return c.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid request";
    console.error("[feishu] webhook error:", message);
    return c.json({ error: message }, 400);
  }
});

app.post("/feishu/events/process", async (c) => {
  let job: QueuedFeishuEventJob | null = null;

  try {
    const rawBody = await c.req.text();
    const signature = c.req.header("Upstash-Signature");

    if (!signature) {
      return c.json({ error: "missing QStash signature" }, 401);
    }

    await verifyQStashSignature({
      signature,
      rawBody,
      url: `${getRequestOrigin(c)}/api/feishu/events/process`,
    });

    const parsed = rawBody ? (JSON.parse(rawBody) as unknown) : null;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("invalid QStash payload");
    }

    const payload = parsed as Partial<QueuedFeishuEventJob>;
    if (
      !payload.appId ||
      !payload.clerkId ||
      !payload.eventId ||
      !payload.eventType ||
      !payload.payload
    ) {
      throw new Error("invalid Feishu event job");
    }

    job = payload as QueuedFeishuEventJob;
    const existing = await getFeishuWebhookEvent(job.appId, job.eventId);
    if (!existing) {
      throw new Error("Feishu webhook event not found");
    }

    if (isTerminalWebhookEventStatus(existing.status)) {
      return c.json({ ok: true });
    }

    const claimed = await claimFeishuWebhookEvent(job.appId, job.eventId);
    if (!claimed) {
      return c.json({ ok: true });
    }

    await dispatchFeishuEvent(job.payload, {
      appId: job.appId,
      clerkId: job.clerkId,
    });

    await markFeishuWebhookEventDone(job.appId, job.eventId);
    return c.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid request";

    if (job) {
      await markFeishuWebhookEventFailed(job.appId, job.eventId, message);
    }

    console.error("[feishu] async webhook error:", message);
    return c.json({ error: message }, 500);
  }
});

export default app;

export type AppType = typeof app;
