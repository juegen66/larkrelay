"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { BotIcon, PlusIcon, RouteIcon, SparklesIcon } from "lucide-react";

import { AgentInstructionsEditor } from "@/components/agent-instructions-editor";
import {
  ConfigEditorDialog,
  ConfigGridAddCard,
  ConfigGridCard,
} from "@/components/config-grid";
import { Button } from "@/components/ui/button";
import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/multi-select-dropdown";
import {
  WorkspaceHero,
  WorkspacePanel,
  WorkspaceSection,
  WorkspaceStat,
} from "@/components/workspace-ui";
import { subscribeAgentsChanged } from "@/lib/agents-sync";

type ScopeType = "command" | "chat" | "user" | "default";

type AgentRoute = {
  id: number;
  agentId: number;
  scopeType: ScopeType;
  scopeValue: string;
  priority: number;
};

type UserAgent = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  instructions: string;
  routes: AgentRoute[];
  capabilityGroups: string[];
  installedMcpServerIds: number[];
};

type CapabilityGroup = {
  key: string;
  name: string;
  description: string;
  requiresFeishuUserAuth: boolean;
};

type AgentsResponse = {
  agents: UserAgent[];
  capabilityGroups: CapabilityGroup[];
  mcpServers: McpServer[];
};

type McpServer = {
  id: number;
  name: string;
  description: string | null;
  serverUrl: string;
  authType: "none" | "bearer_token" | "custom_headers";
  hasAuthConfig: boolean;
  isActive: boolean;
  lastValidatedAt: string | null;
  lastValidationStatus: "unknown" | "success" | "error";
  lastValidationError: string | null;
  createdAt: string;
  updatedAt: string;
};

type AgentForm = {
  slug: string;
  name: string;
  description: string;
  instructions: string;
  command: string;
  userOpenId: string;
  isDefault: boolean;
  capabilityGroups: string[];
  installedMcpServerIds: number[];
};

const emptyForm: AgentForm = {
  slug: "",
  name: "",
  description: "",
  instructions:
    "你是一个飞书机器人助手。\n\n要求：\n- 用中文简洁回答\n- 不确定时直接说明\n- 不要编造事实",
  command: "",
  userOpenId: "",
  isDefault: false,
  capabilityGroups: [],
  installedMcpServerIds: [],
};

function getRouteValue(agent: UserAgent, scopeType: ScopeType) {
  return agent.routes.find((route) => route.scopeType === scopeType)?.scopeValue ?? "";
}

function toForm(agent: UserAgent): AgentForm {
  return {
    slug: agent.slug,
    name: agent.name,
    description: agent.description ?? "",
    instructions: agent.instructions,
    command: getRouteValue(agent, "command"),
    userOpenId: getRouteValue(agent, "user"),
    isDefault: agent.routes.some((route) => route.scopeType === "default"),
    capabilityGroups: agent.capabilityGroups,
    installedMcpServerIds: agent.installedMcpServerIds,
  };
}

function buildRoutes(form: AgentForm) {
  const routes: Array<{ scopeType: ScopeType; scopeValue: string; priority: number }> = [];

  if (form.command.trim()) {
    routes.push({
      scopeType: "command",
      scopeValue: form.command.trim().replace(/^\/+/, "").toLowerCase(),
      priority: 10,
    });
  }

  if (form.userOpenId.trim()) {
    routes.push({
      scopeType: "user",
      scopeValue: form.userOpenId.trim(),
      priority: 30,
    });
  }

  if (form.isDefault) {
    routes.push({ scopeType: "default", scopeValue: "default", priority: 100 });
  }

  return routes;
}

