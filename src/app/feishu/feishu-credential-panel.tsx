"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { WorkspacePanel, WorkspacePanelHeader } from "@/components/workspace-ui";

type CredentialState =
  | { connected: false }
  | { connected: true; appId: string; updatedAt: string };

const emptyForm = {
  appId: "",
  appSecret: "",
  verificationToken: "",
  encryptKey: "",
};

export function FeishuCredentialPanel() {
  const [credential, setCredential] = useState<CredentialState | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function loadCredential() {
      try {
        const response = await fetch("/api/feishu/credentials");
        const data = (await response.json()) as CredentialState | { error: string };

        if (!ignore) {
          if (!response.ok || "error" in data) {
            setError("读取飞书绑定状态失败");
            setCredential({ connected: false });
            return;
          }

          setCredential(data);
          setForm((current) => ({
            ...current,
            appId: data.connected ? data.appId : "",
          }));
        }
      } catch {
        if (!ignore) {
          setError("读取飞书绑定状态失败");
          setCredential({ connected: false });
        }
      }
    }

    void loadCredential();

    return () => {
      ignore = true;
    };
  }, []);

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined" || !form.appId) {
      return "";
    }

    const url = new URL("/api/feishu/events", window.location.origin);
    url.searchParams.set("appId", form.appId);
    return url.toString();
  }, [form.appId]);

  const oauthRedirectUri = useMemo(() => {
    if (typeof window === "undefined") {
      return "";
    }

    return `${window.location.origin}/api/feishu/oauth/callback`;
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setIsSaving(true);

    try {
      const response = await fetch("/api/feishu/credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appId: form.appId,
          appSecret: form.appSecret,
          verificationToken: form.verificationToken,
          ...(form.encryptKey.trim()
            ? { encryptKey: form.encryptKey.trim() }
            : {}),
        }),
      });
      const data = (await response.json()) as CredentialState | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "保存失败");
        return;
      }

      setCredential(data);
      setForm((current) => ({
        ...current,
        appSecret: "",
        verificationToken: "",
        encryptKey: "",
      }));
      setMessage("飞书应用配置已保存");
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <WorkspacePanel className="w-full">
      <WorkspacePanelHeader
        description="每个账号保存一套飞书开放平台应用凭据，机器人回调会按 App ID 使用对应的 App Secret。"
        eyebrow="Application Bindings"
        title="连接你的飞书机器人应用"
      />

      {credential?.connected ? (
        <div className="mt-5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          已绑定 App ID：<span className="font-medium">{credential.appId}</span>
        </div>
      ) : null}

      <form className="mt-5 flex flex-col gap-4" onSubmit={onSubmit}>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">App ID</span>
          <input
            value={form.appId}
            onChange={(event) =>
              setForm((current) => ({ ...current, appId: event.target.value }))
            }
            className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            placeholder="cli_xxxxxxxxxxxxx"
            required
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">App Secret</span>
          <input
            value={form.appSecret}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                appSecret: event.target.value,
              }))
            }
            className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            placeholder="输入飞书开放平台 App Secret"
            required
            type="password"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">Verification Token</span>
          <input
            value={form.verificationToken}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                verificationToken: event.target.value,
              }))
            }
            className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            placeholder="输入事件订阅 Verification Token"
            required
            type="password"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">Encrypt Key</span>
          <input
            value={form.encryptKey}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                encryptKey: event.target.value,
              }))
            }
            className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            placeholder="可选；飞书事件订阅启用加密时填写"
            type="password"
          />
          <p className="text-xs text-muted-foreground">
            与飞书开放平台「事件订阅」中的 Encrypt Key 保持一致；启用加密后回调 URL 必须带
            appId 参数。
          </p>
        </label>

        {callbackUrl ? (
          <div className="rounded-2xl border border-border bg-background px-4 py-3">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              飞书事件回调 URL
            </p>
            <p className="mt-2 break-all font-mono text-sm text-foreground">
              {callbackUrl}
            </p>
          </div>
        ) : null}

        {oauthRedirectUri ? (
          <div className="rounded-2xl border border-border bg-background px-4 py-3">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              OAuth 重定向 URL（开放平台配置）
            </p>
            <p className="mt-2 break-all font-mono text-sm text-foreground">
              {oauthRedirectUri}
            </p>
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

        <Button disabled={isSaving} size="lg" type="submit">
          {isSaving ? "保存中..." : credential?.connected ? "更新绑定" : "保存绑定"}
        </Button>
      </form>
    </WorkspacePanel>
  );
}
