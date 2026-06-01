"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import Link from "next/link";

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
};

type AgentForm = {
  slug: string;
  name: string;
  description: string;
  instructions: string;
  command: string;
  chatId: string;
  userOpenId: string;
  isDefault: boolean;
  capabilityGroups: string[];
  installedMcpServerIds: number[];
};

type AgentMentionState = {
  start: number;
  end: number;
  query: string;
};

const emptyForm: AgentForm = {
  slug: "",
  name: "",
  description: "",
  instructions:
    "你是一个飞书机器人助手。\n\n要求：\n- 用中文简洁回答\n- 不确定时直接说明\n- 不要编造事实",
  command: "",
  chatId: "",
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
    chatId: getRouteValue(agent, "chat"),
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

  if (form.chatId.trim()) {
    routes.push({ scopeType: "chat", scopeValue: form.chatId.trim(), priority: 20 });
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

function routeLabel(route: AgentRoute) {
  const labels: Record<ScopeType, string> = {
    command: "/命令",
    chat: "群聊",
    user: "用户",
    default: "默认",
  };

  return `${labels[route.scopeType]} · ${route.scopeValue}`;
}

function getAgentMentionState(value: string, cursorPosition: number) {
  const prefix = value.slice(0, cursorPosition);
  const match = prefix.match(/(^|\s)\/([a-zA-Z0-9_-]*)$/);

  if (!match || match.index === undefined) {
    return null;
  }

  return {
    start: match.index + match[1].length,
    end: cursorPosition,
    query: match[2].toLowerCase(),
  };
}

export function AgentManager() {
  const instructionsRef = useRef<HTMLTextAreaElement | null>(null);
  const [agents, setAgents] = useState<UserAgent[]>([]);
  const [capabilityGroups, setCapabilityGroups] = useState<CapabilityGroup[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [feishuOAuthStatus, setFeishuOAuthStatus] =
    useState<FeishuOAuthStatus | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<AgentForm>(emptyForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [agentMention, setAgentMention] = useState<AgentMentionState | null>(null);
  const [agentMentionIndex, setAgentMentionIndex] = useState(0);

  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.id === selectedId) ?? null,
    [agents, selectedId],
  );

  const agentMentionOptions = useMemo(() => {
    if (!agentMention) {
      return [];
    }

    const query = agentMention.query;
    return agents
      .filter((agent) => agent.id !== selectedId)
      .filter((agent) => {
        if (!query) {
          return true;
        }

        return [agent.slug, agent.name, agent.description ?? ""].some((value) =>
          value.toLowerCase().includes(query),
        );
      })
      .slice(0, 8);
  }, [agentMention, agents, selectedId]);

  useEffect(() => {
    let ignore = false;

    async function loadAgents() {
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
        if (data.agents[0]) {
          setSelectedId(data.agents[0].id);
          setForm(toForm(data.agents[0]));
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

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadFeishuOAuthStatus() {
      try {
        const response = await fetch("/api/feishu/oauth/status");
        const data = (await response.json()) as FeishuOAuthResponse;

        if (!ignore && response.ok && isFeishuOAuthStatus(data)) {
          setFeishuOAuthStatus(data);
        }
      } catch {
        if (!ignore) {
          setFeishuOAuthStatus({ connected: false });
        }
      }
    }

    void loadFeishuOAuthStatus();

    return () => {
      ignore = true;
    };
  }, []);

  function startCreate() {
    setSelectedId(null);
    setForm(emptyForm);
    setError(null);
    setMessage(null);
  }

  function selectAgent(agent: UserAgent) {
    setSelectedId(agent.id);
    setForm(toForm(agent));
    setError(null);
    setMessage(null);
    setAgentMention(null);
  }

  function updateInstructions(value: string, cursorPosition: number) {
    setForm((current) => ({
      ...current,
      instructions: value,
    }));
    setAgentMention(getAgentMentionState(value, cursorPosition));
    setAgentMentionIndex(0);
  }

  function insertAgentMention(agent: UserAgent) {
    if (!agentMention) {
      return;
    }

    const replacement = `@agent:${agent.slug}`;
    const nextInstructions = [
      form.instructions.slice(0, agentMention.start),
      replacement,
      " ",
      form.instructions.slice(agentMention.end),
    ].join("");
    const nextCursorPosition = agentMention.start + replacement.length + 1;

    setForm((current) => ({
      ...current,
      instructions: nextInstructions,
    }));
    setAgentMention(null);

    window.setTimeout(() => {
      instructionsRef.current?.focus();
      instructionsRef.current?.setSelectionRange(
        nextCursorPosition,
        nextCursorPosition,
      );
    }, 0);
  }

  function onInstructionsKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!agentMention) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setAgentMention(null);
      return;
    }

    if (agentMentionOptions.length === 0) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setAgentMentionIndex((current) => (current + 1) % agentMentionOptions.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setAgentMentionIndex(
        (current) =>
          (current - 1 + agentMentionOptions.length) % agentMentionOptions.length,
      );
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      insertAgentMention(agentMentionOptions[agentMentionIndex] ?? agentMentionOptions[0]);
    }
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
    } catch {
      setError("删除失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  function toggleCapabilityGroup(groupKey: string, checked: boolean) {
    setForm((current) => ({
      ...current,
      capabilityGroups: checked
        ? [...new Set([...current.capabilityGroups, groupKey])]
        : current.capabilityGroups.filter((key) => key !== groupKey),
    }));
  }

  function toggleMcpServer(serverId: number, checked: boolean) {
    setForm((current) => ({
      ...current,
      installedMcpServerIds: checked
        ? [...new Set([...current.installedMcpServerIds, serverId])]
        : current.installedMcpServerIds.filter((id) => id !== serverId),
    }));
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <aside className="flex min-h-[calc(100vh-9rem)] flex-col border-r border-zinc-200 pr-0 dark:border-zinc-800 lg:pr-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-zinc-500">Agent Studio</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              自定义 Agent
            </h1>
          </div>
          <button
            className="h-10 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
            onClick={startCreate}
            type="button"
          >
            新建
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          {isLoading ? (
            <p className="rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
              加载中...
            </p>
          ) : agents.length === 0 ? (
            <p className="rounded-md border border-dashed border-zinc-300 px-4 py-6 text-sm leading-6 text-zinc-500 dark:border-zinc-700">
              还没有 Agent
            </p>
          ) : (
            agents.map((agent) => (
              <button
                key={agent.id}
                className={`rounded-md border p-4 text-left transition-colors ${
                  selectedId === agent.id
                    ? "border-zinc-900 bg-white shadow-sm dark:border-zinc-200 dark:bg-zinc-950"
                    : "border-zinc-200 bg-transparent hover:bg-white dark:border-zinc-800 dark:hover:bg-zinc-950"
                }`}
                onClick={() => selectAgent(agent)}
                type="button"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-zinc-950 dark:text-zinc-50">
                      {agent.name}
                    </p>
                    <p className="mt-1 font-mono text-xs text-zinc-500">
                      /{agent.slug}
                    </p>
                  </div>
                  <span className="rounded-sm bg-zinc-100 px-2 py-1 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
                    {agent.routes.length}
                  </span>
                </div>
                {agent.description ? (
                  <p className="mt-3 line-clamp-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {agent.description}
                  </p>
                ) : null}
                {agent.routes.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {agent.routes.map((route) => (
                      <span
                        key={route.id}
                        className="rounded-sm bg-zinc-100 px-2 py-1 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        {routeLabel(route)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </button>
            ))
          )}
        </div>
      </aside>

      <form
        className="grid gap-5 rounded-lg border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950 sm:p-6"
        onSubmit={onSubmit}
      >
        <div className="flex flex-col gap-2 border-b border-zinc-200 pb-5 dark:border-zinc-800 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-medium text-zinc-500">
              {selectedAgent ? "编辑" : "新建"}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {selectedAgent?.name ?? "Agent 配置"}
            </h2>
          </div>
          {selectedAgent ? (
            <button
              className="h-10 rounded-md border border-red-200 px-4 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
              disabled={isSaving}
              onClick={deleteSelectedAgent}
              type="button"
            >
              删除
            </button>
          ) : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              名称
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({ ...current, name: event.target.value }))
              }
              required
              value={form.name}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Slug
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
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
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            描述
          </span>
          <input
            className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
            onChange={(event) =>
              setForm((current) => ({ ...current, description: event.target.value }))
            }
            value={form.description}
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            System Instructions
          </span>
          <div className="relative">
            <textarea
              className="min-h-56 w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-3 text-sm leading-6 text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onBlur={() => window.setTimeout(() => setAgentMention(null), 120)}
              onChange={(event) =>
                updateInstructions(event.target.value, event.target.selectionStart)
              }
              onClick={(event) =>
                {
                  setAgentMention(
                    getAgentMentionState(
                      event.currentTarget.value,
                      event.currentTarget.selectionStart,
                    ),
                  );
                  setAgentMentionIndex(0);
                }
              }
              onKeyUp={(event) =>
                setAgentMention(
                  getAgentMentionState(
                    event.currentTarget.value,
                    event.currentTarget.selectionStart,
                  ),
                )
              }
              onKeyDown={onInstructionsKeyDown}
              ref={instructionsRef}
              required
              value={form.instructions}
            />
            {agentMention ? (
              <div className="absolute left-3 right-3 top-full z-20 mt-2 overflow-hidden rounded-md border border-zinc-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
                {agentMentionOptions.length > 0 ? (
                  agentMentionOptions.map((agent, index) => (
                    <button
                      className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm transition-colors ${
                        index === agentMentionIndex
                          ? "bg-zinc-100 dark:bg-zinc-900"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                      }`}
                      key={agent.id}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insertAgentMention(agent);
                      }}
                      type="button"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-zinc-950 dark:text-zinc-50">
                          {agent.name}
                        </span>
                        {agent.description ? (
                          <span className="mt-1 line-clamp-1 block text-xs text-zinc-500">
                            {agent.description}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-zinc-500">
                        @agent:{agent.slug}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-zinc-500">
                    没有匹配的 Agent
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </label>

        <section className="grid gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                能力组
              </h3>
              <p className="mt-1 text-sm leading-6 text-zinc-500">
                为当前 Agent 挂载可调用工具。飞书文档能力需要完成用户授权。
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <span
                className={`rounded-sm px-2 py-1 text-xs ${
                  feishuOAuthStatus?.connected
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                {feishuOAuthStatus?.connected ? "飞书文档已授权" : "飞书文档未授权"}
              </span>
              <Link
                className="text-sm font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-50"
                href="/api/feishu/oauth/start"
              >
                {feishuOAuthStatus?.connected ? "重新授权" : "授权飞书文档"}
              </Link>
            </div>
          </div>

          <div className="grid gap-3">
            {capabilityGroups.map((group) => (
              <label
                className="flex items-start gap-3 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800"
                key={group.key}
              >
                <input
                  checked={form.capabilityGroups.includes(group.key)}
                  className="mt-1 size-4 accent-zinc-900"
                  onChange={(event) =>
                    toggleCapabilityGroup(group.key, event.target.checked)
                  }
                  type="checkbox"
                />
                <span>
                  <span className="font-medium text-zinc-950 dark:text-zinc-50">
                    {group.name}
                  </span>
                  <span className="mt-1 block leading-6 text-zinc-500">
                    {group.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="grid gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                已安装 MCP
              </h3>
              <p className="mt-1 text-sm leading-6 text-zinc-500">
                给当前 Agent 挂载用户自定义的远程 MCP 外部能力。
              </p>
            </div>
            <Link
              className="text-sm font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-50"
              href="/mcp"
            >
              管理 MCP 连接
            </Link>
          </div>

          {mcpServers.length === 0 ? (
            <p className="rounded-md border border-dashed border-zinc-300 px-4 py-4 text-sm leading-6 text-zinc-500 dark:border-zinc-700">
              还没有可安装的 MCP 连接，先去 MCP 管理页创建一个远程连接。
            </p>
          ) : (
            <div className="grid gap-3">
              {mcpServers.map((server) => (
                <label
                  className="flex items-start gap-3 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800"
                  key={server.id}
                >
                  <input
                    checked={form.installedMcpServerIds.includes(server.id)}
                    className="mt-1 size-4 accent-zinc-900"
                    onChange={(event) =>
                      toggleMcpServer(server.id, event.target.checked)
                    }
                    type="checkbox"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-zinc-950 dark:text-zinc-50">
                        {server.name}
                      </span>
                      <span
                        className={`rounded-sm px-2 py-1 text-xs ${
                          server.lastValidationStatus === "success"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : server.lastValidationStatus === "error"
                              ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300"
                        }`}
                      >
                        {server.lastValidationStatus === "success"
                          ? "连接正常"
                          : server.lastValidationStatus === "error"
                            ? "最近校验失败"
                            : "未校验"}
                      </span>
                    </span>
                    <span className="mt-1 block break-all font-mono text-xs text-zinc-500">
                      {server.serverUrl}
                    </span>
                    {server.description ? (
                      <span className="mt-2 block leading-6 text-zinc-500">
                        {server.description}
                      </span>
                    ) : null}
                    {server.lastValidationError ? (
                      <span className="mt-2 block text-xs leading-5 text-red-600 dark:text-red-400">
                        {server.lastValidationError}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-4 border-t border-zinc-200 pt-5 dark:border-zinc-800 md:grid-cols-3">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              /命令
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({ ...current, command: event.target.value }))
              }
              placeholder="sales"
              value={form.command}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              群 Chat ID
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({ ...current, chatId: event.target.value }))
              }
              placeholder="oc_xxx"
              value={form.chatId}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              用户 Open ID
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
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

        <label className="flex w-fit items-center gap-3 rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-800 dark:border-zinc-800 dark:text-zinc-200">
          <input
            checked={form.isDefault}
            className="size-4 accent-zinc-900"
            onChange={(event) =>
              setForm((current) => ({ ...current, isDefault: event.target.checked }))
            }
            type="checkbox"
          />
          默认 Agent
        </label>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            className="h-11 rounded-md border border-zinc-300 px-5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
            onClick={startCreate}
            type="button"
          >
            清空
          </button>
          <button
            className="h-11 rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
            disabled={isSaving}
            type="submit"
          >
            {isSaving ? "保存中..." : selectedAgent ? "保存修改" : "创建 Agent"}
          </button>
        </div>
      </form>
    </main>
  );
}
