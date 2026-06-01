"use client";

import { Show } from "@clerk/nextjs";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import {
  BotIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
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
    <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-black dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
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
        <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
          名称：
        </dt>
        <dd className="inline">{agent.name ?? "未命名"}</dd>
      </div>
      <div>
        <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
          slug：
        </dt>
        <dd className="inline font-mono">{agent.slug ?? "-"}</dd>
      </div>
      {agent.description ? (
        <div>
          <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
            描述：
          </dt>
          <dd className="inline">{agent.description}</dd>
        </div>
      ) : null}
      <div>
        <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
          能力：
        </dt>
        <dd className="inline">
          {agent.capabilityGroups?.length
            ? agent.capabilityGroups.join(", ")
            : "无"}
        </dd>
      </div>
      <div>
        <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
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
    return <p className="text-zinc-600 dark:text-zinc-400">无具体变更字段</p>;
  }

  return (
    <dl className="space-y-1">
      {entries.map((entry) => (
        <div key={entry.label}>
          <dt className="inline font-medium text-zinc-950 dark:text-zinc-50">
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
        <div className="font-medium text-zinc-950 dark:text-zinc-50">
          Agents
        </div>
        <ul className="mt-1 space-y-1">
          {(workspace.agents ?? []).slice(0, 6).map((agent) => (
            <li key={agent.id}>
              <span className="font-medium">{agent.name}</span>{" "}
              <span className="font-mono text-xs text-zinc-500">
                /{agent.slug}
              </span>
            </li>
          ))}
          {workspace.agents?.length === 0 ? <li>暂无 Agent</li> : null}
        </ul>
      </div>
      <div>
        <div className="font-medium text-zinc-950 dark:text-zinc-50">能力组</div>
        <p className="mt-1">
          {workspace.capabilityGroups?.length
            ? workspace.capabilityGroups
                .map((group) => `${group.name}(${group.key})`)
                .join("、")
            : "暂无可用能力组"}
        </p>
      </div>
      <div>
        <div className="font-medium text-zinc-950 dark:text-zinc-50">MCP</div>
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
  const [isOpen, setIsOpen] = useState(true);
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

  return (
    <Show when="signed-in">
      <Button
        aria-label="打开 Agent 对话"
        className={[
          "fixed right-5 bottom-5 z-40 size-12 rounded-full shadow-lg transition-opacity md:hidden",
          isOpen ? "pointer-events-none opacity-0" : "opacity-100",
        ].join(" ")}
        onClick={() => setIsOpen(true)}
        size="icon-lg"
        type="button"
      >
        <MessageCircleIcon className="size-5" />
      </Button>

      <aside
        className={[
          "fixed top-0 right-0 z-40 flex h-dvh w-full max-w-[420px] flex-col border-l border-zinc-200 bg-white shadow-2xl transition-transform duration-300 dark:border-zinc-800 dark:bg-zinc-950",
          "md:sticky md:top-0 md:z-0 md:h-[calc(100dvh-73px)] md:shrink-0 md:shadow-none",
          isOpen ? "translate-x-0" : "translate-x-full",
          isOpen ? "md:w-[420px]" : "md:w-0 md:border-l-0",
        ].join(" ")}
      >
        <Button
          aria-label={isOpen ? "收起 Agent 对话" : "展开 Agent 对话"}
          className="absolute top-1/2 left-0 hidden size-8 -translate-x-full -translate-y-1/2 rounded-r-none border-r-0 bg-white shadow-md md:inline-flex dark:bg-zinc-950"
          onClick={() => setIsOpen((current) => !current)}
          size="icon"
          type="button"
          variant="outline"
        >
          {isOpen ? (
            <ChevronRightIcon className="size-4" />
          ) : (
            <ChevronLeftIcon className="size-4" />
          )}
        </Button>

        <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
              <BotIcon className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Agent 对话
              </h2>
              <p className="text-xs text-zinc-500">
                支持 /agent-slug 路由和 /agent-builder
              </p>
            </div>
          </div>
          <Button
            aria-label="关闭 Agent 对话"
            className="md:hidden"
            onClick={() => setIsOpen(false)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <XIcon className="size-4" />
          </Button>
        </header>

        <Conversation className="min-h-0 text-black dark:text-zinc-50">
          <ConversationContent className="gap-5 px-4 py-5">
            {messages.length === 0 ? (
              <ConversationEmptyState
                className="[&_h3]:text-black [&_p]:text-zinc-700 dark:[&_h3]:text-zinc-50 dark:[&_p]:text-zinc-300 [&_svg]:text-zinc-600 dark:[&_svg]:text-zinc-400"
                description="输入问题开始对话，也可以用 /slug 指定某个自定义 Agent。"
                icon={<BotIcon className="size-8" />}
                title="和你的 Agent 对话"
              />
            ) : (
              messages.map((message) => {
                const text = getMessageText(message.parts as ChatPart[]);

                return (
                  <Message from={message.role} key={message.id}>
                    <MessageContent className="group-[.is-assistant]:text-black group-[.is-user]:text-black dark:group-[.is-assistant]:text-zinc-50 dark:group-[.is-user]:text-zinc-50">
                      {text ? (
                        <MessageResponse className="text-black dark:text-zinc-50 [&_*]:text-inherit">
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
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {error.message || "Agent 对话失败"}
              </div>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="shrink-0 border-t border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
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
