import { mastra } from "@/mastra";

import { replyTextMessage } from "../client";
import type { FeishuMessageReceiveEvent } from "../types";

function parseTextContent(content: string) {
  try {
    const parsed = JSON.parse(content) as { text?: string };
    return parsed.text?.trim() ?? null;
  } catch {
    return null;
  }
}

function isBotMentioned(event: FeishuMessageReceiveEvent) {
  return event.message.mentions?.some(
    (mention) => mention.mentioned_type === "bot",
  );
}

export async function handleMessageReceive(event: FeishuMessageReceiveEvent) {
  const { message, sender } = event;

  if (sender.sender_type === "app") {
    return;
  }

  if (message.message_type !== "text") {
    console.info("[feishu] skip non-text message:", message.message_type);
    return;
  }

  if (message.chat_type === "group" && !isBotMentioned(event)) {
    console.info("[feishu] skip group message without bot mention");
    return;
  }

  const text = parseTextContent(message.content);
  if (!text) {
    console.info("[feishu] skip message with empty text content");
    return;
  }

  console.info("[feishu] handling message", {
    messageId: message.message_id,
    chatType: message.chat_type,
    text,
  });

  const agent = mastra.getAgent("messageAgent");
  const result = await agent.generate(text);

  console.info("[feishu] agent reply", {
    messageId: message.message_id,
    text: result.text,
  });

  await replyTextMessage(message.message_id, result.text);
}
