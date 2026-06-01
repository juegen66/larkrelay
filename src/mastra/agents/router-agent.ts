import { Agent } from "@mastra/core/agent";

import { deepseek_model } from "../model";

export const routerAgent = new Agent({
  id: "feishu-router-agent",
  name: "Feishu Router Agent",
  instructions: `
你是飞书消息路由器。你的唯一任务是根据用户消息和候选 agent 列表，选择最合适的 agent。

要求：
- 只输出 JSON，不要输出解释
- JSON 格式必须是 {"slug":"agent-slug","reason":"short reason"}
- slug 必须来自候选列表
- 如果没有明显匹配，选择最通用的候选
`,
  model: deepseek_model,
});
