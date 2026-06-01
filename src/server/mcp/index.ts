import { MCPClient } from "@mastra/mcp";
import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/server/db";
import {
  agentMcpServers,
  mcpServerAuthType,
  userMcpServers,
} from "@/server/db/schema";
import { decryptCredential, encryptCredential } from "@/server/feishu/credential-crypto";

type McpServerRecord = typeof userMcpServers.$inferSelect;

type McpServerAuthType = (typeof mcpServerAuthType.enumValues)[number];

type McpServerAuthConfig =
  | { token: string; headers?: undefined }
  | { token?: undefined; headers: Record<string, string> }
  | null;

export type PublicMcpServer = {
  id: number;
  name: string;
  description: string | null;
  serverUrl: string;
  authType: McpServerAuthType;
  hasAuthConfig: boolean;
  isActive: boolean;
  lastValidatedAt: string | null;
  lastValidationStatus: "unknown" | "success" | "error";
  lastValidationError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type McpServerInput = {
  name: string;
  description?: string;
  serverUrl: string;
  authType: McpServerAuthType;
  bearerToken?: string;
  customHeaders?: Record<string, string>;
};

export type McpServerValidationResult = {
  ok: boolean;
  serverId?: number;
  toolCount: number;
  toolNames: string[];
  errors: string[];
};

function toIsoString(value: Date | null) {
  return value?.toISOString() ?? null;
}

export function toPublicMcpServer(server: McpServerRecord): PublicMcpServer {
  return {
    id: server.id,
    name: server.name,
    description: server.description,
    serverUrl: server.serverUrl,
    authType: server.authType,
    hasAuthConfig: Boolean(server.encryptedAuthConfig),
    isActive: server.isActive,
    lastValidatedAt: toIsoString(server.lastValidatedAt),
    lastValidationStatus: server.lastValidationStatus,
    lastValidationError: server.lastValidationError,
    createdAt: server.createdAt.toISOString(),
    updatedAt: server.updatedAt.toISOString(),
  };
}

function sanitizeHeaders(headers: Record<string, string> | undefined) {
  if (!headers) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(headers)
      .map(([key, value]) => [key.trim(), value.trim()] as const)
      .filter(([key, value]) => key.length > 0 && value.length > 0),
  );
}

function serializeAuthConfig(input: McpServerInput) {
  if (input.authType === "none") {
    return null;
  }

  if (input.authType === "bearer_token") {
    return input.bearerToken?.trim()
      ? { token: input.bearerToken.trim() }
      : null;
  }

  const headers = sanitizeHeaders(input.customHeaders);
  return Object.keys(headers).length > 0 ? { headers } : null;
}

function encryptAuthConfig(config: McpServerAuthConfig) {
  if (!config) {
    return null;
  }

  return encryptCredential(JSON.stringify(config));
}

function decryptAuthConfig(value: string | null): McpServerAuthConfig {
  if (!value) {
    return null;
  }

  const parsed = JSON.parse(decryptCredential(value)) as McpServerAuthConfig;
  return parsed;
}

function getServerKey(serverId: number) {
  return `mcp_${serverId}`;
}

function buildRequestHeaders(server: McpServerRecord) {
  const config = decryptAuthConfig(server.encryptedAuthConfig);
  const headers = new Headers();

  if (!config) {
    return headers;
  }

  if ("token" in config && config.token) {
    headers.set("Authorization", `Bearer ${config.token}`);
  }

  if ("headers" in config && config.headers) {
    Object.entries(config.headers).forEach(([key, value]) => {
      headers.set(key, value);
    });
  }

  return headers;
}

function createMcpClient(server: McpServerRecord) {
  const headers = buildRequestHeaders(server);
  const hasHeaders = Array.from(headers.keys()).length > 0;
  const requestInit = hasHeaders ? { headers } : undefined;

  return new MCPClient({
    id: `user-mcp-server-${server.id}-${server.updatedAt.getTime()}`,
    servers: {
      [getServerKey(server.id)]: {
        url: new URL(server.serverUrl),
        requestInit,
        eventSourceInit: requestInit ? { fetch: (url, init) => fetch(url, { ...init, headers }) } : undefined,
      },
    },
    timeout: 15000,
  });
}

async function listToolsFromServer(server: McpServerRecord) {
  const client = createMcpClient(server);
  const serverKey = getServerKey(server.id);

  try {
    const { toolsets, errors } = await client.listToolsetsWithErrors();
    const serverError = errors[serverKey];

    if (serverError) {
      throw new Error(serverError);
    }

    const tools = toolsets[serverKey] ?? {};
    const toolNames = Object.keys(tools).sort();
    return { tools, toolNames };
  } finally {
    await client.disconnect();
  }
}

