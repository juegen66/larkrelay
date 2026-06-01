"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import {
  ConfigEditorDialog,
  ConfigGridAddCard,
  ConfigGridCard,
} from "@/components/config-grid";
import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/multi-select-dropdown";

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
  linkedAgentIds?: number[];
};

type AgentSummary = {
  id: number;
  slug: string;
  name: string;
};

type McpServersResponse = {
  mcpServers: McpServer[];
  agents?: AgentSummary[];
  validation?: {
    ok: boolean;
    toolCount: number;
    toolNames: string[];
    errors: string[];
  };
};

type McpForm = {
  name: string;
  description: string;
  serverUrl: string;
  authType: "none" | "bearer_token" | "custom_headers";
  bearerToken: string;
  customHeadersText: string;
};

const emptyForm: McpForm = {
  name: "",
  description: "",
  serverUrl: "",
  authType: "none",
  bearerToken: "",
  customHeadersText: "",
};

function toForm(server: McpServer): McpForm {
  return {
    name: server.name,
    description: server.description ?? "",
    serverUrl: server.serverUrl,
    authType: server.authType,
    bearerToken: "",
    customHeadersText: "",
  };
}

function formatServerHost(serverUrl: string) {
  try {
    return new URL(serverUrl).hostname;
  } catch {
    return serverUrl;
  }
}

function parseCustomHeaders(input: string) {
  return Object.fromEntries(
    input
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf(":");
        if (index === -1) {
          return [line, ""];
        }

        return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
      })
      .filter(([key, value]) => key.length > 0 && value.length > 0),
  );
}

function applyMcpPayload(
  data: McpServersResponse,
  setServers: (servers: McpServer[]) => void,
  setAgents: (agents: AgentSummary[]) => void,
) {
  setServers(data.mcpServers);
  if (data.agents) {
    setAgents(data.agents);
  }
}

