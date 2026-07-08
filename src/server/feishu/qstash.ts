import { Client, Receiver } from "@upstash/qstash";

import type { FeishuEventPayload } from "./types";

export type QueuedFeishuEventJob = {
  appId: string;
  clerkId: string;
  eventId: string;
  eventType: string;
  payload: FeishuEventPayload;
};

let qstashClient: Client | null = null;
let qstashReceiver: Receiver | null = null;

function getRequiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }

  return value;
}

function getQStashClient() {
  if (!qstashClient) {
    qstashClient = new Client({
      token: getRequiredEnv("QSTASH_TOKEN"),
    });
  }

  return qstashClient;
}

function getQStashReceiver() {
  if (!qstashReceiver) {
    qstashReceiver = new Receiver({
      currentSigningKey: getRequiredEnv("QSTASH_CURRENT_SIGNING_KEY"),
      nextSigningKey: getRequiredEnv("QSTASH_NEXT_SIGNING_KEY"),
    });
  }

  return qstashReceiver;
}

export async function publishFeishuEventJob(input: {
  destinationUrl: string;
  body: QueuedFeishuEventJob;
  deduplicationId: string;
}) {
  const client = getQStashClient();

  await client.publishJSON({
    url: input.destinationUrl,
    body: input.body,
    deduplicationId: input.deduplicationId,
    retries: 5,
    timeout: 120,
    label: "feishu-event",
  });
}

export async function verifyQStashSignature(input: {
  signature: string;
  rawBody: string;
  url: string;
}) {
  const receiver = getQStashReceiver();

  return receiver.verify({
    signature: input.signature,
    body: input.rawBody,
    url: input.url,
  });
}
