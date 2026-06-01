import { Agent } from "@mastra/core/agent";

import { createToolsForCapabilityGroups } from "../capabilities";
import { deepseek_model } from "../model";

type UserAgentConfig = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  instructions: string;
  capabilityGroups?: string[];
};

export function createUserDefinedAgent(config: UserAgentConfig) {
  const tools = createToolsForCapabilityGroups(config.capabilityGroups ?? []);

  return new Agent({
    id: `user-agent-${config.id}`,
    name: config.name,
    description: config.description ?? undefined,
    instructions: [
      config.instructions,
      tools && Object.keys(tools).length > 0
        ? [
            "",
            "你可以按需调用已启用的工具完成任务。",
            "调用写入类工具前，确保用户消息已经明确表达创建或追加内容的意图。",
            "工具报错时，用中文简洁说明缺少授权、权限不足或接口失败，不要编造结果。",
          ].join("\n")
        : "",
    ].join("\n"),
    model: deepseek_model,
    tools,
  });
}
