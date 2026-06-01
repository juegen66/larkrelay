import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";

import { db } from "@/server/db";
import { feishuUserTokens } from "@/server/db/schema";

import { decryptCredential, encryptCredential } from "./credential-crypto";
import { getFeishuCredentialByClerkId } from "./credentials";

const FEISHU_AUTH_BASE = "https://accounts.feishu.cn/open-apis/authen/v1";
const FEISHU_BASE = "https://open.feishu.cn/open-apis";
const FEISHU_USER_SCOPES = [
  "offline_access",
  "docs:doc",
  "docs:doc:readonly",
  "docx:document",
  "docx:document:readonly",
  "docs:document.comment:create",
  "docs:document.comment:read",
  "docs:document.comment:update",
  "docs:document.comment:write_only",
  "docs:document.content:read",
  "docs:document.media:download",
  "docs:document.media:upload",
  "docs:document.subscription",
  "docs:document.subscription:read",
  "docs:document:copy",
  "docs:document:export",
  "docs:document:import",
  "drive:drive",
  "drive:drive:readonly",
  "drive:drive.metadata:readonly",
  "drive:drive.search:readonly",
  "drive:drive:version",
  "bitable:app",
  "bitable:app:readonly",
].join(" ");

type FeishuOauthTokenResponse = {
  code?: number;
  msg?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  refresh_expires_in?: number;
  scope?: string;
  user_id?: string;
  open_id?: string;
  union_id?: string;
  data?: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    refresh_expires_in?: number;
    scope?: string;
    user_id?: string;
    open_id?: string;
    union_id?: string;
  };
};

type StoredFeishuUserToken = typeof feishuUserTokens.$inferSelect;

type OauthTokenData = {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  refreshExpiresIn?: number;
  scope?: string;
  userId?: string;
  openId?: string;
  unionId?: string;
};

type OauthStatePayload = {
  clerkId: string;
  nonce: string;
  expiresAt: number;
};

function getOauthStateSecret() {
  const secret = process.env.FEISHU_CREDENTIALS_ENCRYPTION_KEY;

  if (!secret) {
    throw new Error("FEISHU_CREDENTIALS_ENCRYPTION_KEY is not configured");
  }

  return secret;
}

function signOauthStatePayload(payload: string) {
  return createHmac("sha256", getOauthStateSecret())
    .update(payload)
    .digest("base64url");
}

export function createFeishuOauthState(clerkId: string) {
  const payload = Buffer.from(
    JSON.stringify({
      clerkId,
      nonce: randomBytes(16).toString("base64url"),
      expiresAt: Date.now() + 10 * 60 * 1000,
    } satisfies OauthStatePayload),
  ).toString("base64url");
  const signature = signOauthStatePayload(payload);

  return `${payload}.${signature}`;
}

export function verifyFeishuOauthState(state: string | undefined, clerkId: string) {
  if (!state) {
    return false;
  }

  const [payload, signature] = state.split(".");
  if (!payload || !signature) {
    return false;
  }

  const expectedSignature = signOauthStatePayload(payload);
  const signatureBuffer = Buffer.from(signature);
  const expectedSignatureBuffer = Buffer.from(expectedSignature);
  if (
    signatureBuffer.length !== expectedSignatureBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedSignatureBuffer)
  ) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as OauthStatePayload;

    return parsed.clerkId === clerkId && Date.now() <= parsed.expiresAt;
  } catch {
    return false;
  }
}

function getTokenData(data: FeishuOauthTokenResponse) {
  return {
    accessToken: data.access_token ?? data.data?.access_token,
    refreshToken: data.refresh_token ?? data.data?.refresh_token,
    expiresIn: data.expires_in ?? data.data?.expires_in,
    refreshExpiresIn:
      data.refresh_token_expires_in ??
      data.data?.refresh_token_expires_in ??
      data.refresh_expires_in ??
      data.data?.refresh_expires_in,
    scope: data.scope ?? data.data?.scope,
    userId: data.user_id ?? data.data?.user_id,
    openId: data.open_id ?? data.data?.open_id,
    unionId: data.union_id ?? data.data?.union_id,
  };
}

function requireOauthSuccess(data: FeishuOauthTokenResponse): OauthTokenData {
  if (typeof data.code === "number" && data.code !== 0) {
    throw new Error(`Feishu OAuth failed: ${data.msg ?? data.code}`);
  }

  const tokenData = getTokenData(data);
  if (!tokenData.accessToken) {
    throw new Error("Feishu OAuth response missing access token");
  }

  return {
    ...tokenData,
    accessToken: tokenData.accessToken,
  };
}

function toExpiresAt(expiresInSeconds: number | undefined) {
  return new Date(Date.now() + Math.max((expiresInSeconds ?? 7200) - 60, 60) * 1000);
}

function toOptionalExpiresAt(expiresInSeconds: number | undefined) {
  return expiresInSeconds ? toExpiresAt(expiresInSeconds) : null;
}

