import { Agent } from "@mastra/core/agent";

import { deepseek_model } from "../model";

type UserAgentConfig = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  instructions: string;
};

export function createUserDefinedAgent(config: UserAgentConfig) {
  return new Agent({
    id: `user-agent-${config.id}`,
    name: config.name,
    description: config.description ?? undefined,
    instructions: config.instructions,
    model: deepseek_model,
  });
}
