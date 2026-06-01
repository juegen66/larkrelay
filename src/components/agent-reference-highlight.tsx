"use client";

import { useMemo } from "react";

import { cn } from "@/lib/utils";

const AGENT_REFERENCE_PATTERN = /@agent:([a-z0-9_-]{2,40})/gi;

export type AgentReferenceRange = {
  start: number;
  end: number;
};

function createAgentReferencePattern() {
  return /@agent:[a-z0-9_-]{2,40}/gi;
}

export function listAgentReferenceRanges(text: string): AgentReferenceRange[] {
  const ranges: AgentReferenceRange[] = [];

  for (const match of text.matchAll(createAgentReferencePattern())) {
    const start = match.index ?? 0;
    ranges.push({ start, end: start + match[0].length });
  }

  return ranges;
}

export function getAgentReferenceRemovalRange(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  key: "Backspace" | "Delete",
): AgentReferenceRange | null {
  const ranges = listAgentReferenceRanges(text);
  if (ranges.length === 0) {
    return null;
  }

  if (selectionStart !== selectionEnd) {
    let deleteStart = selectionStart;
    let deleteEnd = selectionEnd;
    let touched = false;

    for (const range of ranges) {
      if (range.end > selectionStart && range.start < selectionEnd) {
        deleteStart = Math.min(deleteStart, range.start);
        deleteEnd = Math.max(deleteEnd, range.end);
        touched = true;
      }
    }

    return touched ? { start: deleteStart, end: deleteEnd } : null;
  }

  const cursor = selectionStart;

  for (const range of ranges) {
    if (key === "Backspace") {
      if (cursor === range.end || (cursor > range.start && cursor < range.end)) {
        return range;
      }
      continue;
    }

    if (cursor === range.start || (cursor > range.start && cursor < range.end)) {
      return range;
    }
  }

  return null;
}

export type AgentReferenceTone = "valid" | "invalid" | "self";

type HighlightPart =
  | { type: "text"; value: string }
  | { type: "reference"; value: string; slug: string; tone: AgentReferenceTone };

export function getAgentReferenceTone(
  slug: string,
  validSlugs: ReadonlySet<string>,
  excludedSlug?: string | null,
): AgentReferenceTone {
  const normalized = slug.toLowerCase();

  if (excludedSlug && normalized === excludedSlug.toLowerCase()) {
    return "self";
  }

  return validSlugs.has(normalized) ? "valid" : "invalid";
}

export function splitAgentReferenceHighlights(
  text: string,
  validSlugs: ReadonlySet<string>,
  excludedSlug?: string | null,
): HighlightPart[] {
  if (!text) {
    return [];
  }

  const parts: HighlightPart[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(AGENT_REFERENCE_PATTERN)) {
    const index = match.index ?? 0;
    const token = match[0];
    const slug = match[1]?.toLowerCase() ?? "";

    if (index > lastIndex) {
      parts.push({ type: "text", value: text.slice(lastIndex, index) });
    }

    parts.push({
      type: "reference",
      value: token,
      slug,
      tone: getAgentReferenceTone(slug, validSlugs, excludedSlug),
    });
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", value: text.slice(lastIndex) });
  }

  return parts;
}

/** Preview cards — pill style with padding. */
const referenceTonePillClassName: Record<AgentReferenceTone, string> = {
  valid:
    "rounded-md bg-violet-100 px-1.5 py-0.5 font-medium text-violet-900 ring-1 ring-violet-200/80 dark:bg-violet-500/20 dark:text-violet-100 dark:ring-violet-400/30",
  invalid:
    "rounded-md bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-100 dark:ring-amber-400/25",
  self: "rounded-md bg-red-100 px-1.5 py-0.5 font-medium text-red-900 ring-1 ring-red-200/80 dark:bg-red-500/15 dark:text-red-100 dark:ring-red-400/25",
};

/** Editor overlay — background only, zero layout shift so caret stays aligned. */
const referenceToneOverlayClassName: Record<AgentReferenceTone, string> = {
  valid:
    "bg-violet-200/90 text-inherit dark:bg-violet-500/35",
  invalid:
    "bg-amber-200/90 text-inherit dark:bg-amber-500/30",
  self: "bg-red-200/90 text-inherit dark:bg-red-500/30",
};

export type AgentReferenceHighlightVariant = "pill" | "overlay";

type AgentReferenceHighlightedTextProps = {
  text: string;
  validSlugs: ReadonlySet<string>;
  excludedSlug?: string | null;
  className?: string;
  trailingNewline?: boolean;
  variant?: AgentReferenceHighlightVariant;
};

export function AgentReferenceHighlightedText({
  text,
  validSlugs,
  excludedSlug = null,
  className,
  trailingNewline = true,
  variant = "pill",
}: AgentReferenceHighlightedTextProps) {
  const parts = useMemo(
    () => splitAgentReferenceHighlights(text, validSlugs, excludedSlug),
    [excludedSlug, text, validSlugs],
  );

  const toneClassName =
    variant === "overlay" ? referenceToneOverlayClassName : referenceTonePillClassName;

  if (parts.length === 0) {
    return trailingNewline ? <span className={className}>{"\n"}</span> : null;
  }

  return (
    <span
      className={cn(
        className,
        variant === "overlay" && "whitespace-pre-wrap break-words",
      )}
    >
      {parts.map((part, index) =>
        part.type === "text" ? (
          <span key={`text-${index}`}>{part.value}</span>
        ) : (
          <span
            className={cn(
              "inline align-baseline",
              variant === "overlay" && "box-decoration-clone px-0 py-0 [-webkit-box-decoration-break:clone]",
              toneClassName[part.tone],
            )}
            key={`ref-${index}-${part.slug}`}
          >
            {part.value}
          </span>
        ),
      )}
      {trailingNewline && !text.endsWith("\n") ? "\n" : null}
    </span>
  );
}

export function buildAgentSlugSet(
  agents: Array<{ id?: number; slug: string }>,
  excludeAgentId?: number | null,
  excludeAgentSlug?: string | null,
) {
  const excluded =
    excludeAgentSlug?.toLowerCase() ??
    (excludeAgentId
      ? agents.find((agent) => agent.id === excludeAgentId)?.slug.toLowerCase()
      : null);

  const validSlugs = new Set(agents.map((agent) => agent.slug.toLowerCase()));

  return { validSlugs, excludedSlug: excluded ?? null };
}
