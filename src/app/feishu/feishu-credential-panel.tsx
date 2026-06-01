"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

type CredentialState =
  | { connected: false }
  | { connected: true; appId: string; updatedAt: string };

const emptyForm = {
  appId: "",
  appSecret: "",
  verificationToken: "",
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
        body: JSON.stringify(form),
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
      }));
      setMessage("飞书应用配置已保存");
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="w-full rounded-lg border border-zinc-200 bg-white p-6 text-left shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-col gap-2 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <p className="text-sm font-medium text-zinc-500">飞书应用绑定</p>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          连接你的飞书机器人应用
        </h2>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          每个账号保存一套飞书开放平台应用凭据，机器人回调会按 App ID 使用对应的 App Secret。
        </p>
      </div>

      {credential?.connected ? (
        <div className="mt-5 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          已绑定 App ID：<span className="font-medium">{credential.appId}</span>
        </div>
      ) : null}

      <form className="mt-5 flex flex-col gap-4" onSubmit={onSubmit}>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            App ID
          </span>
          <input
            value={form.appId}
            onChange={(event) =>
              setForm((current) => ({ ...current, appId: event.target.value }))
            }
            className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50 dark:focus:border-zinc-200"
            placeholder="cli_xxxxxxxxxxxxx"
            required
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            App Secret
          </span>
          <input
            value={form.appSecret}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                appSecret: event.target.value,
              }))
            }
            className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50 dark:focus:border-zinc-200"
            placeholder="输入飞书开放平台 App Secret"
            required
            type="password"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Verification Token
          </span>
          <input
            value={form.verificationToken}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                verificationToken: event.target.value,
              }))
            }
            className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50 dark:focus:border-zinc-200"
            placeholder="输入事件订阅 Verification Token"
            required
            type="password"
          />
        </label>

        {callbackUrl ? (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-black">
            <p className="text-xs font-medium uppercase text-zinc-500">
              飞书事件回调 URL
            </p>
            <p className="mt-2 break-all font-mono text-sm text-zinc-800 dark:text-zinc-200">
              {callbackUrl}
            </p>
          </div>
        ) : null}

        {oauthRedirectUri ? (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-black">
            <p className="text-xs font-medium uppercase text-zinc-500">
              OAuth 重定向 URL（开放平台配置）
            </p>
            <p className="mt-2 break-all font-mono text-sm text-zinc-800 dark:text-zinc-200">
              {oauthRedirectUri}
            </p>
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

        <button
          className="h-11 rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
          disabled={isSaving}
          type="submit"
        >
          {isSaving ? "保存中..." : credential?.connected ? "更新绑定" : "保存绑定"}
        </button>
      </form>
    </section>
  );
}
