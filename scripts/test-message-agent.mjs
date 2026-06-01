import { spawnSync } from "node:child_process";

const args = ["dlx", "tsx", "src/mastra/test-message-agent.ts", ...process.argv.slice(2)];
const result = spawnSync("pnpm", args, { stdio: "inherit", env: process.env });

process.exit(result.status ?? 1);
