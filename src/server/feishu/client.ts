import { getFeishuCredentialByAppId } from "./credentials";

const FEISHU_BASE = "https://open.feishu.cn/open-apis";

type FeishuApiResponse<T = unknown> = {
  code: number;
  msg: string;
} & T;

type TenantAccessTokenResponse = FeishuApiResponse<{
  tenant_access_token: string;
  expire: number;
}>;

const cachedTokens = new Map<string, { token: string; expiresAt: number }>();

export function clearTenantAccessToken(appId: string) {
  cachedTokens.delete(appId);
}

export async function getTenantAccessToken(appId: string) {
  const cachedToken = cachedTokens.get(appId);
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const credential = await getFeishuCredentialByAppId(appId);
  if (!credential) {
    throw new Error("Feishu app credentials not found");
  }

  const response = await fetch(
    `${FEISHU_BASE}/auth/v3/tenant_access_token/internal`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: credential.appId,
        app_secret: credential.appSecret,
      }),
    },
  );

  const data = (await response.json()) as TenantAccessTokenResponse;
  if (data.code !== 0) {
    throw new Error(`failed to get tenant access token: ${data.msg}`);
  }

  const nextCachedToken = {
    token: data.tenant_access_token,
    expiresAt: Date.now() + (data.expire - 60) * 1000,
  };
  cachedTokens.set(appId, nextCachedToken);

  return nextCachedToken.token;
}

export async function replyTextMessage(
  appId: string,
  messageId: string,
  text: string,
) {
  const token = await getTenantAccessToken(appId);
  const response = await fetch(
    `${FEISHU_BASE}/im/v1/messages/${messageId}/reply`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        msg_type: "text",
        content: JSON.stringify({ text }),
      }),
    },
  );

  const data = (await response.json()) as FeishuApiResponse;
  if (data.code !== 0) {
    throw new Error(`failed to reply message: ${data.msg}`);
  }
}
