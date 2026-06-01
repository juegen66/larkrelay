import { Agent } from "@mastra/core/agent";
import type { ToolsInput } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { createToolsForCapabilityGroups } from "../capabilities";
import { deepseek_model } from "../model";
import { parseAgentReferences } from "@/server/agents/agent-references";
import { db } from "@/server/db";
import {
  agentCapabilityGroups,
  userAgents,
} from "@/server/db/schema";
import { loadToolsForMcpServers } from "@/server/mcp";
import { getInstalledMcpServersForAgent } from "@/server/mcp";

const MAX_REFERENCED_AGENT_DEPTH = 3;

type UserAgentConfig = {
  id: number;
  clerkId: string;
  slug: string;
  name: string;
  description: string | null;
  instructions: string;
  capabilityGroups?: string[];
  installedMcpServers?: Array<{
    id: number;
    clerkId: string;
    name: string;
    description: string | null;
    serverUrl: string;
    authType: "none" | "bearer_token" | "custom_headers";
    encryptedAuthConfig: string | null;
    isActive: boolean;
    lastValidatedAt: Date | null;
    lastValidationStatus: "unknown" | "success" | "error";
    lastValidationError: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  referenceDepth?: number;
  visitedAgentIds?: number[];
};

type ReferencedAgentConfig = typeof userAgents.$inferSelect & {
  capabilityGroups: string[];
  installedMcpServers: NonNullable<UserAgentConfig["installedMcpServers"]>;
};

function createAgentToolId(agent: ReferencedAgentConfig) {
  const safeSlug = agent.slug.replace(/[^a-zA-Z0-9_]/g, "_");
  return `callAgent_${agent.id}_${safeSlug}`;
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

async function listReferencedAgents(
  config: UserAgentConfig,
): Promise<ReferencedAgentConfig[]> {
  const referencedSlugs = parseAgentReferences(config.instructions);
  if (referencedSlugs.length === 0) {
    return [];
  }

  const rows = await db
    .select()
    .from(userAgents)
    .where(
      and(
        eq(userAgents.clerkId, config.clerkId),
        eq(userAgents.isActive, true),
        inArray(userAgents.slug, referencedSlugs),
      ),
    );

  const referencedAgents = await Promise.all(
    rows.map(async (agent) => ({
      ...agent,
      capabilityGroups: await listAgentCapabilityGroups(config.clerkId, agent.id),
      installedMcpServers: await getInstalledMcpServersForAgent(
        config.clerkId,
        agent.id,
      ),
    })),
  );

  return referencedAgents;
}

async function createReferencedAgentTools(
  config: UserAgentConfig,
): Promise<ToolsInput> {
  const referenceDepth = config.referenceDepth ?? 0;
  if (referenceDepth >= MAX_REFERENCED_AGENT_DEPTH) {
    return {};
  }

  const visitedAgentIds = config.visitedAgentIds ?? [config.id];
  const referencedAgents = (await listReferencedAgents(config)).filter(
    (agent) => !visitedAgentIds.includes(agent.id),
  );

  return referencedAgents.reduce<ToolsInput>((tools, agent) => {
    const toolId = createAgentToolId(agent);
    return {
      ...tools,
      [toolId]: createTool({
        id: toolId,
        description: [
          `调用被引用的 Agent：${agent.name}（@agent:${agent.slug}）。`,
          agent.description ? `适用场景：${agent.description}` : "",
          "当当前任务需要该 Agent 的专业能力时，把明确、完整的子任务交给它执行。",
        ]
          .filter(Boolean)
          .join("\n"),
        inputSchema: z.object({
          task: z.string().min(1).max(12000).describe("交给该 Agent 执行的子任务"),
        }),
        execute: async (input, context) => {
          const childAgent = await createUserDefinedAgent({
            ...agent,
            referenceDepth: referenceDepth + 1,
            visitedAgentIds: [...visitedAgentIds, agent.id],
          });
          const result = await childAgent.generate(input.task, {
            requestContext: context.requestContext,
          });

          return {
            agentSlug: agent.slug,
            agentName: agent.name,
            text: result.text,
          };
        },
      }),
    };
  }, {});
}

export async function createUserDefinedAgent(config: UserAgentConfig): Promise<Agent> {
  const tools: ToolsInput = createToolsForCapabilityGroups(config.capabilityGroups ?? []);
  const mcpResult = await loadToolsForMcpServers(config.installedMcpServers ?? []);
  const referencedAgentTools = await createReferencedAgentTools(config);
  Object.assign(tools, mcpResult.tools);
  Object.assign(tools, referencedAgentTools);

  const runtimeNotes = [
    Object.keys(referencedAgentTools).length > 0
      ? [
          "",
          "你可以调用 instructions 中 @agent:slug 引用的 Agent 来完成子任务。",
          "只有当任务确实需要该 Agent 的专业能力时才调用；调用时传入清晰、完整、可独立执行的子任务。",
          "被引用 Agent 的输出是参考材料，最终回复仍由当前主 Agent 负责。",
        ].join("\n")
      : "",
    tools && Object.keys(tools).length > 0
      ? [
          "",
          "你可以按需调用已启用的工具完成任务。",
          "调用写入类工具前，确保用户消息已经明确表达创建或追加内容的意图。",
          "工具报错时，用中文简洁说明缺少授权、权限不足或接口失败，不要编造结果。",
        ].join("\n")
      : "",
    mcpResult.failures.length > 0
      ? [
          "",
          "以下外部 MCP 能力当前连接失败，不能假装它们成功：",
          ...mcpResult.failures.map((failure) => `- ${failure}`),
        ].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return new Agent({
    id: `user-agent-${config.id}`,
    name: config.name,
    description: config.description ?? undefined,
    instructions: [
      config.instructions,
      runtimeNotes,
    ].join("\n"),
    model: deepseek_model,
    tools,
  });
}
