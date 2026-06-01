"use client";

import { Show } from "@clerk/nextjs";
import { useChat } from "@ai-sdk/react";
import { TextStreamChatTransport } from "ai";
import {
  BotIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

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
import {
  PromptInput,
  PromptInputBody,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";

function getMessageText(parts: Array<{ type: string; text?: string }>) {
  return parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

export function AgentChatSidebar() {
  const [isOpen, setIsOpen] = useState(true);
  const { messages, sendMessage, status, stop, error, clearError } = useChat({
    transport: new TextStreamChatTransport({
      api: "/api/chat",
    }),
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
                支持 /agent-slug 自动路由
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

        <Conversation className="min-h-0">
          <ConversationContent className="gap-5 px-4 py-5">
            {messages.length === 0 ? (
              <ConversationEmptyState
                description="输入问题开始对话，也可以用 /slug 指定某个自定义 Agent。"
                icon={<BotIcon className="size-8" />}
                title="和你的 Agent 对话"
              />
            ) : (
              messages.map((message) => {
                const text = getMessageText(message.parts);

                return (
                  <Message from={message.role} key={message.id}>
                    <MessageContent>
                      <MessageResponse>{text}</MessageResponse>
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
          <PromptInput
            className="rounded-2xl border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 [&_[data-slot=input-group]]:h-auto [&_[data-slot=input-group]]:min-h-[108px] [&_[data-slot=input-group]]:items-stretch [&_[data-slot=input-group]]:overflow-visible"
            onSubmit={({ text }) => {
              clearError();
              const prompt = text.trim();

              if (!prompt || isBusy) {
                return;
              }

              void sendMessage({ text: prompt });
            }}
          >
            <PromptInputBody className="block w-full">
              <PromptInputTextarea
                className="min-h-20 w-full px-3 pb-1 pt-3"
                disabled={isBusy}
                placeholder="输入消息，Enter 发送，Shift+Enter 换行"
              />
            </PromptInputBody>
            <PromptInputTools className="w-full justify-end border-t border-zinc-200 px-2 py-2 dark:border-zinc-800">
              <PromptInputSubmit onStop={stop} status={status} />
            </PromptInputTools>
          </PromptInput>
        </div>
      </aside>
    </Show>
  );
}
