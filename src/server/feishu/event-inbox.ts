import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/server/db";
import { feishuWebhookEvents, feishuWebhookEventStatus } from "@/server/db/schema";

type FeishuWebhookEventStatus = (typeof feishuWebhookEventStatus.enumValues)[number];

export type FeishuWebhookEventRecord =
  typeof feishuWebhookEvents.$inferSelect;

type CreateFeishuWebhookEventInput = {
  clerkId: string;
  appId: string;
  eventId: string;
  eventType: string;
  messageId?: string;
  payload: string;
};

export async function getFeishuWebhookEvent(appId: string, eventId: string) {
  const [event] = await db
    .select()
    .from(feishuWebhookEvents)
    .where(
      and(
        eq(feishuWebhookEvents.appId, appId),
        eq(feishuWebhookEvents.eventId, eventId),
      ),
    )
    .limit(1);

  return event ?? null;
}

export async function createOrGetFeishuWebhookEvent(
  input: CreateFeishuWebhookEventInput,
) {
  const [created] = await db
    .insert(feishuWebhookEvents)
    .values({
      clerkId: input.clerkId,
      appId: input.appId,
      eventId: input.eventId,
      eventType: input.eventType,
      messageId: input.messageId,
      payload: input.payload,
      status: "received",
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    return created;
  }

  return getFeishuWebhookEvent(input.appId, input.eventId);
}

export async function markFeishuWebhookEventQueued(
  appId: string,
  eventId: string,
) {
  await db
    .update(feishuWebhookEvents)
    .set({
      status: "queued",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(feishuWebhookEvents.appId, appId),
        eq(feishuWebhookEvents.eventId, eventId),
      ),
    );
}

export async function claimFeishuWebhookEvent(
  appId: string,
  eventId: string,
) {
  const [event] = await db
    .update(feishuWebhookEvents)
    .set({
      status: "processing",
      attemptCount: sql`${feishuWebhookEvents.attemptCount} + 1`,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(feishuWebhookEvents.appId, appId),
        eq(feishuWebhookEvents.eventId, eventId),
        inArray(feishuWebhookEvents.status, ["queued", "failed", "received"]),
      ),
    )
    .returning();

  return event ?? null;
}

export async function markFeishuWebhookEventDone(
  appId: string,
  eventId: string,
) {
  await db
    .update(feishuWebhookEvents)
    .set({
      status: "done",
      processedAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(feishuWebhookEvents.appId, appId),
        eq(feishuWebhookEvents.eventId, eventId),
      ),
    );
}

export async function markFeishuWebhookEventFailed(
  appId: string,
  eventId: string,
  errorMessage: string,
) {
  await db
    .update(feishuWebhookEvents)
    .set({
      status: "failed",
      lastError: errorMessage,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(feishuWebhookEvents.appId, appId),
        eq(feishuWebhookEvents.eventId, eventId),
      ),
    );
}

export function isTerminalWebhookEventStatus(status: FeishuWebhookEventStatus) {
  return status === "done";
}