async function requestOauthToken(input: {
  clerkId: string;
  grantType: "authorization_code" | "refresh_token";
  code?: string;
  refreshToken?: string;
  redirectUri?: string;
}) {
  const credential = await getFeishuCredentialByClerkId(input.clerkId);
  if (!credential) {
    throw new Error("Feishu app credentials not configured");
  }

  const body =
    input.grantType === "authorization_code"
      ? {
          grant_type: input.grantType,
          client_id: credential.appId,
          client_secret: credential.appSecret,
          code: input.code,
          redirect_uri: input.redirectUri,
        }
      : {
          grant_type: input.grantType,
          client_id: credential.appId,
          client_secret: credential.appSecret,
          refresh_token: input.refreshToken,
        };

  const response = await fetch(`${FEISHU_BASE}/authen/v2/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });

  const data = (await response.json()) as FeishuOauthTokenResponse;
  const tokenData = (() => {
    try {
      return requireOauthSuccess(data);
    } catch (error) {
      console.error("[feishu] oauth token response rejected", {
        status: response.status,
        code: data.code,
        msg: data.msg,
        topLevelKeys: Object.keys(data),
        dataKeys:
          data.data && typeof data.data === "object"
            ? Object.keys(data.data)
            : [],
      });
      throw error;
    }
  })();

  return { appId: credential.appId, tokenData };
}

export async function buildFeishuOauthAuthorizeUrl(input: {
  clerkId: string;
  redirectUri: string;
  state: string;
}) {
  const credential = await getFeishuCredentialByClerkId(input.clerkId);
  if (!credential) {
    throw new Error("Feishu app credentials not configured");
  }

  const url = new URL(`${FEISHU_AUTH_BASE}/authorize`);
  url.searchParams.set("app_id", credential.appId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", FEISHU_USER_SCOPES);
  url.searchParams.set("state", input.state);

  return url.toString();
}

export async function saveFeishuOauthCode(input: {
  clerkId: string;
  code: string;
  redirectUri: string;
}) {
  const { appId, tokenData } = await requestOauthToken({
    clerkId: input.clerkId,
    grantType: "authorization_code",
    code: input.code,
    redirectUri: input.redirectUri,
  });

  await db
    .insert(feishuUserTokens)
    .values({
      clerkId: input.clerkId,
      appId,
      feishuUserId: tokenData.userId ?? null,
      openId: tokenData.openId ?? null,
      unionId: tokenData.unionId ?? null,
      encryptedAccessToken: encryptCredential(tokenData.accessToken),
      encryptedRefreshToken: encryptCredential(tokenData.refreshToken ?? ""),
      accessTokenExpiresAt: toExpiresAt(tokenData.expiresIn),
      refreshTokenExpiresAt: toOptionalExpiresAt(tokenData.refreshExpiresIn),
      scope: tokenData.scope ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: feishuUserTokens.clerkId,
      set: {
        appId,
        feishuUserId: tokenData.userId ?? null,
        openId: tokenData.openId ?? null,
        unionId: tokenData.unionId ?? null,
        encryptedAccessToken: encryptCredential(tokenData.accessToken),
        encryptedRefreshToken: encryptCredential(tokenData.refreshToken ?? ""),
        accessTokenExpiresAt: toExpiresAt(tokenData.expiresIn),
        refreshTokenExpiresAt: toOptionalExpiresAt(tokenData.refreshExpiresIn),
        scope: tokenData.scope ?? null,
        updatedAt: new Date(),
      },
    });
}

export async function getStoredFeishuUserToken(clerkId: string) {
  const [token] = await db
    .select()
    .from(feishuUserTokens)
    .where(eq(feishuUserTokens.clerkId, clerkId))
    .limit(1);

  return token ?? null;
}

export function toPublicFeishuUserToken(token: StoredFeishuUserToken | null) {
  if (!token) {
    return { connected: false as const };
  }

  return {
    connected: true as const,
    appId: token.appId,
    feishuUserId: token.feishuUserId,
    openId: token.openId,
    unionId: token.unionId,
    scope: token.scope,
    expiresAt: token.accessTokenExpiresAt.toISOString(),
    updatedAt: token.updatedAt.toISOString(),
  };
}

export async function disconnectFeishuUserToken(clerkId: string) {
  await db.delete(feishuUserTokens).where(eq(feishuUserTokens.clerkId, clerkId));
}

async function refreshFeishuUserAccessToken(token: StoredFeishuUserToken) {
  const refreshToken = decryptCredential(token.encryptedRefreshToken);
  if (!refreshToken) {
    throw new Error("飞书授权缺少 refresh_token，请重新授权并确认已开通 offline_access 权限");
  }

  const { tokenData } = await requestOauthToken({
    clerkId: token.clerkId,
    grantType: "refresh_token",
    refreshToken,
  });

  const [updatedToken] = await db
    .update(feishuUserTokens)
    .set({
      encryptedAccessToken: encryptCredential(tokenData.accessToken),
      encryptedRefreshToken: encryptCredential(tokenData.refreshToken ?? refreshToken),
      accessTokenExpiresAt: toExpiresAt(tokenData.expiresIn),
      refreshTokenExpiresAt:
        toOptionalExpiresAt(tokenData.refreshExpiresIn) ??
        token.refreshTokenExpiresAt,
      scope: tokenData.scope ?? token.scope,
      feishuUserId: tokenData.userId ?? token.feishuUserId,
      openId: tokenData.openId ?? token.openId,
      unionId: tokenData.unionId ?? token.unionId,
      updatedAt: sql`now()`,
    })
    .where(eq(feishuUserTokens.id, token.id))
    .returning();

  if (!updatedToken) {
    throw new Error("Feishu user token refresh failed");
  }

  return updatedToken;
}

export async function getFeishuUserAccessToken(clerkId: string) {
  const token = await getStoredFeishuUserToken(clerkId);
  if (!token) {
    throw new Error("请先授权飞书文档/多维表格访问权限");
  }

  const usableToken =
    Date.now() < token.accessTokenExpiresAt.getTime() - 60_000
      ? token
      : await refreshFeishuUserAccessToken(token);

  return decryptCredential(usableToken.encryptedAccessToken);
}
