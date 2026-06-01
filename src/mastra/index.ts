import { Mastra } from "@mastra/core";

import { messageAgent } from "./agents/message-agent";
import { routerAgent } from "./agents/router-agent";

export const mastra = new Mastra({
  agents: { messageAgent, routerAgent },
});