export function AgentManager() {
  const [agents, setAgents] = useState<UserAgent[]>([]);
  const [capabilityGroups, setCapabilityGroups] = useState<CapabilityGroup[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [form, setForm] = useState<AgentForm>(emptyForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const selectedIdRef = useRef<number | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.id === selectedId) ?? null,
    [agents, selectedId],
  );

  const mcpSelectOptions = useMemo<MultiSelectOption[]>(
    () =>
      mcpServers.map((server) => ({
        id: server.id,
        label: server.name,
        badge: server.lastValidationStatus,
      })),
    [mcpServers],
  );

  const capabilitySelectOptions = useMemo<MultiSelectOption<string>[]>(
    () =>
      capabilityGroups.map((group) => ({
        id: group.key,
        label: group.name,
        description: group.description,
        badge: group.requiresFeishuUserAuth ? "需授权" : undefined,
      })),
    [capabilityGroups],
  );

  const agentMetrics = useMemo(
    () => ({
      total: agents.length,
      defaults: agents.filter((agent) =>
        agent.routes.some((route) => route.scopeType === "default"),
      ).length,
      routed: agents.filter((agent) =>
        agent.routes.some((route) => route.scopeType !== "default"),
      ).length,
    }),
    [agents],
  );

  useEffect(() => {
    let ignore = false;

    async function loadAgents(selectAgentId?: number) {
      try {
        const response = await fetch("/api/agents");
        const data = (await response.json()) as AgentsResponse | { error: string };

        if (ignore) {
          return;
        }

        if (!response.ok || "error" in data) {
          setError("error" in data ? data.error : "读取 Agent 失败");
          return;
        }

        setAgents(data.agents);
        setCapabilityGroups(data.capabilityGroups);
        setMcpServers(data.mcpServers);

        const preferId = selectAgentId ?? selectedIdRef.current;
        const nextAgent = preferId
          ? data.agents.find((agent) => agent.id === preferId) ?? null
          : null;

        if (nextAgent) {
          setSelectedId(nextAgent.id);
          setForm(toForm(nextAgent));
        } else if (!selectedIdRef.current) {
          setSelectedId(null);
          setForm(emptyForm);
        }
      } catch {
        if (!ignore) {
          setError("读取 Agent 失败");
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    void loadAgents();

    const unsubscribe = subscribeAgentsChanged((detail) => {
      if (!ignore) {
        void loadAgents(detail?.selectAgentId);
      }
    });

    return () => {
      ignore = true;
      unsubscribe();
    };
  }, []);

  function openCreateEditor() {
    setSelectedId(null);
    setForm(emptyForm);
    setError(null);
    setMessage(null);
    setIsEditorOpen(true);
  }

  function openEditEditor(agent: UserAgent) {
    setSelectedId(agent.id);
    setForm(toForm(agent));
    setError(null);
    setMessage(null);
    setIsEditorOpen(true);
  }

  function closeEditor() {
    setIsEditorOpen(false);
    setError(null);
    setMessage(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setIsSaving(true);

    const payload = {
      slug: form.slug,
      name: form.name,
      description: form.description,
      instructions: form.instructions,
      capabilityGroups: form.capabilityGroups,
      installedMcpServerIds: form.installedMcpServerIds,
      routes: buildRoutes(form),
    };

    try {
      const response = await fetch(
        selectedAgent ? `/api/agents/${selectedAgent.id}` : "/api/agents",
        {
          method: selectedAgent ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json()) as AgentsResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "保存失败");
        return;
      }

      setAgents(data.agents);
      setCapabilityGroups(data.capabilityGroups);
      setMcpServers(data.mcpServers);
      const savedAgent =
        data.agents.find((agent) => agent.slug === payload.slug) ?? data.agents[0] ?? null;
      setSelectedId(savedAgent?.id ?? null);
      setForm(savedAgent ? toForm(savedAgent) : emptyForm);
      setMessage(selectedAgent ? "Agent 已更新" : "Agent 已创建");
      setIsEditorOpen(true);
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteSelectedAgent() {
    if (!selectedAgent) {
      return;
    }

    setError(null);
    setMessage(null);
    setIsSaving(true);

    try {
      const response = await fetch(`/api/agents/${selectedAgent.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as AgentsResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "删除失败");
        return;
      }

      setAgents(data.agents);
      setCapabilityGroups(data.capabilityGroups);
      setMcpServers(data.mcpServers);
      const nextAgent = data.agents[0] ?? null;
      setSelectedId(nextAgent?.id ?? null);
      setForm(nextAgent ? toForm(nextAgent) : emptyForm);
      setMessage("Agent 已删除");
      setIsEditorOpen(false);
    } catch {
      setError("删除失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  function agentCardBadge(agent: UserAgent) {
    if (agent.routes.some((route) => route.scopeType === "default")) {
      return "默认";
    }

    if (agent.routes.length > 0) {
      return "已启用";
    }

    return undefined;
  }

  return (
    <div className="flex flex-col gap-8">
      <WorkspaceHero
        actions={
          <>
            <Button onClick={openCreateEditor} size="lg" type="button">
              <PlusIcon className="size-4" />
              新建 Agent
            </Button>
            <Link
              className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              href="/feishu"
            >
              先检查飞书授权
            </Link>
          </>
        }
        aside={
          <div className="space-y-3">
            {[
              { label: "Prompt", value: "定义角色、边界与语气" },
              { label: "Routing", value: "配置默认路由、/命令或用户绑定" },
              { label: "Tools", value: "挂载飞书能力组与 MCP 外部工具" },
            ].map((item) => (
              <div className="rounded-2xl border border-border bg-background/80 px-4 py-3" key={item.label}>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  {item.label}
                </p>
                <p className="mt-1 text-sm leading-6 text-foreground">{item.value}</p>
              </div>
            ))}
          </div>
        }
        description="这里不是简单的 Agent 列表，而是一个工作台。你可以为每个 Agent 定义指令、路由、能力组和外部工具，并保持默认 Agent 与定向 Agent 的边界清晰。"
        eyebrow="Agent Studio"
        title="把 Agent 从零散配置，整理成可运营的控制面。"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <WorkspaceStat
          detail="当前账号下已创建的自定义 Agent 总数。"
          label="Inventory"
          value={String(agentMetrics.total)}
        />
        <WorkspaceStat
          detail="承担兜底角色的默认 Agent 数量。"
          label="Defaults"
          value={String(agentMetrics.defaults)}
        />
        <WorkspaceStat
          detail="已经配置过命令或用户路由的 Agent 数量。"
          label="Routes"
          value={String(agentMetrics.routed)}
        />
      </div>

      <WorkspaceSection
        action={
          <Button onClick={openCreateEditor} type="button" variant="outline">
            新建 Agent
          </Button>
        }
        description="卡片只展示决策所需摘要：名称、slug、状态和一段描述。编辑细节在抽屉弹窗里完成。"
        title="Agent Inventory"
      >

      {isLoading ? (
        <p className="rounded-3xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          加载中...
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <ConfigGridAddCard label="新建 Agent" onClick={openCreateEditor} />
          {agents.map((agent) => (
            <ConfigGridCard
              badge={agentCardBadge(agent)}
              badgeVariant={
                agent.routes.some((route) => route.scopeType === "default")
                  ? "success"
                  : "default"
              }
              description={agent.description}
              iconLabel={agent.name}
              key={agent.id}
              onClick={() => openEditEditor(agent)}
              subtitle={`/${agent.slug}`}
              title={agent.name}
            />
          ))}
        </div>
      )}
      </WorkspaceSection>

      <ConfigEditorDialog
        description={
          selectedAgent
            ? "编辑指令、能力组、MCP 与路由规则。"
            : "创建新的飞书 Agent 配置。"
        }
        onOpenChange={(open) => {
          if (!open) {
            closeEditor();
          } else {
            setIsEditorOpen(true);
          }
        }}
        open={isEditorOpen}
        title={selectedAgent ? selectedAgent.name : "新建 Agent"}
      >
        <form className="grid gap-5" onSubmit={onSubmit}>
          {selectedAgent ? (
            <div className="flex justify-end">
              <button
                className="h-9 rounded-xl border border-red-200 px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
                onClick={deleteSelectedAgent}
                type="button"
              >
                删除 Agent
              </button>
            </div>
          ) : null}

        <WorkspacePanel className="grid gap-4 border-none bg-background/70 p-5 shadow-none md:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-4">
            <BotIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Identity</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              名称、slug 和描述定义这个 Agent 在工作区里的身份。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <RouteIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Routing</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              通过默认路由、命令或用户 Open ID 把请求落到正确 Agent。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <SparklesIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Capability</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              飞书能力组和 MCP 外部工具决定它实际能做什么。
            </p>
          </div>
        </WorkspacePanel>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">名称</span>
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
              onChange={(event) =>
                setForm((current) => ({ ...current, name: event.target.value }))
              }
              required
              value={form.name}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">Slug</span>
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
              onChange={(event) =>
                setForm((current) => ({ ...current, slug: event.target.value }))
              }
              placeholder="sales"
              required
              value={form.slug}
            />
          </label>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">描述</span>
          <input
            className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            onChange={(event) =>
              setForm((current) => ({ ...current, description: event.target.value }))
            }
            value={form.description}
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">System Instructions</span>
          <AgentInstructionsEditor
            agents={agents}
            excludeAgentId={selectedId}
            onChange={(instructions) =>
              setForm((current) => ({ ...current, instructions }))
            }
            required
            value={form.instructions}
          />
        </label>

        <section className="grid gap-3 border-t border-border pt-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                能力组
              </h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                从列表中选择要挂载到当前 Agent 的内置能力。
              </p>
            </div>
            <Link
              className="shrink-0 text-sm font-medium text-foreground underline-offset-4 hover:underline"
              href="/feishu"
            >
              飞书授权
            </Link>
          </div>

          {capabilityGroups.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无可用能力组。</p>
          ) : (
            <MultiSelectDropdown
              emptyLabel="未启用能力"
              menuLabel="选择能力组"
              onChange={(selectedKeys) =>
                setForm((current) => ({
                  ...current,
                  capabilityGroups: selectedKeys,
                }))
              }
              options={capabilitySelectOptions}
              selectedIds={form.capabilityGroups}
              triggerLabel="选择能力"
            />
          )}
        </section>

        <section className="grid gap-3 border-t border-border pt-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                MCP 外部能力
              </h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                从列表中选择要挂载到当前 Agent 的 MCP 连接。
              </p>
            </div>
            <Link
              className="shrink-0 text-sm font-medium text-foreground underline-offset-4 hover:underline"
              href="/mcp"
            >
              管理 MCP
            </Link>
          </div>

          {mcpServers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              还没有 MCP 连接，请先在 MCP 页面创建。
            </p>
          ) : (
            <MultiSelectDropdown
              emptyLabel="未安装 MCP"
              menuLabel="选择 MCP 连接"
              onChange={(selectedIds) =>
                setForm((current) => ({
                  ...current,
                  installedMcpServerIds: selectedIds,
                }))
              }
              options={mcpSelectOptions}
              selectedIds={form.installedMcpServerIds}
              triggerLabel="选择 MCP"
            />
          )}
        </section>

        <div className="grid gap-4 border-t border-border pt-5 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">/命令</span>
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
              onChange={(event) =>
                setForm((current) => ({ ...current, command: event.target.value }))
              }
              placeholder="sales"
              value={form.command}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">用户 Open ID</span>
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  userOpenId: event.target.value,
                }))
              }
              placeholder="ou_xxx"
              value={form.userOpenId}
            />
          </label>
        </div>

        <label className="flex w-fit items-center gap-3 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
          <input
            checked={form.isDefault}
            className="size-4 accent-[color:var(--primary)]"
            onChange={(event) =>
              setForm((current) => ({ ...current, isDefault: event.target.checked }))
            }
            type="checkbox"
          />
          默认 Agent
        </label>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

          <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
            <Button onClick={closeEditor} type="button" variant="outline">
              取消
            </Button>
            <Button disabled={isSaving} type="submit">
              {isSaving ? "保存中..." : selectedAgent ? "保存修改" : "创建 Agent"}
            </Button>
          </div>
        </form>
      </ConfigEditorDialog>
    </div>
  );
}
