import { Mastra } from "@mastra/core";

import { messageAgent } from "./agents/message-agent";

export const mastra = new Mastra({
  agents: { messageAgent },
});
