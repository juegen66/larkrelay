import { Agent } from "@mastra/core/agent";
import { deepseek_model } from "../model";

export const messageAgent = new Agent({
  id: "message-agent",
  name: "Feishu Message Agent",
  instructions: `
你是飞书机器人助手，在群聊和私聊里回答用户问题。

要求：
- 用简洁、友好的中文回复
- 直接回答问题，不要重复用户的问题
- 如果不确定，诚实说明
- 不要编造事实
`,
  model: deepseek_model,
});
