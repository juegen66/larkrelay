"use client";

import { useEffect, useState, type FormEvent } from "react";

import {
  AgentSlashMentionField,
  type AgentSlashOption,
} from "@/components/agent-slash-mention";
import { PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import type { ChatStatus } from "ai";

type AgentChatComposerProps = {
  disabled?: boolean;
  status: ChatStatus;
  onStop?: () => void;
  onSubmit: (text: string) => void;
};

export function AgentChatComposer({
  disabled = false,
  status,
  onStop,
  onSubmit,
}: AgentChatComposerProps) {
  const [agents, setAgents] = useState<AgentSlashOption[]>([]);
  const [input, setInput] = useState("");

  useEffect(() => {
    let ignore = false;

    async function loadAgents() {
      try {
        const response = await fetch("/api/agents");
        const data = (await response.json()) as {
          agents?: AgentSlashOption[];
        };

        if (!ignore && response.ok && data.agents) {
          setAgents(data.agents);
        }
      } catch {
        // Composer still works without the picker list.
      }
    }

    void loadAgents();

    return () => {
      ignore = true;
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = input.trim();

    if (!prompt || disabled) {
      return;
    }

    onSubmit(prompt);
    setInput("");
  }

  return (
    <form
      className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900"
      onSubmit={handleSubmit}
    >
      <AgentSlashMentionField
        agents={agents}
        disabled={disabled}
        hint="输入 / 选择要对话的 Agent，发送时会按 /slug 路由。"
        insertFormat="route"
        onChange={setInput}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.defaultPrevented) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder="输入消息，Enter 发送，Shift+Enter 换行"
        textareaClassName="min-h-20 w-full resize-none rounded-xl border-0 bg-transparent px-1 py-1 text-sm leading-6 text-zinc-950 outline-none dark:text-zinc-50"
        value={input}
      />
      <div className="mt-2 flex justify-end border-t border-zinc-200 pt-2 dark:border-zinc-800">
        <PromptInputSubmit onStop={onStop} status={status} />
      </div>
    </form>
  );
}
