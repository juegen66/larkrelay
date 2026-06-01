"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type FeishuOAuthStatus =
  | { connected: false }
  | {
      connected: true;
      appId: string;
      feishuUserId: string | null;
      openId: string | null;
      unionId: string | null;
      scope: string | null;
      expiresAt: string;
      updatedAt: string;
    };

type FeishuOAuthResponse = FeishuOAuthStatus | { error: string };

function isFeishuOAuthStatus(data: FeishuOAuthResponse): data is FeishuOAuthStatus {
  return !("error" in data);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("zh-CN", { hour12: false });
}

type FeishuOAuthPanelProps = {
  oauthResult?: string;
};

export function FeishuOAuthPanel({ oauthResult }: FeishuOAuthPanelProps) {
  const [status, setStatus] = useState<FeishuOAuthStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    oauthResult === "error" ? "飞书用户授权失败，请重试" : null,
  );
  const [message, setMessage] = useState<string | null>(() =>
    oauthResult === "success" ? "飞书用户授权已完成" : null,
  );

  useEffect(() => {
    let ignore = false;

    async function loadStatus() {
      try {
        const response = await fetch("/api/feishu/oauth/status");
        const data = (await response.json()) as FeishuOAuthResponse;

        if (ignore) {
          return;
        }

        if (!response.ok || !isFeishuOAuthStatus(data)) {
          setError("error" in data ? data.error : "读取飞书用户授权状态失败");
          setStatus({ connected: false });
          return;
        }

        setStatus(data);
        if (oauthResult !== "error") {
          setError(null);
        }
      } catch {
        if (!ignore) {
          setError("读取飞书用户授权状态失败");
          setStatus({ connected: false });
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    void loadStatus();

    return () => {
      ignore = true;
    };
  }, [oauthResult]);

  async function onDisconnect() {
    if (!confirm("确定要解除飞书用户授权吗？使用飞书能力的 Agent 将无法访问你的飞书文档和多维表格。")) {
      return;
    }

    setIsDisconnecting(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/feishu/oauth", { method: "DELETE" });
      const data = (await response.json()) as FeishuOAuthStatus | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "解除授权失败");
        return;
      }

      setStatus(data);
      setMessage("已解除飞书用户授权");
    } catch {
      setError("解除授权失败，请稍后重试");
    } finally {
      setIsDisconnecting(false);
    }
  }

  return (
    <section className="w-full rounded-lg border border-zinc-200 bg-white p-6 text-left shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-col gap-2 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <p className="text-sm font-medium text-zinc-500">飞书用户授权</p>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          授权访问你的飞书文档和多维表格
        </h2>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Agent 使用飞书文档、云文档读写和多维表格能力时，需要以你的飞书账号完成 OAuth
          授权。请先完成上方的应用绑定，再发起用户授权。
        </p>
      </div>

      {isLoading ? (
        <p className="mt-5 text-sm text-zinc-500">正在读取授权状态...</p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span
              className={`rounded-sm px-2 py-1 text-xs font-medium ${
                status?.connected
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
              }`}
            >
              {status?.connected ? "已授权" : "未授权"}
            </span>
            <Link
              className="inline-flex h-9 items-center justify-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
              href="/api/feishu/oauth/start"
            >
              {status?.connected ? "重新授权" : "开始授权"}
            </Link>
            {status?.connected ? (
              <button
                className="inline-flex h-9 items-center justify-center rounded-md border border-zinc-300 px-4 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
                disabled={isDisconnecting}
                onClick={() => void onDisconnect()}
                type="button"
              >
                {isDisconnecting ? "解除中..." : "解除授权"}
              </button>
            ) : null}
          </div>

          {status?.connected ? (
            <dl className="mt-5 grid gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm dark:border-zinc-800 dark:bg-black">
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-zinc-500">App ID</dt>
                <dd className="font-mono text-zinc-800 dark:text-zinc-200">{status.appId}</dd>
              </div>
              {status.openId ? (
                <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                  <dt className="font-medium text-zinc-500">Open ID</dt>
                  <dd className="break-all font-mono text-zinc-800 dark:text-zinc-200">
                    {status.openId}
                  </dd>
                </div>
              ) : null}
              {status.feishuUserId ? (
                <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                  <dt className="font-medium text-zinc-500">飞书用户 ID</dt>
                  <dd className="break-all font-mono text-zinc-800 dark:text-zinc-200">
                    {status.feishuUserId}
                  </dd>
                </div>
              ) : null}
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-zinc-500">Access Token 过期</dt>
                <dd className="text-zinc-800 dark:text-zinc-200">
                  {formatDateTime(status.expiresAt)}
                </dd>
              </div>
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-zinc-500">最近更新</dt>
                <dd className="text-zinc-800 dark:text-zinc-200">
                  {formatDateTime(status.updatedAt)}
                </dd>
              </div>
              {status.scope ? (
                <div className="grid gap-1">
                  <dt className="font-medium text-zinc-500">已授权 Scope</dt>
                  <dd className="break-all font-mono text-xs leading-6 text-zinc-800 dark:text-zinc-200">
                    {status.scope}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm leading-6 text-zinc-600 dark:border-zinc-800 dark:bg-black dark:text-zinc-400">
            <p className="font-medium text-zinc-800 dark:text-zinc-200">授权说明</p>
            <ul className="mt-2 list-inside list-disc space-y-1">
              <li>授权后可使用文档读写、评论、媒体上传和多维表格记录读写能力</li>
              <li>需要应用已开通对应权限，并在开放平台配置 OAuth 重定向地址</li>
              <li>如果之前已授权，新增多维表格能力后需要重新授权一次</li>
              <li>Token 过期后会自动刷新；若刷新失败请重新授权</li>
            </ul>
          </div>
        </>
      )}

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mt-4 text-sm text-emerald-700">{message}</p> : null}
    </section>
  );
}
