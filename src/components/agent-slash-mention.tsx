"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from "react";

import {
  AgentReferenceHighlightedText,
  buildAgentSlugSet,
  getAgentReferenceRemovalRange,
} from "@/components/agent-reference-highlight";
import { cn } from "@/lib/utils";
import { getTextareaCaretOffset } from "@/lib/textarea-caret";

export type AgentSlashOption = {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
};

export type AgentSlashInsertFormat = "reference" | "route";

type AgentSlashMentionState = {
  start: number;
  end: number;
  query: string;
};

type MenuPosition = {
  top: number;
  left: number;
};

export function getAgentSlashMentionState(
  value: string,
  cursorPosition: number,
): AgentSlashMentionState | null {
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

function formatAgentInsertion(
  format: AgentSlashInsertFormat,
  slug: string,
) {
  if (format === "route") {
    return `/${slug} `;
  }

  return `@agent:${slug}`;
}

type AgentSlashMentionFieldProps = {
  agents: AgentSlashOption[];
  excludeAgentId?: number | null;
  value: string;
  onChange: (value: string) => void;
  insertFormat: AgentSlashInsertFormat;
  className?: string;
  textareaClassName?: string;
  hint?: string;
  showInsertionHint?: boolean;
  fill?: boolean;
  menuClassName?: string;
  /** Border / focus ring on outer shell; textarea uses border-0 when highlighting. */
  editorWrapperClassName?: string;
} & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "className"
>;

export function AgentSlashMentionField({
  agents,
  excludeAgentId = null,
  value,
  onChange,
  insertFormat,
  className,
  textareaClassName,
  hint,
  showInsertionHint = true,
  fill = false,
  menuClassName,
  editorWrapperClassName,
  onKeyDown,
  onClick,
  onKeyUp,
  onScroll,
  onBlur,
  ...textareaProps
}: AgentSlashMentionFieldProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const mentionRef = useRef<AgentSlashMentionState | null>(null);
  const [mention, setMention] = useState<AgentSlashMentionState | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  const mentionOptions = useMemo(() => {
    if (!mention) {
      return [];
    }

    return agents
      .filter((agent) => agent.id !== excludeAgentId)
      .filter((agent) => {
        if (!mention.query) {
          return true;
        }

        return [agent.slug, agent.name, agent.description ?? ""].some((entry) =>
          entry.toLowerCase().includes(mention.query),
        );
      })
      .slice(0, 8);
  }, [agents, excludeAgentId, mention]);

  const activeMentionIndex =
    mentionOptions.length > 0
      ? Math.min(mentionIndex, mentionOptions.length - 1)
      : 0;

  const { validSlugs, excludedSlug } = useMemo(
    () => buildAgentSlugSet(agents, excludeAgentId),
    [agents, excludeAgentId],
  );

  const highlightReferences = insertFormat === "reference";

  useEffect(() => {
    mentionRef.current = mention;
  }, [mention]);

  const syncHighlightScroll = useCallback(() => {
    const textarea = textareaRef.current;
    const highlight = highlightRef.current;
    if (!textarea || !highlight) {
      return;
    }

    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
  }, []);

  const syncMention = useCallback((nextValue: string, cursorPosition: number) => {
    const nextMention = getAgentSlashMentionState(nextValue, cursorPosition);
    const currentMention = mentionRef.current;
    const isSameMention =
      currentMention &&
      nextMention &&
      currentMention.start === nextMention.start &&
      currentMention.end === nextMention.end &&
      currentMention.query === nextMention.query;

    if (!isSameMention) {
      setMentionIndex(0);
    }

    setMention(nextMention);

    const textarea = textareaRef.current;
    if (!nextMention || !textarea) {
      setMenuPosition(null);
      return;
    }

    const caret = getTextareaCaretOffset(textarea, nextMention.end);
    const lineHeight =
      Number.parseFloat(window.getComputedStyle(textarea).lineHeight || "0") ||
      20;

    setMenuPosition({
      top: caret.top - textarea.scrollTop + lineHeight,
      left: caret.left - textarea.scrollLeft,
    });
  }, []);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!mention || !textarea) {
      return;
    }

    const updatePosition = () => {
      syncMention(textarea.value, textarea.selectionStart);
    };

    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [mention, syncMention]);

  useEffect(() => {
    syncHighlightScroll();
  }, [syncHighlightScroll, value]);

  function insertMention(agent: AgentSlashOption) {
    if (!mention) {
      return;
    }

    const replacement = formatAgentInsertion(insertFormat, agent.slug);
    const nextValue = [
      value.slice(0, mention.start),
      replacement,
      value.slice(mention.end),
    ].join("");
    const nextCursorPosition = mention.start + replacement.length;

    onChange(nextValue);
    setMention(null);
    setMenuPosition(null);

    window.setTimeout(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(nextCursorPosition, nextCursorPosition);
    }, 0);
  }

  function removeAgentReference(
    textarea: HTMLTextAreaElement,
    removal: { start: number; end: number },
  ) {
    const nextValue = `${value.slice(0, removal.start)}${value.slice(removal.end)}`;

    onChange(nextValue);
    setMention(null);
    setMenuPosition(null);
    syncMention(nextValue, removal.start);

    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(removal.start, removal.start);
      syncHighlightScroll();
    }, 0);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const textarea = event.currentTarget;

    // Handle slash picker before parent onKeyDown (e.g. Enter-to-send).
    if (mention) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMention(null);
        setMenuPosition(null);
        return;
      }

      if (mentionOptions.length > 0) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setMentionIndex((current) => (current + 1) % mentionOptions.length);
          return;
        }

        if (event.key === "ArrowUp") {
          event.preventDefault();
          setMentionIndex(
            (current) =>
              (current - 1 + mentionOptions.length) % mentionOptions.length,
          );
          return;
        }

        if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          insertMention(mentionOptions[activeMentionIndex] ?? mentionOptions[0]);
          return;
        }
      }
    }

    if (
      highlightReferences &&
      (event.key === "Backspace" || event.key === "Delete")
    ) {
      const removal = getAgentReferenceRemovalRange(
        value,
        textarea.selectionStart,
        textarea.selectionEnd,
        event.key,
      );

      if (removal) {
        event.preventDefault();
        removeAgentReference(textarea, removal);
        return;
      }
    }

    onKeyDown?.(event);
  }

  const insertionPreview = formatAgentInsertion(insertFormat, "slug");

  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        fill && "min-h-0 flex-1",
        className,
      )}
    >
      {hint ? <p className="text-xs leading-5 text-zinc-500">{hint}</p> : null}
      <div
        className={cn(
          "relative",
          fill && "flex min-h-0 flex-1 flex-col",
          highlightReferences && editorWrapperClassName,
        )}
      >
        {highlightReferences ? (
          <div
            aria-hidden
            className={cn(
              textareaClassName,
              "pointer-events-none absolute inset-0 z-0 m-0 box-border overflow-auto whitespace-pre-wrap break-words border-0 !bg-transparent !text-zinc-950 !shadow-none outline-none dark:!text-zinc-50",
              fill && "min-h-0 flex-1",
            )}
            ref={highlightRef}
          >
            <AgentReferenceHighlightedText
              excludedSlug={excludedSlug}
              text={value}
              validSlugs={validSlugs}
              variant="overlay"
            />
          </div>
        ) : null}
        <textarea
          {...textareaProps}
          className={cn(
            textareaClassName,
            fill && "min-h-0 flex-1",
            highlightReferences &&
              "relative z-10 m-0 box-border !bg-transparent !text-transparent !shadow-none caret-zinc-950 selection:bg-violet-200/50 outline-none [-webkit-text-fill-color:transparent] dark:caret-zinc-50 dark:selection:bg-violet-500/30",
          )}
          onBlur={(event) => {
            onBlur?.(event);
            window.setTimeout(() => {
              setMention(null);
              setMenuPosition(null);
            }, 120);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            syncMention(event.target.value, event.target.selectionStart);
          }}
          onClick={(event) => {
            onClick?.(event);
            syncMention(event.currentTarget.value, event.currentTarget.selectionStart);
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={(event) => {
            onKeyUp?.(event);

            if (
              event.key === "ArrowDown" ||
              event.key === "ArrowUp" ||
              event.key === "Enter" ||
              event.key === "Tab" ||
              event.key === "Escape"
            ) {
              return;
            }

            syncMention(event.currentTarget.value, event.currentTarget.selectionStart);
          }}
          onScroll={(event) => {
            onScroll?.(event);
            syncHighlightScroll();
            syncMention(event.currentTarget.value, event.currentTarget.selectionStart);
          }}
          ref={textareaRef}
          value={value}
        />
        {mention && menuPosition ? (
          <div
            className={cn(
              "absolute z-20 max-h-72 w-[min(100%,24rem)] overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-950",
              menuClassName,
            )}
            style={{
              top: menuPosition.top,
              left: Math.max(0, menuPosition.left),
            }}
          >
            {mentionOptions.length > 0 ? (
              mentionOptions.map((agent, index) => (
                <button
                  className={cn(
                    "flex w-full items-start justify-between gap-3 px-4 py-3 text-left text-sm transition-colors",
                    index === activeMentionIndex
                      ? "bg-zinc-100 dark:bg-zinc-900"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900",
                  )}
                  key={agent.id}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    insertMention(agent);
                  }}
                  onMouseEnter={() => setMentionIndex(index)}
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
                    {insertFormat === "route"
                      ? `/${agent.slug}`
                      : `@agent:${agent.slug}`}
                  </span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-zinc-500">没有匹配的 Agent</p>
            )}
          </div>
        ) : null}
      </div>
      {showInsertionHint ? (
        <p className="text-xs text-zinc-500">
          输入 <span className="font-mono">/</span> 唤起列表，选中后会插入{" "}
          <span className="font-mono">{insertionPreview}</span>
        </p>
      ) : null}
    </div>
  );
}
