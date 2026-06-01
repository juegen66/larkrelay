"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { WorkspacePanel, WorkspacePanelHeader } from "@/components/workspace-ui";
import { cn } from "@/lib/utils";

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
    <WorkspacePanel className="w-full">
      <WorkspacePanelHeader
        description="Agent 使用飞书文档、云文档读写和多维表格能力时，需要以你的飞书账号完成 OAuth 授权。请先完成上方的应用绑定，再发起用户授权。"
        eyebrow="User Authorization"
        title="授权访问你的飞书文档和多维表格"
      />

      {isLoading ? (
        <p className="mt-5 text-sm text-muted-foreground">正在读取授权状态...</p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                status?.connected
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {status?.connected ? "已授权" : "未授权"}
            </span>
            <Link
              className={cn(buttonVariants({ size: "sm" }))}
              href="/api/feishu/oauth/start"
            >
              {status?.connected ? "重新授权" : "开始授权"}
            </Link>
            {status?.connected ? (
              <button
                className="inline-flex h-9 items-center justify-center rounded-xl border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isDisconnecting}
                onClick={() => void onDisconnect()}
                type="button"
              >
                {isDisconnecting ? "解除中..." : "解除授权"}
              </button>
            ) : null}
          </div>

          {status?.connected ? (
            <dl className="mt-5 grid gap-3 rounded-2xl border border-border bg-background p-4 text-sm">
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-muted-foreground">App ID</dt>
                <dd className="font-mono text-foreground">{status.appId}</dd>
              </div>
              {status.openId ? (
                <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                  <dt className="font-medium text-muted-foreground">Open ID</dt>
                  <dd className="break-all font-mono text-foreground">
                    {status.openId}
                  </dd>
                </div>
              ) : null}
              {status.feishuUserId ? (
                <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                  <dt className="font-medium text-muted-foreground">飞书用户 ID</dt>
                  <dd className="break-all font-mono text-foreground">
                    {status.feishuUserId}
                  </dd>
                </div>
              ) : null}
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-muted-foreground">Access Token 过期</dt>
                <dd className="text-foreground">
                  {formatDateTime(status.expiresAt)}
                </dd>
              </div>
              <div className="grid gap-1 sm:grid-cols-[120px_1fr]">
                <dt className="font-medium text-muted-foreground">最近更新</dt>
                <dd className="text-foreground">
                  {formatDateTime(status.updatedAt)}
                </dd>
              </div>
              {status.scope ? (
                <div className="grid gap-1">
                  <dt className="font-medium text-muted-foreground">已授权 Scope</dt>
                  <dd className="break-all font-mono text-xs leading-6 text-foreground">
                    {status.scope}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          <div className="mt-5 rounded-2xl border border-border bg-background px-4 py-3 text-sm leading-6 text-muted-foreground">
            <p className="font-medium text-foreground">授权说明</p>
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
    </WorkspacePanel>
  );
}
