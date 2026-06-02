"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { CableIcon, PlugZapIcon, ShieldCheckIcon, TestTube2Icon } from "lucide-react";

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
  WorkspaceSection,
  WorkspaceStat,
} from "@/components/workspace-ui";
import { notifyAgentsChanged } from "@/lib/agents-sync";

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

  const metrics = useMemo(
    () => ({
      total: servers.length,
      active: servers.filter((server) => server.lastValidationStatus === "success").length,
      linked: servers.filter((server) => (server.linkedAgentIds?.length ?? 0) > 0).length,
    }),
    [servers],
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

  async function saveAgentLinks(
    nextAgentIds: number[],
    previousAgentIds: number[],
  ) {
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
        setLinkedAgentIds(previousAgentIds);
        setError("error" in data ? data.error : "更新 Agent 关联失败");
        return;
      }

      applyMcpPayload(data, setServers, setAgents);
      const updatedServer =
        data.mcpServers.find((server) => server.id === selectedServer.id) ?? null;
      setLinkedAgentIds(updatedServer?.linkedAgentIds ?? nextAgentIds);
      notifyAgentsChanged();
      setMessage("已保存，对应 Agent 的 MCP 挂载已自动更新");
    } catch {
      setLinkedAgentIds(previousAgentIds);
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
    <div className="flex flex-col gap-8">
      <WorkspaceHero
        actions={
          <Button onClick={openCreateEditor} size="lg" type="button">
            <PlugZapIcon className="size-4" />
            新建连接
          </Button>
        }
        aside={
          <div className="space-y-3">
            {[
              { label: "Endpoint", value: "接入 MCP 服务地址和鉴权信息" },
              { label: "Validation", value: "主动校验可用工具和错误信息" },
              { label: "Assignment", value: "把连接挂到真正需要它的 Agent" },
            ].map((item) => (
              <div className="rounded-2xl border border-border bg-background px-4 py-3" key={item.label}>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  {item.label}
                </p>
                <p className="mt-1 text-sm leading-6 text-foreground">{item.value}</p>
              </div>
            ))}
          </div>
        }
        description="把 MCP 当成一个集成层，而不是随便填个 URL。这里需要管理连接信息、验证结果和 Agent 安装范围，避免工具接入失控。"
        eyebrow="External Integrations"
        title="让外部工具接入也有自己的控制台。"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <WorkspaceStat detail="当前已登记的 MCP 连接总数。" label="Connections" value={String(metrics.total)} />
        <WorkspaceStat detail="最近一次校验成功的连接数量。" label="Healthy" value={String(metrics.active)} />
        <WorkspaceStat detail="至少挂载到一个 Agent 的连接数量。" label="Assigned" value={String(metrics.linked)} />
      </div>

      <WorkspaceSection
        action={
          <Button onClick={openCreateEditor} type="button" variant="outline">
            新建连接
          </Button>
        }
        description="列表里展示每个连接的主机、状态与摘要，编辑细节和 Agent 关联通过弹窗完成。"
        title="Connection Inventory"
      >

      {isLoading ? (
        <p className="rounded-3xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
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
      </WorkspaceSection>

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
              <Button
                disabled={isSaving}
                onClick={validateSelectedServer}
                type="button"
                variant="outline"
              >
                <TestTube2Icon className="size-4" />
                测试连接
              </Button>
              <button
                className="h-9 rounded-xl border border-red-200 px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
                onClick={deleteSelectedServer}
                type="button"
              >
                删除连接
              </button>
            </div>
          ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-border bg-background p-4">
            <CableIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Address</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              明确 MCP 服务地址、网络位置和鉴权方式。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <ShieldCheckIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Auth</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Bearer Token 或自定义 Header 都按连接级别保存。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <PlugZapIcon className="size-4 text-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">Install</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              连接建立后，再把它挂载到需要它的 Agent。
            </p>
          </div>
        </div>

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
            <span className="text-sm font-medium text-foreground">鉴权方式</span>
            <select
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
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
          <span className="text-sm font-medium text-foreground">MCP URL</span>
          <input
            className="h-11 rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
            onChange={(event) =>
              setForm((current) => ({ ...current, serverUrl: event.target.value }))
            }
            placeholder="https://example.com/mcp"
            required
            value={form.serverUrl}
          />
        </label>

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

        {selectedServer ? (
          <section className="grid gap-2 rounded-2xl border border-border bg-background p-4">
            <div>
              <p className="text-sm font-medium text-foreground">关联 Agent</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                选择 Agent 后会立即保存，并同步到 Agent 配置，无需再去 Agent 页点保存。
              </p>
            </div>
            {agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">还没有 Agent 可关联。</p>
            ) : (
              <MultiSelectDropdown
                isLoading={isLinkingAgents}
                emptyLabel="未关联 Agent"
                menuLabel="选择 Agent"
                onChange={(nextIds) => {
                  const previousIds = linkedAgentIds;
                  setLinkedAgentIds(nextIds);
                  void saveAgentLinks(nextIds, previousIds);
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
            <span className="text-sm font-medium text-foreground">Bearer Token</span>
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/40"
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
            <span className="text-sm font-medium text-foreground">自定义 Headers</span>
            <textarea
              className="min-h-36 resize-y rounded-2xl border border-border bg-background px-3 py-3 font-mono text-sm leading-6 text-foreground outline-none transition-colors focus:border-foreground/40"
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
          <div className="rounded-2xl border border-border bg-background px-4 py-3 text-sm text-muted-foreground">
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
          <p className="text-sm text-muted-foreground">{validationSummary}</p>
        ) : null}

        <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <Button onClick={closeEditor} type="button" variant="outline">
            取消
          </Button>
          <Button disabled={isSaving} type="submit">
            {isSaving ? "保存中..." : selectedServer ? "保存修改" : "创建连接"}
          </Button>
        </div>
      </form>
      </ConfigEditorDialog>
    </div>
  );
}
