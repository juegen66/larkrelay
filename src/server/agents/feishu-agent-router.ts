import { and, eq } from "drizzle-orm";
import type { AgentExecutionOptionsBase } from "@mastra/core/agent";
import type { MastraModelOutput } from "@mastra/core/stream";

import { mastra } from "@/mastra";
import { createUserDefinedAgent } from "@/mastra/agents/user-defined-agent";
import { db } from "@/server/db";
import {
  agentCapabilityGroups,
  agentRoutes,
  userAgents,
} from "@/server/db/schema";
import { getInstalledMcpServersForAgent } from "@/server/mcp";

type RouteScopeType = "command" | "chat" | "user" | "default";

export type FeishuAgentRouteContext = {
  clerkId: string;
  chatId: string;
  userOpenId?: string;
  text: string;
};

type UserAgent = typeof userAgents.$inferSelect;

type RunnableAgent = {
  generate: (
    input: string,
    options?: AgentExecutionOptionsBase<unknown>,
  ) => Promise<{ text: string }>;
  stream: (
    input: string,
    options?: AgentExecutionOptionsBase<unknown>,
  ) => Promise<MastraModelOutput<unknown>>;
};

export type ResolvedFeishuAgent = {
  agent: RunnableAgent;
  inputText: string;
  source: "command" | "chat" | "user" | "default" | "router" | "builtin";
  userAgent?: UserAgent;
  capabilityGroups?: string[];
};

function parseCommand(text: string) {
  const normalized = text.trim();
  const agentCommand = normalized.match(/^\/agent\s+([a-zA-Z0-9_-]+)\b/i);
  const shorthandCommand = normalized.match(/^\/([a-zA-Z0-9_-]+)\b/i);
  const match = agentCommand ?? shorthandCommand;

  if (!match?.[1]) {
    return null;
  }

  return {
    slug: match[1].toLowerCase(),
    text: normalized.slice(match[0].length).trim() || normalized,
  };
}

async function findActiveAgentBySlug(clerkId: string, slug: string) {
  const [agent] = await db
    .select()
    .from(userAgents)
    .where(
      and(
        eq(userAgents.clerkId, clerkId),
        eq(userAgents.slug, slug),
        eq(userAgents.isActive, true),
      ),
    )
    .limit(1);

  return agent ?? null;
}

async function findActiveAgentByRoute(
  clerkId: string,
  scopeType: RouteScopeType,
  scopeValue: string,
) {
  const [match] = await db
    .select({ agent: userAgents })
    .from(agentRoutes)
    .innerJoin(userAgents, eq(agentRoutes.agentId, userAgents.id))
    .where(
      and(
        eq(agentRoutes.clerkId, clerkId),
        eq(agentRoutes.scopeType, scopeType),
        eq(agentRoutes.scopeValue, scopeValue),
        eq(agentRoutes.isActive, true),
        eq(userAgents.isActive, true),
      ),
    )
    .orderBy(agentRoutes.priority, agentRoutes.id)
    .limit(1);

  return match?.agent ?? null;
}

async function listActiveAgents(clerkId: string) {
  return db
    .select()
    .from(userAgents)
    .where(and(eq(userAgents.clerkId, clerkId), eq(userAgents.isActive, true)))
    .orderBy(userAgents.id);
}

async function listAgentCapabilityGroups(clerkId: string, agentId: number) {
  const rows = await db
    .select({ groupKey: agentCapabilityGroups.groupKey })
    .from(agentCapabilityGroups)
    .where(
      and(
        eq(agentCapabilityGroups.clerkId, clerkId),
        eq(agentCapabilityGroups.agentId, agentId),
        eq(agentCapabilityGroups.isActive, true),
      ),
    )
    .orderBy(agentCapabilityGroups.id);

  return rows.map((row) => row.groupKey);
}

async function toResolvedUserAgent(
  clerkId: string,
  agentConfig: UserAgent,
  inputText: string,
  source: ResolvedFeishuAgent["source"],
): Promise<ResolvedFeishuAgent> {
  const capabilityGroups = await listAgentCapabilityGroups(clerkId, agentConfig.id);
  const installedMcpServers = await getInstalledMcpServersForAgent(
    clerkId,
    agentConfig.id,
  );

  return {
    agent: await createUserDefinedAgent({
      ...agentConfig,
      capabilityGroups,
      installedMcpServers,
    }),
    inputText,
    source,
    userAgent: agentConfig,
    capabilityGroups,
  };
}

function getBuiltinAgent(inputText: string): ResolvedFeishuAgent {
  return {
    agent: mastra.getAgent("messageAgent"),
    inputText,
    source: "builtin",
  };
}

function parseRouterSelection(text: string) {
  const jsonText = text.match(/\{[\s\S]*\}/)?.[0] ?? text;

  try {
    const parsed = JSON.parse(jsonText) as { slug?: unknown };
    return typeof parsed.slug === "string" ? parsed.slug.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function routeWithRouterAgent(
  clerkId: string,
  text: string,
): Promise<UserAgent | null> {
  const candidates = await listActiveAgents(clerkId);

  if (candidates.length === 0) {
    return null;
  }

  if (candidates.length === 1) {
    return candidates[0] ?? null;
  }

  const prompt = [
    "用户消息：",
    text,
    "",
    "候选 agent：",
    ...candidates.map(
      (agent) =>
        `- slug: ${agent.slug}\n  name: ${agent.name}\n  description: ${
          agent.description ?? "无"
        }`,
    ),
  ].join("\n");

  const result = await mastra.getAgent("routerAgent").generate(prompt, {
    modelSettings: {
      temperature: 0,
    },
  });
  const selectedSlug = parseRouterSelection(result.text);

  return (
    candidates.find((agent) => agent.slug.toLowerCase() === selectedSlug) ??
    null
  );
}

export async function resolveFeishuAgentRoute(
  context: FeishuAgentRouteContext,
): Promise<ResolvedFeishuAgent> {
  const command = parseCommand(context.text);

  if (command) {
    const routeAgent =
      (await findActiveAgentByRoute(
        context.clerkId,
        "command",
        command.slug,
      )) ?? (await findActiveAgentBySlug(context.clerkId, command.slug));

    if (routeAgent) {
      return toResolvedUserAgent(
        context.clerkId,
        routeAgent,
        command.text,
        "command",
      );
    }
  }

  const chatAgent = await findActiveAgentByRoute(
    context.clerkId,
    "chat",
    context.chatId,
  );
  if (chatAgent) {
    return toResolvedUserAgent(context.clerkId, chatAgent, context.text, "chat");
  }

  if (context.userOpenId) {
    const userAgent = await findActiveAgentByRoute(
      context.clerkId,
      "user",
      context.userOpenId,
    );
    if (userAgent) {
      return toResolvedUserAgent(context.clerkId, userAgent, context.text, "user");
    }
  }

  const defaultAgent = await findActiveAgentByRoute(
    context.clerkId,
    "default",
    "default",
  );
  if (defaultAgent) {
    return toResolvedUserAgent(
      context.clerkId,
      defaultAgent,
      context.text,
      "default",
    );
  }

  const routerAgent = await routeWithRouterAgent(context.clerkId, context.text);
  if (routerAgent) {
    return toResolvedUserAgent(
      context.clerkId,
      routerAgent,
      context.text,
      "router",
    );
  }

  return getBuiltinAgent(context.text);
}
