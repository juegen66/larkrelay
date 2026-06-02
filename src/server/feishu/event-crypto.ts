import { createDecipheriv, createHash, timingSafeEqual } from "node:crypto";

function sha256Hex(data: Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

/** Decrypt Feishu event subscription payloads (AES-256-CBC, PKCS7). */
export function decryptFeishuEvent(encryptKey: string, encrypted: string) {
  const key = createHash("sha256").update(encryptKey, "utf8").digest();
  const payload = Buffer.from(encrypted, "base64");

  if (payload.length <= 16) {
    throw new Error("invalid encrypted Feishu event payload");
  }

  const iv = payload.subarray(0, 16);
  const ciphertext = payload.subarray(16);
  const decipher = createDecipheriv("aes-256-cbc", key, iv);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    "utf8",
  );
}

export function verifyFeishuEventSignature(input: {
  encryptKey: string;
  timestamp: string;
  nonce: string;
  rawBody: string;
  signature: string;
}) {
  const prefix = Buffer.from(
    `${input.timestamp}${input.nonce}${input.encryptKey}`,
    "utf8",
  );
  const body = Buffer.from(input.rawBody, "utf8");
  const expected = sha256Hex(Buffer.concat([prefix, body]));
  const received = input.signature.trim().toLowerCase();
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(received, "utf8");

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    throw new Error("Feishu event signature mismatch");
  }
}