async function updateValidationStatus(
  clerkId: string,
  serverId: number,
  result: Pick<McpServerValidationResult, "ok" | "errors">,
) {
  await db
    .update(userMcpServers)
    .set({
      lastValidatedAt: sql`now()`,
      lastValidationStatus: result.ok ? "success" : "error",
      lastValidationError: result.errors[0] ?? null,
      updatedAt: sql`now()`,
    })
    .where(and(eq(userMcpServers.id, serverId), eq(userMcpServers.clerkId, clerkId)));
}

export async function listUserMcpServers(clerkId: string) {
  const rows = await db
    .select()
    .from(userMcpServers)
    .where(and(eq(userMcpServers.clerkId, clerkId), eq(userMcpServers.isActive, true)))
    .orderBy(userMcpServers.id);

  return rows.map(toPublicMcpServer);
}

export async function getUserMcpServer(clerkId: string, id: number) {
  const [server] = await db
    .select()
    .from(userMcpServers)
    .where(
      and(
        eq(userMcpServers.id, id),
        eq(userMcpServers.clerkId, clerkId),
        eq(userMcpServers.isActive, true),
      ),
    )
    .limit(1);

  return server ?? null;
}

export async function createUserMcpServer(clerkId: string, input: McpServerInput) {
  const [server] = await db
    .insert(userMcpServers)
    .values({
      clerkId,
      name: input.name,
      description: input.description?.trim() || null,
      serverUrl: input.serverUrl,
      authType: input.authType,
      encryptedAuthConfig: encryptAuthConfig(serializeAuthConfig(input)),
      lastValidationStatus: "unknown",
      lastValidationError: null,
    })
    .returning();

  if (!server) {
    throw new Error("create mcp server failed");
  }

  return server;
}

export async function updateUserMcpServer(
  clerkId: string,
  id: number,
  input: McpServerInput,
) {
  const [server] = await db
    .update(userMcpServers)
    .set({
      name: input.name,
      description: input.description?.trim() || null,
      serverUrl: input.serverUrl,
      authType: input.authType,
      encryptedAuthConfig: encryptAuthConfig(serializeAuthConfig(input)),
      lastValidationStatus: "unknown",
      lastValidationError: null,
      lastValidatedAt: null,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(userMcpServers.id, id),
        eq(userMcpServers.clerkId, clerkId),
        eq(userMcpServers.isActive, true),
      ),
    )
    .returning();

  return server ?? null;
}

export async function deleteUserMcpServer(clerkId: string, id: number) {
  await db
    .update(userMcpServers)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(and(eq(userMcpServers.id, id), eq(userMcpServers.clerkId, clerkId)));

  await db
    .update(agentMcpServers)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(and(eq(agentMcpServers.mcpServerId, id), eq(agentMcpServers.clerkId, clerkId)));
}

