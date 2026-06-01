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
  default: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
  success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  error: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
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
      className="group flex min-h-[168px] flex-col rounded-xl border border-zinc-200 bg-white p-5 text-left shadow-sm transition-all hover:border-zinc-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700 dark:focus-visible:ring-zinc-50/20"
      onClick={onClick}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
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
        <p className="font-semibold text-zinc-950 dark:text-zinc-50">{title}</p>
        {subtitle ? (
          <p className="mt-1 font-mono text-xs text-zinc-500">{subtitle}</p>
        ) : null}
        {description ? (
          <p className="mt-3 line-clamp-2 text-sm leading-6 text-zinc-500">
            {description}
          </p>
        ) : (
          <p className="mt-3 text-sm text-zinc-400">点击查看配置</p>
        )}
      </div>

      <span className="mt-4 text-xs font-medium text-zinc-400 transition-colors group-hover:text-zinc-700 dark:group-hover:text-zinc-300">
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
      className="flex min-h-[168px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/80 p-5 text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-white hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:border-zinc-600 dark:hover:bg-zinc-950 dark:hover:text-zinc-200"
      onClick={onClick}
      type="button"
    >
      <span className="flex size-10 items-center justify-center rounded-lg border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950">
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
      <DialogContent className="flex max-h-[min(90vh,860px)] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl lg:max-w-3xl">
        <DialogHeader className="shrink-0 border-b border-zinc-200 px-6 py-4 pr-14 dark:border-zinc-800">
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
