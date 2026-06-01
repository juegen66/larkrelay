import { eq } from "drizzle-orm";

import { db } from "@/server/db";
import { feishuAppCredentials } from "@/server/db/schema";

import { decryptCredential, encryptCredential } from "./credential-crypto";

type StoredFeishuCredential = typeof feishuAppCredentials.$inferSelect;

export type FeishuAppCredential = {
  clerkId: string;
  appId: string;
  appSecret: string;
  verificationToken: string;
};

export function toPublicFeishuCredential(
  credential: StoredFeishuCredential | undefined,
) {
  if (!credential) {
    return { connected: false as const };
  }

  return {
    connected: true as const,
    appId: credential.appId,
    updatedAt: credential.updatedAt.toISOString(),
  };
}

export async function getStoredFeishuCredentialByClerkId(clerkId: string) {
  const [credential] = await db
    .select()
    .from(feishuAppCredentials)
    .where(eq(feishuAppCredentials.clerkId, clerkId))
    .limit(1);

  return credential;
}

export async function getFeishuCredentialByAppId(appId: string) {
  const [credential] = await db
    .select()
    .from(feishuAppCredentials)
    .where(eq(feishuAppCredentials.appId, appId))
    .limit(1);

  if (!credential) {
    return null;
  }

  return {
    clerkId: credential.clerkId,
    appId: credential.appId,
    appSecret: decryptCredential(credential.encryptedAppSecret),
    verificationToken: decryptCredential(credential.encryptedVerificationToken),
  } satisfies FeishuAppCredential;
}

export async function getFeishuCredentialByClerkId(clerkId: string) {
  const credential = await getStoredFeishuCredentialByClerkId(clerkId);

  if (!credential) {
    return null;
  }

  return {
    clerkId: credential.clerkId,
    appId: credential.appId,
    appSecret: decryptCredential(credential.encryptedAppSecret),
    verificationToken: decryptCredential(credential.encryptedVerificationToken),
  } satisfies FeishuAppCredential;
}

export async function upsertFeishuCredential(input: {
  clerkId: string;
  appId: string;
  appSecret: string;
  verificationToken: string;
}) {
  const [credential] = await db
    .insert(feishuAppCredentials)
    .values({
      clerkId: input.clerkId,
      appId: input.appId,
      encryptedAppSecret: encryptCredential(input.appSecret),
      encryptedVerificationToken: encryptCredential(input.verificationToken),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: feishuAppCredentials.clerkId,
      set: {
        appId: input.appId,
        encryptedAppSecret: encryptCredential(input.appSecret),
        encryptedVerificationToken: encryptCredential(input.verificationToken),
        updatedAt: new Date(),
      },
    })
    .returning();

  return credential;
}
