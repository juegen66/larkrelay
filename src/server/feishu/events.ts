import { handleMessageReceive } from "./handlers/message-receive";
import {
  getFeishuCredentialByAppId,
  type FeishuAppCredential,
} from "./credentials";
import type {
  FeishuEventPayload,
  FeishuMessageReceiveEvent,
  UrlVerificationPayload,
} from "./types";

function parsePayload(raw: unknown): FeishuEventPayload {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("invalid request body");
  }

  const body = raw as Record<string, unknown>;

  if ("encrypt" in body) {
    throw new Error(
      "received encrypted payload; disable Encrypt Key in Feishu console or enable FEISHU_ENCRYPT_KEY",
    );
  }

  return body as FeishuEventPayload;
}

function assertVerificationToken(
  token: string | undefined,
  credential: FeishuAppCredential,
) {
  if (token !== credential.verificationToken) {
    throw new Error("verification token mismatch");
  }
}

function isUrlVerification(
  payload: FeishuEventPayload,
): payload is UrlVerificationPayload {
  return payload.type === "url_verification" && typeof payload.challenge === "string";
}

function isMessageReceiveEvent(
  event: FeishuEventPayload["event"],
): event is FeishuMessageReceiveEvent {
  return (
    typeof event === "object" &&
    event !== null &&
    "message" in event &&
    "sender" in event
  );
}

function getAppId(payload: FeishuEventPayload, appIdHint?: string) {
  return payload.header?.app_id ?? appIdHint;
}

async function getCredential(payload: FeishuEventPayload, appIdHint?: string) {
  const appId = getAppId(payload, appIdHint);

  if (!appId) {
    throw new Error("missing Feishu app id");
  }

  const credential = await getFeishuCredentialByAppId(appId);
  if (!credential) {
    throw new Error("Feishu app credentials not found");
  }

  return credential;
}

function dispatchFeishuEvent(
  payload: FeishuEventPayload,
  credential: FeishuAppCredential,
) {
  const eventType = payload.header?.event_type;

  switch (eventType) {
    case "im.message.receive_v1": {
      if (!isMessageReceiveEvent(payload.event)) {
        console.warn("[feishu] invalid im.message.receive_v1 payload");
        return;
      }

      void handleMessageReceive(
        payload.event,
        credential.appId,
        credential.clerkId,
      ).catch((error) => {
        const message =
          error instanceof Error ? error.message : "message handler failed";
        console.error("[feishu] message handler error:", message);
      });
      break;
    }
    case "im.chat.member.bot.added_v1":
      console.info("[feishu] bot added to chat");
      break;
    default:
      console.info("[feishu] unhandled event:", eventType);
  }
}

export async function handleFeishuEventRequest(
  raw: unknown,
  appIdHint?: string,
) {
  const payload = parsePayload(raw);
  const credential = await getCredential(payload, appIdHint);

  if (isUrlVerification(payload)) {
    assertVerificationToken(payload.token, credential);
    return { challenge: payload.challenge };
  }

  const token = payload.header?.token ?? payload.token;
  assertVerificationToken(token, credential);

  console.info("[feishu] event received", JSON.stringify(payload, null, 2));
  dispatchFeishuEvent(payload, credential);

  return { ok: true };
}
