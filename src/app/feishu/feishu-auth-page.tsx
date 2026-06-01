"use client";

import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import {
  WorkspaceHero,
  WorkspacePanel,
  WorkspaceSection,
  WorkspaceStat,
} from "@/components/workspace-ui";
import { cn } from "@/lib/utils";

import { FeishuAgentLinks } from "./feishu-agent-links";
import { FeishuCredentialPanel } from "./feishu-credential-panel";
import { FeishuOAuthPanel } from "./feishu-oauth-panel";

type FeishuAuthPageProps = {
  oauthResult?: string;
};

export function FeishuAuthPage({ oauthResult }: FeishuAuthPageProps) {
  return (
    <>
      <WorkspaceHero
        actions={
          <>
            <Link className={cn(buttonVariants({ size: "lg" }))} href="#feishu-credentials">
              绑定应用
            </Link>
            <Link
              className={cn(buttonVariants({ size: "lg", variant: "outline" }))}
              href="#feishu-agent-links"
            >
              配置 Agent 关联
            </Link>
          </>
        }
        aside={
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Sequence
            </p>
            <div className="space-y-2">
              {[
                "保存 App ID、App Secret 与回调 Token",
                "完成用户 OAuth，开放文档与多维表格权限",
                "把飞书能力分配给实际要运行的 Agent",
              ].map((item, index) => (
                <div
                  className="rounded-2xl border border-border bg-background/80 px-4 py-3 text-sm leading-6 text-muted-foreground"
                  key={item}
                >
                  {index + 1}. {item}
                </div>
              ))}
            </div>
          </div>
        }
        description="飞书接入不是单点配置，而是一条完整链路。这里把应用绑定、用户授权和 Agent 能力映射放到一个工作区里，方便你按顺序完成。"
        eyebrow="Feishu Access"
        title="先把飞书访问层搭好，再让 Agent 真正可用。"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <WorkspaceStat
          detail="保存当前账号名下的飞书开放平台应用凭据。"
          label="Application"
          value="Bind"
        />
        <WorkspaceStat
          detail="代表当前用户授权飞书文档、多维表格和云文档能力。"
          label="OAuth"
          value="Authorize"
        />
        <WorkspaceStat
          detail="精确控制哪些 Agent 可以调用飞书能力组。"
          label="Routing"
          value="Assign"
        />
      </div>

      <WorkspaceSection
        description="先做应用绑定，再做用户授权。两块面板拆成主次关系，信息更稳定。"
        title="接入与授权"
      >
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div id="feishu-credentials">
            <FeishuCredentialPanel />
          </div>
          <div className="space-y-4">
            <FeishuOAuthPanel oauthResult={oauthResult} />
            <WorkspacePanel>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Notes
              </p>
              <div className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
                <p>所有密钥都按 Clerk 用户隔离保存，每个账号有自己独立的飞书配置。</p>
                <p>如果开放平台新增权限范围，记得在这里重新发起授权，否则 Agent 看起来已连通但实际拿不到新能力。</p>
              </div>
            </WorkspacePanel>
          </div>
        </div>
      </WorkspaceSection>

      <WorkspaceSection
        description="飞书能力不是全局打开，而是按 Agent 映射，避免默认过授权。"
        title="Agent 映射"
      >
        <div id="feishu-agent-links">
          <FeishuAgentLinks />
        </div>
      </WorkspaceSection>
    </>
  );
}
