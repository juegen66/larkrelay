"use client";

import { FeishuAgentLinks } from "./feishu-agent-links";
import { FeishuCredentialPanel } from "./feishu-credential-panel";
import { FeishuOAuthPanel } from "./feishu-oauth-panel";

type FeishuAuthPageProps = {
  oauthResult?: string;
};

export function FeishuAuthPage({ oauthResult }: FeishuAuthPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
          Feishu
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          飞书授权与绑定
        </h1>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          先绑定飞书开放平台应用，再完成用户 OAuth 授权，Agent 才能使用机器人回调、文档和多维表格能力。
        </p>
      </div>

      <FeishuCredentialPanel />

      <FeishuOAuthPanel oauthResult={oauthResult} />

      <FeishuAgentLinks />
    </main>
  );
}
