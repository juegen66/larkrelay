import { handleMessageReceive } from "./handlers/message-receive";
import type {
  FeishuEventPayload,
  FeishuMessageReceiveEvent,
  UrlVerificationPayload,
} from "./types";

function getVerificationToken() {
  return process.env.FEISHU_VERIFICATION_TOKEN ?? "";
}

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

function assertVerificationToken(token: string | undefined) {
  const expected = getVerificationToken();
  if (!expected) {
    throw new Error("FEISHU_VERIFICATION_TOKEN is not configured");
  }
  if (token !== expected) {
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

function dispatchFeishuEvent(payload: FeishuEventPayload) {
  const eventType = payload.header?.event_type;

  switch (eventType) {
    case "im.message.receive_v1": {
      if (!isMessageReceiveEvent(payload.event)) {
        console.warn("[feishu] invalid im.message.receive_v1 payload");
        return;
      }

      void handleMessageReceive(payload.event).catch((error) => {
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

export function handleFeishuEventRequest(raw: unknown) {
  const payload = parsePayload(raw);

  if (isUrlVerification(payload)) {
    assertVerificationToken(payload.token);
    return { challenge: payload.challenge };
  }

  const token = payload.header?.token ?? payload.token;
  assertVerificationToken(token);

  console.info("[feishu] event received", JSON.stringify(payload, null, 2));
  dispatchFeishuEvent(payload);

  return { ok: true };
}
