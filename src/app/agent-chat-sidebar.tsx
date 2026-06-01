"use client";

import { Show } from "@clerk/nextjs";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import {
  BotIcon,
  CheckIcon,
  MessageCircleIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { notifyAgentsChanged } from "@/lib/agents-sync";

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import { AgentChatComposer } from "@/app/agent-chat-composer";
import { Button } from "@/components/ui/button";

type ChatPart = {
  type: string;
  text?: string;
  state?: string;
  toolCallId?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

type AgentPayload = {
  slug?: string;
  name?: string;
  description?: string | null;
  instructions?: string;
  capabilityGroups?: string[];
  installedMcpServerIds?: number[];
  routes?: Array<{ scopeType: string; scopeValue: string }>;
};

type WorkspacePayload = {
  agents?: Array<{
    id: number;
    slug: string;
    name: string;
    description?: string | null;
    capabilityGroups?: string[];
    installedMcpServerIds?: number[];
  }>;
  capabilityGroups?: Array<{ key: string; name: string }>;
  mcpServers?: Array<{
    id: number;
    name: string;
    lastValidationStatus?: string;
  }>;
};

function getMessageText(parts: ChatPart[]) {
  return parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readAgentPayload(value: unknown): AgentPayload {
  return isRecord(value) ? (value as AgentPayload) : {};
}

function readWorkspace(value: unknown): WorkspacePayload {
  if (!isRecord(value)) {
    return {};
  }

  if (isRecord(value.workspace)) {
    return value.workspace as WorkspacePayload;
  }

  return value as WorkspacePayload;
}

function ToolCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-3 rounded-2xl border border-border bg-background/90 p-3 text-sm text-foreground">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      {children}
    </div>
  );
}

function AgentSummary({ value }: { value: unknown }) {
  const agent = readAgentPayload(value);

  return (
    <dl className="space-y-1">
      <div>
        <dt className="inline font-medium text-foreground">
          名称：
        </dt>
        <dd className="inline">{agent.name ?? "未命名"}</dd>
      </div>
      <div>
        <dt className="inline font-medium text-foreground">
          slug：
        </dt>
        <dd className="inline font-mono">{agent.slug ?? "-"}</dd>
      </div>
      {agent.description ? (
        <div>
          <dt className="inline font-medium text-foreground">
            描述：
          </dt>
          <dd className="inline">{agent.description}</dd>
        </div>
      ) : null}
      <div>
        <dt className="inline font-medium text-foreground">
          能力：
        </dt>
        <dd className="inline">
          {agent.capabilityGroups?.length
            ? agent.capabilityGroups.join(", ")
            : "无"}
        </dd>
      </div>
      <div>
        <dt className="inline font-medium text-foreground">
          MCP：
        </dt>
        <dd className="inline">
          {agent.installedMcpServerIds?.length
            ? agent.installedMcpServerIds.join(", ")
            : "无"}
        </dd>
      </div>
    </dl>
  );
}

function AgentChangeSummary({ value }: { value: unknown }) {
  const changes = readAgentPayload(value);
  const entries: Array<{ label: string; content: ReactNode }> = [];

  if (changes.name !== undefined) {
    entries.push({ label: "名称", content: changes.name });
  }
  if (changes.slug !== undefined) {
    entries.push({
      label: "slug",
      content: <span className="font-mono">{changes.slug}</span>,
    });
  }
  if (changes.description !== undefined) {
    entries.push({
      label: "描述",
      content: changes.description || "（清空）",
    });
  }
  if (changes.instructions !== undefined) {
    const preview =
      changes.instructions.length > 120
        ? `${changes.instructions.slice(0, 120)}…`
        : changes.instructions;
    entries.push({ label: "指令", content: preview });
  }
  if (changes.capabilityGroups !== undefined) {
    entries.push({
      label: "能力",
      content: changes.capabilityGroups.length
        ? changes.capabilityGroups.join(", ")
        : "（清空）",
    });
  }
  if (changes.installedMcpServerIds !== undefined) {
    entries.push({
      label: "MCP",
      content: changes.installedMcpServerIds.length
        ? changes.installedMcpServerIds.join(", ")
        : "（清空）",
    });
  }
  if (changes.routes !== undefined) {
    entries.push({
      label: "路由",
      content: changes.routes.length
        ? changes.routes
            .map((route) => `${route.scopeType}:${route.scopeValue}`)
            .join("、")
        : "（清空）",
    });
  }

  if (entries.length === 0) {
    return <p className="text-muted-foreground">无具体变更字段</p>;
  }

  return (
    <dl className="space-y-1">
      {entries.map((entry) => (
        <div key={entry.label}>
          <dt className="inline font-medium text-foreground">
            {entry.label}：
          </dt>
          <dd className="inline">{entry.content}</dd>
        </div>
      ))}
    </dl>
  );
}

function WorkspaceSummary({ value }: { value: unknown }) {
  const workspace = readWorkspace(value);

  return (
    <div className="space-y-3">
      <div>
        <div className="font-medium text-foreground">
          Agents
        </div>
        <ul className="mt-1 space-y-1">
          {(workspace.agents ?? []).slice(0, 6).map((agent) => (
            <li key={agent.id}>
              <span className="font-medium">{agent.name}</span>{" "}
              <span className="font-mono text-xs text-muted-foreground">
                /{agent.slug}
              </span>
            </li>
          ))}
          {workspace.agents?.length === 0 ? <li>暂无 Agent</li> : null}
        </ul>
      </div>
      <div>
        <div className="font-medium text-foreground">能力组</div>
        <p className="mt-1">
          {workspace.capabilityGroups?.length
            ? workspace.capabilityGroups
                .map((group) => `${group.name}(${group.key})`)
                .join("、")
            : "暂无可用能力组"}
        </p>
      </div>
      <div>
        <div className="font-medium text-foreground">MCP</div>
        <p className="mt-1">
          {workspace.mcpServers?.length
            ? workspace.mcpServers
                .map((server) => `${server.name}#${server.id}`)
                .join("、")
            : "暂无 MCP 连接"}
        </p>
      </div>
    </div>
  );
}

function useNotifyAgentsChangedOnToolSuccess(part: ChatPart) {
  const hasNotifiedRef = useRef(false);

  useEffect(() => {
    if (hasNotifiedRef.current || part.state !== "output-available") {
      return;
    }

    if (part.type === "tool-createAgent") {
      const output = isRecord(part.output) ? part.output : {};
      const createdAgent = isRecord(output.createdAgent) ? output.createdAgent : {};
      const selectAgentId =
        typeof createdAgent.id === "number" ? createdAgent.id : undefined;
      hasNotifiedRef.current = true;
      notifyAgentsChanged({ selectAgentId });
      return;
    }

    if (part.type === "tool-updateAgentAfterConfirmation") {
      const output = isRecord(part.output) ? part.output : {};
      if (output.updated) {
        const updatedAgent = isRecord(output.updatedAgent)
          ? output.updatedAgent
          : {};
        const selectAgentId =
          typeof updatedAgent.id === "number" ? updatedAgent.id : undefined;
        hasNotifiedRef.current = true;
        notifyAgentsChanged({ selectAgentId });
      }
    }
  }, [part.output, part.state, part.toolCallId, part.type]);
}

function ToolPart({
  part,
  addToolOutput,
}: {
  part: ChatPart;
  addToolOutput: ReturnType<typeof useChat>["addToolOutput"];
}) {
  useNotifyAgentsChangedOnToolSuccess(part);

  if (part.type === "tool-requestAgentChangeConfirmation") {
    if (part.state === "input-available") {
      const input = isRecord(part.input) ? part.input : {};
      const summary =
        typeof input.summary === "string" ? input.summary : "确认修改 Agent";

      const changes = isRecord(input.changes)
        ? input.changes
        : isRecord(input.payload)
          ? input.payload
          : {};

      return (
        <ToolCard title="需要确认">
          <p className="mb-3">{summary}</p>
          {isRecord(input.changes) ? (
            <AgentChangeSummary value={changes} />
          ) : (
            <AgentSummary value={changes} />
          )}
          <div className="mt-3 flex gap-2">
            <Button
              onClick={() => {
                if (!part.toolCallId) {
                  return;
                }

                addToolOutput({
                  tool: "requestAgentChangeConfirmation",
                  toolCallId: part.toolCallId,
                  output: {
                    approved: true,
                    agentId: input.agentId,
                    changes,
                  },
                });
              }}
              size="sm"
              type="button"
            >
              <CheckIcon className="size-3.5" />
              确认修改
            </Button>
            <Button
              onClick={() => {
                if (!part.toolCallId) {
                  return;
                }

                addToolOutput({
                  tool: "requestAgentChangeConfirmation",
                  toolCallId: part.toolCallId,
                  output: {
                    approved: false,
                    agentId: input.agentId,
                    changes,
                  },
                });
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              取消
            </Button>
          </div>
        </ToolCard>
      );
    }

    if (part.state === "output-available") {
      const output = isRecord(part.output) ? part.output : {};
      return (
        <ToolCard title="确认结果">
          {output.approved ? "用户已确认，正在继续执行。" : "用户已取消修改。"}
        </ToolCard>
      );
    }
  }

  if (
    part.type === "tool-listAgentWorkspace" &&
    part.state === "output-available"
  ) {
    return (
      <ToolCard title="当前 Agent 工作区">
        <WorkspaceSummary value={part.output} />
      </ToolCard>
    );
  }

  if (part.type === "tool-createAgent" && part.state === "output-available") {
    const output = isRecord(part.output) ? part.output : {};
    return (
      <ToolCard title="Agent 已创建">
        <AgentSummary value={output.createdAgent} />
      </ToolCard>
    );
  }

  if (
    part.type === "tool-updateAgentAfterConfirmation" &&
    part.state === "output-available"
  ) {
    const output = isRecord(part.output) ? part.output : {};
    return (
      <ToolCard title={output.updated ? "Agent 已更新" : "未修改 Agent"}>
        {output.updated ? (
          <AgentSummary value={output.updatedAgent} />
        ) : (
          <p>{String(output.reason ?? "用户未确认。")}</p>
        )}
      </ToolCard>
    );
  }

  if (
    part.type === "tool-inspectMcpServerTools" &&
    part.state === "output-available"
  ) {
    const output = isRecord(part.output) ? part.output : {};
    const toolNames = Array.isArray(output.toolNames) ? output.toolNames : [];
    const errors = Array.isArray(output.errors) ? output.errors : [];

    return (
      <ToolCard title="MCP 工具检查">
        {toolNames.length > 0 ? (
          <p>{toolNames.map(String).join("、")}</p>
        ) : (
          <p>{errors.length > 0 ? errors.map(String).join("；") : "没有工具"}</p>
        )}
      </ToolCard>
    );
  }

  if (part.type.startsWith("tool-")) {
    if (part.state === "input-streaming") {
      return <ToolCard title="工具调用">正在准备工具参数...</ToolCard>;
    }

    if (part.state === "output-error") {
      return (
        <ToolCard title="工具调用失败">
          {part.errorText ?? "工具调用失败"}
        </ToolCard>
      );
    }
  }

  return null;
}

export function AgentChatSidebar() {
  const [isOpen, setIsOpen] = useState(false);
  const {
    messages,
    sendMessage,
    status,
    stop,
    error,
    clearError,
    addToolOutput,
  } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });
  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener("xingyun:open-agent-chat", handleOpen);
    return () => {
      window.removeEventListener("xingyun:open-agent-chat", handleOpen);
    };
  }, []);

  return (
    <Show when="signed-in">
      <Button
        aria-label="打开 Workspace Assistant"
        className={[
          "fixed right-5 bottom-5 z-40 size-12 rounded-full border border-[color:var(--border-strong)] bg-[color:var(--panel)] text-foreground shadow-[0_14px_32px_rgba(40,34,26,0.16)] transition-opacity",
          isOpen ? "pointer-events-none opacity-0" : "opacity-100",
        ].join(" ")}
        onClick={() => setIsOpen(true)}
        size="icon-lg"
        type="button"
        variant="outline"
      >
        <MessageCircleIcon className="size-5" />
      </Button>

      <div
        className={[
          "fixed inset-0 z-50 bg-[rgba(31,27,21,0.2)] backdrop-blur-[2px] transition-opacity",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        ].join(" ")}
        onClick={() => setIsOpen(false)}
      />

      <aside
        className={[
          "fixed right-0 top-0 z-50 flex h-dvh w-full max-w-[460px] flex-col border-l border-[color:var(--border-strong)] bg-[color:var(--panel)] shadow-[0_24px_60px_rgba(40,34,26,0.2)] transition-transform duration-300",
          isOpen ? "translate-x-0" : "translate-x-full",
        ].join(" ")}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl border border-[color:var(--border-strong)] bg-background text-foreground">
              <BotIcon className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Workspace Assistant
              </h2>
              <p className="text-xs text-muted-foreground">
                支持 /agent-slug 路由和 /agent-builder
              </p>
            </div>
          </div>
          <Button
            aria-label="关闭 Workspace Assistant"
            onClick={() => setIsOpen(false)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <XIcon className="size-4" />
          </Button>
        </header>

        <Conversation className="min-h-0 text-foreground">
          <ConversationContent className="gap-5 px-5 py-5">
            {messages.length === 0 ? (
              <ConversationEmptyState
                className="[&_h3]:text-foreground [&_p]:text-muted-foreground [&_svg]:text-muted-foreground"
                description="输入问题开始对话，也可以用 /slug 指定某个自定义 Agent。"
                icon={<BotIcon className="size-8" />}
                title="和你的 Agent 对话"
              />
            ) : (
              messages.map((message) => {
                const text = getMessageText(message.parts as ChatPart[]);

                return (
                  <Message from={message.role} key={message.id}>
                    <MessageContent className="group-[.is-assistant]:text-foreground group-[.is-user]:text-foreground">
                      {text ? (
                        <MessageResponse className="text-foreground [&_*]:text-inherit">
                          {text}
                        </MessageResponse>
                      ) : null}
                      {(message.parts as ChatPart[]).map((part, index) => (
                        <ToolPart
                          addToolOutput={addToolOutput}
                          key={`${message.id}-${part.type}-${part.toolCallId ?? index}`}
                          part={part}
                        />
                      ))}
                    </MessageContent>
                  </Message>
                );
              })
            )}
            {error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error.message || "Agent 对话失败"}
              </div>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="shrink-0 border-t border-border bg-[color:var(--panel)] p-5">
          <AgentChatComposer
            disabled={isBusy}
            onStop={stop}
            onSubmit={(prompt) => {
              clearError();
              void sendMessage({ text: prompt });
            }}
            status={status}
          />
        </div>
      </aside>
    </Show>
  );
}
