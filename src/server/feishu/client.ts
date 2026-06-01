const FEISHU_BASE = "https://open.feishu.cn/open-apis";

type FeishuApiResponse<T = unknown> = {
  code: number;
  msg: string;
} & T;

type TenantAccessTokenResponse = FeishuApiResponse<{
  tenant_access_token: string;
  expire: number;
}>;

let cachedToken: { token: string; expiresAt: number } | null = null;

function getAppCredentials() {
  const appId = process.env.FEISHU_APP_ID;
  const appSecret = process.env.FEISHU_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error("FEISHU_APP_ID or FEISHU_APP_SECRET is not configured");
  }

  return { appId, appSecret };
}

export async function getTenantAccessToken() {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const { appId, appSecret } = getAppCredentials();
  const response = await fetch(
    `${FEISHU_BASE}/auth/v3/tenant_access_token/internal`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    },
  );

  const data = (await response.json()) as TenantAccessTokenResponse;
  if (data.code !== 0) {
    throw new Error(`failed to get tenant access token: ${data.msg}`);
  }

  cachedToken = {
    token: data.tenant_access_token,
    expiresAt: Date.now() + (data.expire - 60) * 1000,
  };

  return cachedToken.token;
}

export async function replyTextMessage(messageId: string, text: string) {
  const token = await getTenantAccessToken();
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
