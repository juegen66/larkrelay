"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const badgeStyles = {
  default: "bg-[color:var(--header-pill)] text-muted-foreground",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  error: "bg-red-50 text-red-700",
} as const;

type ConfigGridCardProps = {
  title: string;
  subtitle?: string;
  description?: string | null;
  badge?: string;
  badgeVariant?: keyof typeof badgeStyles;
  iconLabel?: string;
  onClick: () => void;
};

export function ConfigGridCard({
  title,
  subtitle,
  description,
  badge,
  badgeVariant = "default",
  iconLabel,
  onClick,
}: ConfigGridCardProps) {
  const initial = (iconLabel ?? title).trim().charAt(0).toUpperCase() || "?";

  return (
    <button
      className="group flex min-h-[212px] flex-col rounded-[24px] border border-border bg-card p-5 text-left shadow-[0_1px_0_rgba(36,30,24,0.03)] transition-all hover:border-[color:var(--border-strong)] hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]/30"
      onClick={onClick}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-border bg-background text-sm font-semibold text-foreground">
          {initial}
        </div>
        {badge ? (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              badgeStyles[badgeVariant],
            )}
          >
            {badge}
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex flex-1 flex-col">
        <p className="font-semibold text-foreground">{title}</p>
        {subtitle ? (
          <p className="mt-1 font-mono text-xs text-muted-foreground">{subtitle}</p>
        ) : null}
        {description ? (
          <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">点击查看配置</p>
        )}
      </div>

      <span className="mt-4 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
        打开配置
      </span>
    </button>
  );
}

type ConfigGridAddCardProps = {
  label: string;
  onClick: () => void;
};

export function ConfigGridAddCard({ label, onClick }: ConfigGridAddCardProps) {
  return (
    <button
      className="flex min-h-[212px] flex-col items-center justify-center gap-3 rounded-[24px] border border-dashed border-[color:var(--border-strong)] bg-[color:var(--panel)]/70 p-5 text-muted-foreground transition-colors hover:border-foreground/25 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]/30"
      onClick={onClick}
      type="button"
    >
      <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-background">
        <Plus className="size-5" />
      </span>
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}

type ConfigEditorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
};

export function ConfigEditorDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: ConfigEditorDialogProps) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex max-h-[min(90vh,860px)] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border border-[color:var(--border-strong)] bg-[color:var(--panel)] p-0 sm:max-w-2xl lg:max-w-3xl">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-5 pr-14">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-sm leading-6">
              {description}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
