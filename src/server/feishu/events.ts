import { handleMessageReceive } from "./handlers/message-receive";
import {
  getFeishuCredentialByAppId,
  type FeishuAppCredential,
} from "./credentials";
import { decryptFeishuEvent, verifyFeishuEventSignature } from "./event-crypto";
import type {
  FeishuEventPayload,
  FeishuMessageReceiveEvent,
  UrlVerificationPayload,
} from "./types";

export type FeishuEventRequestContext = {
  appIdHint?: string;
  rawBody?: string;
  headers?: {
    timestamp?: string;
    nonce?: string;
    signature?: string;
  };
};

function parseJsonPayload(raw: string): FeishuEventPayload {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("invalid Feishu event JSON");
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("invalid request body");
  }

  return parsed as FeishuEventPayload;
}

async function resolvePayload(
  raw: unknown,
  context: FeishuEventRequestContext,
): Promise<FeishuEventPayload> {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("invalid request body");
  }

  const body = raw as Record<string, unknown>;

  if (!("encrypt" in body)) {
    return body as FeishuEventPayload;
  }

  if (typeof body.encrypt !== "string" || !body.encrypt) {
    throw new Error("invalid encrypted Feishu event payload");
  }

  const appId = context.appIdHint;
  if (!appId) {
    throw new Error(
      "encrypted payload requires appId query parameter on the webhook URL",
    );
  }

  const storedCredential = await getFeishuCredentialByAppId(appId);
  if (!storedCredential?.encryptKey) {
    throw new Error(
      "Encrypt Key is not configured for this app; save it in Feishu settings",
    );
  }

  assertEncryptedRequestSignature(storedCredential, context);

  const decrypted = decryptFeishuEvent(
    storedCredential.encryptKey,
    body.encrypt,
  );
  return parseJsonPayload(decrypted);
}

function assertEncryptedRequestSignature(
  credential: FeishuAppCredential,
  context: FeishuEventRequestContext,
) {
  if (!credential.encryptKey || !context.rawBody) {
    return;
  }

  const { timestamp, nonce, signature } = context.headers ?? {};
  if (!timestamp || !nonce || !signature) {
    console.warn(
      "[feishu] encrypted event received without X-Lark signature headers",
    );
    return;
  }

  verifyFeishuEventSignature({
    encryptKey: credential.encryptKey,
    timestamp,
    nonce,
    rawBody: context.rawBody,
    signature,
  });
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

async function dispatchFeishuEvent(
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

      await handleMessageReceive(
        payload.event,
        credential.appId,
        credential.clerkId,
      );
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
  context: FeishuEventRequestContext = {},
) {
  const payload = await resolvePayload(raw, context);
  const credential = await getCredential(payload, context.appIdHint);

  if (isUrlVerification(payload)) {
    assertVerificationToken(payload.token, credential);
    return { challenge: payload.challenge };
  }

  const token = payload.header?.token ?? payload.token;
  assertVerificationToken(token, credential);

  console.info("[feishu] event received", JSON.stringify(payload, null, 2));
  try {
    await dispatchFeishuEvent(payload, credential);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "message handler failed";
    console.error("[feishu] message handler error:", message);
    throw error;
  }

  return { ok: true };
}
