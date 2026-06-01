/**
 * message-agent 单文件 smoke test
 *
 * 运行:
 *   pnpm dlx tsx src/mastra/test-message-agent.ts
 *   pnpm dlx tsx src/mastra/test-message-agent.ts "今天天气怎么样？"
 */
import { mastra } from "./index";

async function main() {
  const prompt = process.argv[2] ?? "你好，请用一句话介绍你自己";

  console.log("[test] message-agent smoke test");
  console.log("[test] prompt:", prompt);

  const agent = mastra.getAgent("messageAgent");
  const result = await agent.generate(prompt);

  console.log("[test] reply:", result.text);
}

main().catch((error) => {
  console.error("[test] failed:", error);
  process.exit(1);
});
