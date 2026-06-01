import { Show } from "@clerk/nextjs";
import Link from "next/link";
import {
  ArrowRightIcon,
  BlocksIcon,
  BotIcon,
  CableIcon,
  CheckCircle2Icon,
  ShieldCheckIcon,
} from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  WorkspaceHero,
  WorkspacePage,
  WorkspacePanel,
  WorkspaceSection,
  WorkspaceStat,
} from "@/components/workspace-ui";
import { cn } from "@/lib/utils";

const capabilityCards = [
  {
    icon: ShieldCheckIcon,
    title: "Feishu Access",
    description: "绑定飞书开放平台应用、完成 OAuth 授权，并把文档与多维表格能力接入统一工作台。",
    href: "/feishu",
  },
  {
    icon: BotIcon,
    title: "Agent Studio",
    description: "管理自定义 Agent、指令路由、能力组和默认处理链路。",
    href: "/agents",
  },
  {
    icon: CableIcon,
    title: "MCP Integrations",
    description: "接入外部工具、校验可用性，并精确挂载到指定 Agent。",
    href: "/mcp",
  },
];

export default function Home() {
  return (
    <WorkspacePage className="gap-10">
      <WorkspaceHero
        actions={
          <>
            <Show when="signed-out">
              <Link className={cn(buttonVariants({ size: "lg" }))} href="/sign-in">
                前往登录
              </Link>
              <Link
                className={cn(buttonVariants({ size: "lg", variant: "outline" }))}
                href="/sign-up"
              >
                创建账号
              </Link>
            </Show>
            <Show when="signed-in">
              <Link className={cn(buttonVariants({ size: "lg" }))} href="/feishu">
                开始绑定飞书
              </Link>
              <Link
                className={cn(buttonVariants({ size: "lg", variant: "outline" }))}
                href="/agents"
              >
                进入 Agent Studio
              </Link>
            </Show>
          </>
        }
        aside={
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Workspace Map
            </p>
            <div className="space-y-3">
              {[
                "先完成飞书应用与用户授权",
                "再配置 Agent 路由与能力组",
                "最后把外部 MCP 工具挂到具体 Agent",
              ].map((item) => (
                <div
                  className="flex items-start gap-3 rounded-2xl border border-border bg-background/80 px-4 py-3"
                  key={item}
                >
                  <CheckCircle2Icon className="mt-0.5 size-4 text-foreground" />
                  <p className="text-sm leading-6 text-muted-foreground">{item}</p>
                </div>
              ))}
            </div>
          </div>
        }
        description="把飞书接入、Agent 编排和 MCP 扩展放进同一个控制台。你可以在这里管理授权、定义能力边界，并把外部工具接到实际的工作流里。"
        eyebrow="Feishu Agent Workspace"
        title="给你的飞书 Agent 一套更像产品的运营后台。"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <WorkspaceStat
          detail="从应用凭据到 OAuth，一次打通飞书接入前置条件。"
          label="Access Layer"
          value="Feishu"
        />
        <WorkspaceStat
          detail="统一管理自定义 Agent、默认路由、能力分配与提示词。"
          label="Control Layer"
          value="Agents"
        />
        <WorkspaceStat
          detail="把 MCP 服务做成可校验、可复用、可授权的外部工具层。"
          label="Extension Layer"
          value="MCP"
        />
      </div>

      <WorkspaceSection
        description="首页直接给出三块核心工作区入口，不再把用户先丢到一页纯 CTA。"
        title="核心工作区"
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {capabilityCards.map((card) => {
            const Icon = card.icon;

            return (
              <Link href={card.href} key={card.title}>
                <WorkspacePanel className="flex h-full flex-col gap-5 transition-colors hover:border-[color:var(--border-strong)] hover:bg-background">
                  <div className="flex size-12 items-center justify-center rounded-2xl border border-border bg-background">
                    <Icon className="size-5 text-foreground" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xl font-semibold tracking-tight text-foreground">
                      {card.title}
                    </h3>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {card.description}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 text-sm font-medium text-foreground">
                    进入工作区
                    <ArrowRightIcon className="size-4" />
                  </div>
                </WorkspacePanel>
              </Link>
            );
          })}
        </div>
      </WorkspaceSection>

      <WorkspaceSection
        description="布局上采用成熟产品官网和控制台混合的组织方式：信息架构先清楚，再承接具体配置。"
        title="产品结构"
      >
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <WorkspacePanel className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-2xl border border-border bg-background">
                <BlocksIcon className="size-4 text-foreground" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-foreground">
                  从“工具页集合”升级到“统一控制台”
                </h3>
                <p className="text-sm text-muted-foreground">
                  首页负责解释产品，子页面负责执行配置，聊天助手作为次级抽屉能力存在。
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Overview", "产品入口、状态摘要、下一步动作"],
                ["Workspace Pages", "Feishu / Agents / MCP 各自变成稳定工作区"],
                ["Assistant", "聊天不再挤占主画布，默认按需打开"],
              ].map(([title, description]) => (
                <div className="rounded-2xl border border-border bg-background/70 p-4" key={title}>
                  <p className="text-sm font-semibold text-foreground">{title}</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </WorkspacePanel>

          <WorkspacePanel className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Design Direction
            </p>
            <h3 className="text-2xl font-semibold tracking-tight text-foreground">
              暖米白基底、克制边框、安静的密度。
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              视觉风格参考 Claude / Anthropic 一类的成熟企业产品，重点不是装饰，而是让信息层级和操作路径足够稳。
            </p>
          </WorkspacePanel>
        </div>
      </WorkspaceSection>
    </WorkspacePage>
  );
}
