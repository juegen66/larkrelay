"use client";

import { useMemo, useState } from "react";
import { FileTextIcon, Maximize2Icon, SparklesIcon } from "lucide-react";

import {
  AgentReferenceHighlightedText,
  buildAgentSlugSet,
} from "@/components/agent-reference-highlight";
import {
  AgentSlashMentionField,
  type AgentSlashOption,
} from "@/components/agent-slash-mention";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type AgentInstructionsEditorProps = {
  agents: AgentSlashOption[];
  excludeAgentId?: number | null;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
};

function countLines(text: string) {
  if (!text) {
    return 0;
  }

  return text.split("\n").length;
}

export function AgentInstructionsEditor({
  agents,
  excludeAgentId = null,
  value,
  onChange,
  required = false,
}: AgentInstructionsEditorProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);

  const previewText = value.trim() || "尚未编写系统指令。点击打开全屏编辑器，定义 Agent 的角色、语气、边界和协作方式。";
  const charCount = value.trim().length;
  const lineCount = countLines(value);
  const draftCharCount = draft.trim().length;
  const isDraftValid = !required || draftCharCount >= 10;

  const previewSnippet = useMemo(() => {
    if (!value.trim()) {
      return null;
    }

    const lines = value.split("\n");
    if (lines.length <= 8) {
      return value;
    }

    return `${lines.slice(0, 8).join("\n")}\n…`;
  }, [value]);

  const { validSlugs, excludedSlug } = useMemo(
    () => buildAgentSlugSet(agents, excludeAgentId),
    [agents, excludeAgentId],
  );

  function openEditor() {
    setDraft(value);
    setOpen(true);
  }

  function closeEditor() {
    setDraft(value);
    setOpen(false);
  }

  function saveEditor() {
    onChange(draft);
    setOpen(false);
  }

  return (
    <>
      <input
        aria-hidden
        className="sr-only"
        readOnly
        required={required}
        tabIndex={-1}
        value={value}
      />

      <button
        className="group w-full rounded-xl border border-zinc-200 bg-gradient-to-b from-white to-zinc-50 p-0 text-left shadow-sm transition-all hover:border-zinc-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 dark:border-zinc-800 dark:from-zinc-950 dark:to-zinc-900 dark:hover:border-zinc-700 dark:focus-visible:ring-zinc-100/20"
        onClick={openEditor}
        type="button"
      >
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <FileTextIcon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                系统指令预览
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {charCount > 0
                  ? `${charCount} 字 · ${lineCount} 行`
                  : "空内容，建议补充角色与行为约束"}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors group-hover:border-zinc-900 group-hover:bg-zinc-900 group-hover:text-white dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:group-hover:border-zinc-100 dark:group-hover:bg-zinc-100 dark:group-hover:text-zinc-900">
            <Maximize2Icon className="size-3.5" />
            打开编辑器
          </span>
        </div>

        <div className="relative px-4 py-4">
          <div className="max-h-40 overflow-hidden whitespace-pre-wrap font-sans text-sm leading-7 text-zinc-600 dark:text-zinc-300">
            {previewSnippet ? (
              <AgentReferenceHighlightedText
                excludedSlug={excludedSlug}
                text={previewSnippet}
                trailingNewline={false}
                validSlugs={validSlugs}
              />
            ) : (
              <p>{previewText}</p>
            )}
          </div>
          {lineCount > 8 ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-zinc-50 via-zinc-50/95 to-transparent dark:from-zinc-950 dark:via-zinc-950/95" />
          ) : null}
        </div>
      </button>

      <p className="text-xs leading-5 text-zinc-500">
        支持输入 <span className="font-mono text-zinc-700 dark:text-zinc-300">/</span>{" "}
        引用其他 Agent；{" "}
        <span className="rounded bg-violet-100 px-1 font-mono text-violet-900 dark:bg-violet-500/20 dark:text-violet-100">
          @agent:slug
        </span>{" "}
        会高亮显示
      </p>

      <Dialog
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            setDraft(value);
            setOpen(true);
            return;
          }

          closeEditor();
        }}
        open={open}
      >
        <DialogContent
          className={cn(
            "flex h-[min(92dvh,900px)] w-[min(96vw,76rem)] max-w-none flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-0 shadow-2xl ring-0",
            "sm:max-w-[76rem]",
            "dark:border-zinc-800 dark:bg-zinc-950",
          )}
          showCloseButton
        >
          <DialogHeader className="shrink-0 gap-4 border-b border-zinc-200 bg-zinc-50 px-8 py-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-start justify-between gap-4 pr-10">
              <div className="flex min-w-0 items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                  <SparklesIcon className="size-5" />
                </span>
                <div className="min-w-0 space-y-2">
                  <DialogTitle className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                    编辑 System Instructions
                  </DialogTitle>
                  <DialogDescription className="max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    定义 Agent 的角色、语气、边界和工具使用策略。需要协作时，输入{" "}
                    <span className="font-mono text-zinc-800 dark:text-zinc-200">/</span>{" "}
                    从列表选择并插入{" "}
                    <span className="font-mono text-zinc-800 dark:text-zinc-200">
                      @agent:slug
                    </span>
                    。
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  {draftCharCount} 字
                </span>
                <span className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  {countLines(draft)} 行
                </span>
                <span className="rounded-full border border-zinc-200 bg-white px-3 py-1 font-mono text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  / 引用 Agent
                </span>
              </div>
            </div>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col px-8 py-6">
            <AgentSlashMentionField
              agents={agents}
              className="min-h-0 flex-1 gap-3"
              editorWrapperClassName="min-h-0 flex-1 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-inner transition-colors focus-within:border-zinc-900 focus-within:ring-4 focus-within:ring-zinc-900/5 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-400 dark:focus-within:ring-zinc-100/10"
              excludeAgentId={excludeAgentId}
              fill
              insertFormat="reference"
              onChange={setDraft}
              showInsertionHint={false}
              textareaClassName="min-h-0 flex-1 w-full resize-none border-0 bg-transparent px-5 py-4 font-sans text-[15px] leading-8 text-zinc-950 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
              value={draft}
            />
            {!isDraftValid ? (
              <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
                指令至少需要 10 个字符。
              </p>
            ) : null}
          </div>

          <DialogFooter className="!mx-0 !mb-0 shrink-0 flex-row justify-between gap-3 rounded-none border-t border-zinc-200 bg-zinc-50 px-8 py-5 sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
            <p className="hidden text-xs text-zinc-500 sm:block">
              Esc 关闭 · Enter 在列表中选中 Agent
            </p>
            <div className="flex w-full flex-col-reverse gap-2 sm:ml-auto sm:w-auto sm:flex-row">
              <Button
                className="h-10 px-5"
                onClick={closeEditor}
                type="button"
                variant="outline"
              >
                取消
              </Button>
              <Button
                className="h-10 bg-zinc-900 px-6 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                disabled={!isDraftValid}
                onClick={saveEditor}
                type="button"
              >
                保存指令
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
