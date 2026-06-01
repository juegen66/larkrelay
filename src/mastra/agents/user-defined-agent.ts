import { Agent } from "@mastra/core/agent";
import type { ToolsInput } from "@mastra/core/agent";

import { createToolsForCapabilityGroups } from "../capabilities";
import { deepseek_model } from "../model";
import { loadToolsForMcpServers } from "@/server/mcp";

type UserAgentConfig = {
  id: number;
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
};

export async function createUserDefinedAgent(config: UserAgentConfig) {
  const tools: ToolsInput = createToolsForCapabilityGroups(config.capabilityGroups ?? []);
  const mcpResult = await loadToolsForMcpServers(config.installedMcpServers ?? []);
  Object.assign(tools, mcpResult.tools);

  const runtimeNotes = [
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
