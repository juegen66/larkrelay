import { RequestContext } from "@mastra/core/request-context";

import {
  buildConversationPrompt,
  listRecentConversationMessages,
  saveConversationMessage,
} from "@/server/agents/feishu-conversation";
import { resolveFeishuAgentRoute } from "@/server/agents/feishu-agent-router";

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

function stripMentionKeys(text: string, event: FeishuMessageReceiveEvent) {
  return (
    event.message.mentions?.reduce((current, mention) => {
      if (!mention.key) {
        return current;
      }

      return current.replaceAll(mention.key, "");
    }, text) ?? text
  ).trim();
}

export async function handleMessageReceive(
  event: FeishuMessageReceiveEvent,
  appId: string,
  clerkId: string,
) {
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

  const rawText = parseTextContent(message.content);
  const text = rawText ? stripMentionKeys(rawText, event) : null;
  if (!text) {
    console.info("[feishu] skip message with empty text content");
    return;
  }

  console.info("[feishu] handling message", {
    messageId: message.message_id,
    chatType: message.chat_type,
    text,
  });

  const route = await resolveFeishuAgentRoute({
    clerkId,
    chatId: message.chat_id,
    userOpenId: sender.sender_id?.open_id,
    text,
  });
  const history = await listRecentConversationMessages({
    clerkId,
    chatId: message.chat_id,
  });
  const inputText = buildConversationPrompt({
    history,
    latestUserMessage: route.inputText,
  });

  console.info("[feishu] conversation context", {
    messageId: message.message_id,
    chatId: message.chat_id,
    historyMessageCount: history.length,
  });

  await saveConversationMessage({
    clerkId,
    appId,
    chatId: message.chat_id,
    messageId: message.message_id,
    senderOpenId: sender.sender_id?.open_id,
    role: "user",
    text,
  });

  const result = await route.agent.generate(inputText, {
    requestContext: new RequestContext([
      ["clerkId", clerkId],
      ["feishuChatId", message.chat_id],
      ["feishuMessageId", message.message_id],
      ["feishuSenderOpenId", sender.sender_id?.open_id],
    ]),
  });

  console.info("[feishu] agent reply", {
    messageId: message.message_id,
    routeSource: route.source,
    agentSlug: route.userAgent?.slug,
    text: result.text,
  });

  await replyTextMessage(appId, message.message_id, result.text);
  console.info("[feishu] sent reply", {
    messageId: message.message_id,
    chatId: message.chat_id,
    finalMessage: result.text,
  });
  await saveConversationMessage({
    clerkId,
    appId,
    chatId: message.chat_id,
    role: "assistant",
    text: result.text,
  });
}