export async function validateUserMcpServer(clerkId: string, id: number) {
  const server = await getUserMcpServer(clerkId, id);
  if (!server) {
    throw new Error("mcp server not found");
  }

  try {
    const { toolNames } = await listToolsFromServer(server);
    const result: McpServerValidationResult = {
      ok: true,
      serverId: server.id,
      toolCount: toolNames.length,
      toolNames,
      errors: [],
    };
    await updateValidationStatus(clerkId, id, result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "MCP validation failed";
    const result: McpServerValidationResult = {
      ok: false,
      serverId: server.id,
      toolCount: 0,
      toolNames: [],
      errors: [message],
    };
    await updateValidationStatus(clerkId, id, result);
    return result;
  }
}

export async function listInstalledMcpServerIdsByAgent(clerkId: string) {
  const rows = await db
    .select({
      agentId: agentMcpServers.agentId,
      mcpServerId: agentMcpServers.mcpServerId,
    })
    .from(agentMcpServers)
    .where(and(eq(agentMcpServers.clerkId, clerkId), eq(agentMcpServers.isActive, true)));

  return rows.reduce<Record<number, number[]>>((acc, row) => {
    acc[row.agentId] ??= [];
    acc[row.agentId]?.push(row.mcpServerId);
    return acc;
  }, {});
}

export async function listAgentIdsByMcpServer(clerkId: string) {
  const rows = await db
    .select({
      agentId: agentMcpServers.agentId,
      mcpServerId: agentMcpServers.mcpServerId,
    })
    .from(agentMcpServers)
    .where(and(eq(agentMcpServers.clerkId, clerkId), eq(agentMcpServers.isActive, true)));

  return rows.reduce<Record<number, number[]>>((acc, row) => {
    acc[row.mcpServerId] ??= [];
    acc[row.mcpServerId]?.push(row.agentId);
    return acc;
  }, {});
}

export type PublicMcpServerWithAgents = PublicMcpServer & {
  linkedAgentIds: number[];
};

export async function listUserMcpServersWithAgentLinks(clerkId: string) {
  const servers = await listUserMcpServers(clerkId);
  const agentIdsByMcpServer = await listAgentIdsByMcpServer(clerkId);

  return servers.map((server) => ({
    ...server,
    linkedAgentIds: agentIdsByMcpServer[server.id] ?? [],
  }));
}

export async function syncMcpServerAgentLinks(
  clerkId: string,
  mcpServerId: number,
  agentIds: number[],
) {
  const [server] = await db
    .select({ id: userMcpServers.id })
    .from(userMcpServers)
    .where(
      and(
        eq(userMcpServers.clerkId, clerkId),
        eq(userMcpServers.id, mcpServerId),
        eq(userMcpServers.isActive, true),
      ),
    )
    .limit(1);

  if (!server) {
    throw new Error("mcp server not found");
  }

  const installedByAgent = await listInstalledMcpServerIdsByAgent(clerkId);
  const targetAgentIds = new Set(agentIds);
  const affectedAgentIds = new Set<number>([
    ...agentIds,
    ...Object.entries(installedByAgent)
      .filter(([, mcpIds]) => mcpIds.includes(mcpServerId))
      .map(([agentId]) => Number(agentId)),
  ]);

  for (const agentId of affectedAgentIds) {
    const currentIds = installedByAgent[agentId] ?? [];
    const shouldHave = targetAgentIds.has(agentId);
    const has = currentIds.includes(mcpServerId);

    if (shouldHave && !has) {
      await replaceAgentMcpServers(clerkId, agentId, [...currentIds, mcpServerId]);
      continue;
    }

    if (!shouldHave && has) {
      await replaceAgentMcpServers(
        clerkId,
        agentId,
        currentIds.filter((id) => id !== mcpServerId),
      );
    }
  }
}

export async function replaceAgentMcpServers(
  clerkId: string,
  agentId: number,
  mcpServerIds: number[],
) {
  await db
    .update(agentMcpServers)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(and(eq(agentMcpServers.clerkId, clerkId), eq(agentMcpServers.agentId, agentId)));

  if (mcpServerIds.length === 0) {
    return;
  }

  const existingServers = await db
    .select({ id: userMcpServers.id })
    .from(userMcpServers)
    .where(
      and(
        eq(userMcpServers.clerkId, clerkId),
        eq(userMcpServers.isActive, true),
        inArray(userMcpServers.id, mcpServerIds),
      ),
    );

  const validIds = new Set(existingServers.map((server) => server.id));

  await db
    .insert(agentMcpServers)
    .values(
      mcpServerIds
        .filter((id) => validIds.has(id))
        .map((mcpServerId) => ({
          clerkId,
          agentId,
          mcpServerId,
          isActive: true,
        })),
    )
    .onConflictDoUpdate({
      target: [agentMcpServers.agentId, agentMcpServers.mcpServerId],
      set: { isActive: true, updatedAt: sql`now()` },
    });
}

export async function getInstalledMcpServersForAgent(clerkId: string, agentId: number) {
  const rows = await db
    .select({ server: userMcpServers })
    .from(agentMcpServers)
    .innerJoin(userMcpServers, eq(agentMcpServers.mcpServerId, userMcpServers.id))
    .where(
      and(
        eq(agentMcpServers.clerkId, clerkId),
        eq(agentMcpServers.agentId, agentId),
        eq(agentMcpServers.isActive, true),
        eq(userMcpServers.isActive, true),
      ),
    )
    .orderBy(agentMcpServers.id);

  return rows.map((row) => row.server);
}

export async function loadToolsForMcpServers(servers: McpServerRecord[]) {
  const mergedTools: Record<string, unknown> = {};
  const failures: string[] = [];

  for (const server of servers) {
    try {
      const { tools } = await listToolsFromServer(server);
      Object.assign(mergedTools, tools);
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown MCP error";
      failures.push(`${server.name}: ${message}`);
      await updateValidationStatus(server.clerkId, server.id, {
        ok: false,
        errors: [message],
      });
    }
  }

  return { tools: mergedTools, failures };
}
