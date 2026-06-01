import { Show } from "@clerk/nextjs";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { WorkspaceEmpty, WorkspacePage } from "@/components/workspace-ui";
import { cn } from "@/lib/utils";

import { AgentManager } from "./agent-manager";

export default function AgentsPage() {
  return (
    <WorkspacePage>
      <Show when="signed-out">
        <WorkspaceEmpty
          action={
            <Link className={cn(buttonVariants())} href="/sign-in">
              前往登录
            </Link>
          }
          description="登录后可以创建自定义 Agent、配置路由规则，并为每个 Agent 分配飞书能力和 MCP 工具。"
          title="登录后管理 Agent"
        />
      </Show>

      <Show when="signed-in">
        <AgentManager />
      </Show>
    </WorkspacePage>
  );
}
