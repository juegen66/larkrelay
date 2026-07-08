import { and, desc, eq } from "drizzle-orm";

import { db } from "@/server/db";
import { feishuConversationMessages } from "@/server/db/schema";

const HISTORY_LIMIT = 6;

type ConversationMessage = {
  appId: string;
  chatId: string;
  clerkId: string;
  messageId?: string;
  role: "user" | "assistant";
  senderOpenId?: string;
  text: string;
};

function normalizeText(text: string) {
  return text.trim();
}

export async function listRecentConversationMessages(params: {
  clerkId: string;
  chatId: string;
  limit?: number;
}) {
  const rows = await db
    .select({
      role: feishuConversationMessages.role,
      text: feishuConversationMessages.text,
    })
    .from(feishuConversationMessages)
    .where(
      and(
        eq(feishuConversationMessages.clerkId, params.clerkId),
        eq(feishuConversationMessages.chatId, params.chatId),
      ),
    )
    .orderBy(desc(feishuConversationMessages.createdAt))
    .limit(params.limit ?? HISTORY_LIMIT);

  return rows.reverse();
}

export function buildConversationPrompt(params: {
  history: Array<{ role: string; text: string }>;
  latestUserMessage: string;
}) {
  const latestUserMessage = normalizeText(params.latestUserMessage);
  const history = params.history
    .map((message) => ({
      role: message.role === "assistant" ? "助手" : "用户",
      text: normalizeText(message.text),
    }))
    .filter((message) => message.text.length > 0);

  if (history.length === 0) {
    return latestUserMessage;
  }

  return [
    "以下是当前会话最近几轮记录，请结合上下文回答最后一条用户消息。",
    "",
    ...history.map((message) => `${message.role}：${message.text}`),
    `用户：${latestUserMessage}`,
    "",
    "请直接回复最后这条用户消息，不要重复抄写整段上下文。",
  ].join("\n");
}

export async function saveConversationMessage(message: ConversationMessage) {
  const text = normalizeText(message.text);
  if (!text) {
    return;
  }

  const insert = db.insert(feishuConversationMessages).values({
    clerkId: message.clerkId,
    appId: message.appId,
    chatId: message.chatId,
    messageId: message.messageId,
    senderOpenId: message.senderOpenId,
    role: message.role,
    text,
  });

  if (message.messageId) {
    await insert.onConflictDoNothing({
      target: [
        feishuConversationMessages.clerkId,
        feishuConversationMessages.messageId,
        feishuConversationMessages.role,
      ],
    });
    return;
  }

  await insert;
}