export function McpManager() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [linkedAgentIds, setLinkedAgentIds] = useState<number[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [form, setForm] = useState<McpForm>(emptyForm);
  const [validationSummary, setValidationSummary] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isLinkingAgents, setIsLinkingAgents] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const selectedServer = useMemo(
    () => servers.find((server) => server.id === selectedId) ?? null,
    [servers, selectedId],
  );

  const agentOptions = useMemo<MultiSelectOption[]>(
    () =>
      agents.map((agent) => ({
        id: agent.id,
        label: agent.name,
        description: `@agent:${agent.slug}`,
      })),
    [agents],
  );

  useEffect(() => {
    let ignore = false;

    async function loadServers() {
      try {
        const response = await fetch("/api/mcp/servers");
        const data = (await response.json()) as McpServersResponse | { error: string };

        if (ignore) {
          return;
        }

        if (!response.ok || "error" in data) {
          setError("error" in data ? data.error : "读取 MCP 连接失败");
          return;
        }

        applyMcpPayload(data, setServers, setAgents);
      } catch {
        if (!ignore) {
          setError("读取 MCP 连接失败");
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    void loadServers();

    return () => {
      ignore = true;
    };
  }, []);

  function openCreateEditor() {
    setSelectedId(null);
    setForm(emptyForm);
    setLinkedAgentIds([]);
    setValidationSummary(null);
    setError(null);
    setMessage(null);
    setIsEditorOpen(true);
  }

  function openEditEditor(server: McpServer) {
    setSelectedId(server.id);
    setForm(toForm(server));
    setLinkedAgentIds(server.linkedAgentIds ?? []);
    setValidationSummary(null);
    setError(null);
    setMessage(null);
    setIsEditorOpen(true);
  }

  function closeEditor() {
    setIsEditorOpen(false);
    setError(null);
    setMessage(null);
    setValidationSummary(null);
  }

  async function saveAgentLinks(nextAgentIds: number[]) {
    if (!selectedServer) {
      return;
    }

    setIsLinkingAgents(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch(`/api/mcp/servers/${selectedServer.id}/agents`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentIds: nextAgentIds }),
      });
      const data = (await response.json()) as McpServersResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "更新 Agent 关联失败");
        return;
      }

      applyMcpPayload(data, setServers, setAgents);
      const updatedServer =
        data.mcpServers.find((server) => server.id === selectedServer.id) ?? null;
      setLinkedAgentIds(updatedServer?.linkedAgentIds ?? nextAgentIds);
      setMessage("Agent 关联已更新");
    } catch {
      setError("更新 Agent 关联失败，请稍后重试");
    } finally {
      setIsLinkingAgents(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setValidationSummary(null);
    setIsSaving(true);

    const payload = {
      name: form.name,
      description: form.description,
      serverUrl: form.serverUrl,
      authType: form.authType,
      bearerToken: form.authType === "bearer_token" ? form.bearerToken : undefined,
      customHeaders:
        form.authType === "custom_headers"
          ? parseCustomHeaders(form.customHeadersText)
          : undefined,
    };

    try {
      const response = await fetch(
        selectedServer ? `/api/mcp/servers/${selectedServer.id}` : "/api/mcp/servers",
        {
          method: selectedServer ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json()) as McpServersResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "保存失败");
        return;
      }

      applyMcpPayload(data, setServers, setAgents);
      const savedServer =
        data.mcpServers.find((server) => server.serverUrl === payload.serverUrl) ??
        data.mcpServers[0] ??
        null;
      setSelectedId(savedServer?.id ?? null);
      setForm(savedServer ? toForm(savedServer) : emptyForm);
      setLinkedAgentIds(savedServer?.linkedAgentIds ?? []);
      setMessage(selectedServer ? "MCP 连接已更新" : "MCP 连接已创建");
      setIsEditorOpen(true);
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteSelectedServer() {
    if (!selectedServer) {
      return;
    }

    setError(null);
    setMessage(null);
    setValidationSummary(null);
    setIsSaving(true);

    try {
      const response = await fetch(`/api/mcp/servers/${selectedServer.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as McpServersResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "删除失败");
        return;
      }

      applyMcpPayload(data, setServers, setAgents);
      const nextServer = data.mcpServers[0] ?? null;
      setSelectedId(nextServer?.id ?? null);
      setForm(nextServer ? toForm(nextServer) : emptyForm);
      setLinkedAgentIds(nextServer?.linkedAgentIds ?? []);
      setMessage("MCP 连接已删除");
      setIsEditorOpen(false);
    } catch {
      setError("删除失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  async function validateSelectedServer() {
    if (!selectedServer) {
      return;
    }

    setError(null);
    setMessage(null);
    setValidationSummary(null);
    setIsSaving(true);

    try {
      const response = await fetch(`/api/mcp/servers/${selectedServer.id}/validate`, {
        method: "POST",
      });
      const data = (await response.json()) as McpServersResponse | { error: string };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "校验失败");
        return;
      }

      applyMcpPayload(data, setServers, setAgents);
      const nextServer =
        data.mcpServers.find((server) => server.id === selectedServer.id) ?? null;
      if (nextServer) {
        setForm(toForm(nextServer));
        setLinkedAgentIds(nextServer.linkedAgentIds ?? []);
      }
      setValidationSummary(
        data.validation?.ok
          ? `发现 ${data.validation.toolCount} 个工具：${data.validation.toolNames.join(", ") || "无"}`
          : data.validation?.errors[0] ?? "MCP 校验失败",
      );
      setMessage(data.validation?.ok ? "MCP 连接校验成功" : null);
    } catch {
      setError("校验失败，请稍后重试");
    } finally {
      setIsSaving(false);
    }
  }

  function serverCardBadge(server: McpServer) {
    if (server.lastValidationStatus === "success") {
      return "正常";
    }

    if (server.lastValidationStatus === "error") {
      return "失败";
    }

    return "未校验";
  }

  function serverCardBadgeVariant(server: McpServer) {
    if (server.lastValidationStatus === "success") {
      return "success" as const;
    }

    if (server.lastValidationStatus === "error") {
      return "error" as const;
    }

    return "default" as const;
  }

  return (
    <main className="mx-auto w-full max-w-7xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-zinc-500">External Tools</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            MCP 连接
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
            以卡片总览所有连接，点击进入弹窗配置 URL、鉴权与关联 Agent。
          </p>
        </div>
        <button
          className="h-10 shrink-0 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
          onClick={openCreateEditor}
          type="button"
        >
          新建连接
        </button>
      </div>

      {isLoading ? (
        <p className="mt-8 rounded-xl border border-zinc-200 bg-white px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
          加载中...
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <ConfigGridAddCard label="新建 MCP 连接" onClick={openCreateEditor} />
          {servers.map((server) => (
            <ConfigGridCard
              badge={serverCardBadge(server)}
              badgeVariant={serverCardBadgeVariant(server)}
              description={server.description}
              iconLabel={server.name}
              key={server.id}
              onClick={() => openEditEditor(server)}
              subtitle={formatServerHost(server.serverUrl)}
              title={server.name}
            />
          ))}
        </div>
      )}

      <ConfigEditorDialog
        description={
          selectedServer
            ? "配置连接地址、鉴权方式，并关联要安装的 Agent。"
            : "添加新的 MCP 外部工具连接。"
        }
        onOpenChange={(open) => {
          if (!open) {
            closeEditor();
          } else {
            setIsEditorOpen(true);
          }
        }}
        open={isEditorOpen}
        title={selectedServer ? selectedServer.name : "新建 MCP 连接"}
      >
        <form className="grid gap-5" onSubmit={onSubmit}>
          {selectedServer ? (
            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="h-9 rounded-md border border-zinc-300 px-3 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
                disabled={isSaving}
                onClick={validateSelectedServer}
                type="button"
              >
                测试连接
              </button>
              <button
                className="h-9 rounded-md border border-red-200 px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                disabled={isSaving}
                onClick={deleteSelectedServer}
                type="button"
              >
                删除连接
              </button>
            </div>
          ) : null}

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
              鉴权方式
            </span>
            <select
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  authType: event.target.value as McpForm["authType"],
                }))
              }
              value={form.authType}
            >
              <option value="none">无鉴权</option>
              <option value="bearer_token">Bearer Token</option>
              <option value="custom_headers">自定义 Headers</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            MCP URL
          </span>
          <input
            className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
            onChange={(event) =>
              setForm((current) => ({ ...current, serverUrl: event.target.value }))
            }
            placeholder="https://example.com/mcp"
            required
            value={form.serverUrl}
          />
        </label>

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

        {selectedServer ? (
          <section className="grid gap-2 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
            <div>
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                关联 Agent
              </p>
              <p className="mt-1 text-sm leading-6 text-zinc-500">
                选择安装此 MCP 连接的 Agent，等同于在 Agent 页勾选对应 MCP。
              </p>
            </div>
            {agents.length === 0 ? (
              <p className="text-sm text-zinc-500">还没有 Agent 可关联。</p>
            ) : (
              <MultiSelectDropdown
                disabled={isLinkingAgents}
                emptyLabel="未关联 Agent"
                menuLabel="选择 Agent"
                onChange={(nextIds) => {
                  setLinkedAgentIds(nextIds);
                  void saveAgentLinks(nextIds);
                }}
                options={agentOptions}
                selectedIds={linkedAgentIds}
                triggerLabel="关联 Agent"
              />
            )}
          </section>
        ) : null}

        {form.authType === "bearer_token" ? (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Bearer Token
            </span>
            <input
              className="h-11 rounded-md border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  bearerToken: event.target.value,
                }))
              }
              placeholder={
                selectedServer?.hasAuthConfig
                  ? "更新时请重新输入 Token"
                  : "pat_xxx"
              }
              value={form.bearerToken}
            />
          </label>
        ) : null}

        {form.authType === "custom_headers" ? (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              自定义 Headers
            </span>
            <textarea
              className="min-h-36 resize-y rounded-md border border-zinc-300 bg-white px-3 py-3 font-mono text-sm leading-6 text-zinc-950 outline-none transition-colors focus:border-zinc-900 dark:border-zinc-700 dark:bg-black dark:text-zinc-50"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  customHeadersText: event.target.value,
                }))
              }
              placeholder={
                selectedServer?.hasAuthConfig
                  ? "更新时请重新填写 Header，每行一个：Authorization: Bearer xxx"
                  : "Authorization: Bearer xxx"
              }
              value={form.customHeadersText}
            />
          </label>
        ) : null}

        {selectedServer ? (
          <div className="rounded-md border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <p>最近状态：{selectedServer.lastValidationStatus}</p>
            {selectedServer.lastValidatedAt ? (
              <p className="mt-1">最近校验：{selectedServer.lastValidatedAt}</p>
            ) : null}
            {selectedServer.hasAuthConfig ? (
              <p className="mt-1">当前已保存鉴权配置；修改连接时需重新输入密钥。</p>
            ) : null}
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
        {validationSummary ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">{validationSummary}</p>
        ) : null}

          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800 sm:flex-row sm:justify-end">
            <button
              className="h-11 rounded-md border border-zinc-300 px-5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
              onClick={closeEditor}
              type="button"
            >
              取消
            </button>
            <button
              className="h-11 rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "保存中..." : selectedServer ? "保存修改" : "创建连接"}
            </button>
          </div>
        </form>
      </ConfigEditorDialog>
    </main>
  );
}
