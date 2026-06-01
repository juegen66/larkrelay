"use client";

import { ChevronDownIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type MultiSelectOption<T extends string | number = number> = {
  id: T;
  label: string;
  description?: string;
  badge?: string;
};

type MultiSelectDropdownProps<T extends string | number = number> = {
  options: MultiSelectOption<T>[];
  selectedIds: T[];
  onChange: (selectedIds: T[]) => void;
  triggerLabel?: string;
  emptyLabel?: string;
  menuLabel?: string;
  disabled?: boolean;
  className?: string;
};

function formatBadge(badge: string | undefined) {
  if (badge === "success") {
    return "正常";
  }

  if (badge === "error") {
    return "失败";
  }

  if (badge === "unknown") {
    return "未校验";
  }

  return badge;
}

export function MultiSelectDropdown<T extends string | number = number>({
  options,
  selectedIds,
  onChange,
  triggerLabel = "选择",
  emptyLabel = "未选择",
  menuLabel,
  disabled = false,
  className,
}: MultiSelectDropdownProps<T>) {
  const selectedOptions = options.filter((option) => selectedIds.includes(option.id));

  function toggleOption(id: T, checked: boolean) {
    onChange(
      checked
        ? [...new Set([...selectedIds, id])]
        : selectedIds.filter((selectedId) => selectedId !== id),
    );
  }

  function removeOption(id: T) {
    onChange(selectedIds.filter((selectedId) => selectedId !== id));
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                disabled={disabled || options.length === 0}
                size="sm"
                type="button"
                variant="outline"
              />
            }
          >
            {triggerLabel}
            <ChevronDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            {options.length === 0 ? (
              <p className="px-2 py-2 text-sm text-zinc-500">暂无可选项</p>
            ) : (
              <DropdownMenuGroup>
                {menuLabel ? (
                  <>
                    <DropdownMenuLabel>{menuLabel}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                {options.map((option) => (
                  <DropdownMenuCheckboxItem
                    checked={selectedIds.includes(option.id)}
                    key={String(option.id)}
                    onCheckedChange={(checked) =>
                      toggleOption(option.id, checked === true)
                    }
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{option.label}</span>
                        {option.badge ? (
                          <span className="shrink-0 rounded-sm bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
                            {formatBadge(option.badge)}
                          </span>
                        ) : null}
                      </span>
                      {option.description ? (
                        <span className="truncate text-xs text-zinc-500">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {selectedOptions.length === 0 ? (
          <span className="text-sm text-zinc-500">{emptyLabel}</span>
        ) : (
          selectedOptions.map((option) => (
            <span
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 py-0.5 pr-1 pl-2.5 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              key={String(option.id)}
            >
              <span className="truncate">{option.label}</span>
              <button
                aria-label={`移除 ${option.label}`}
                className="rounded-full p-0.5 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                disabled={disabled}
                onClick={() => removeOption(option.id)}
                type="button"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))
        )}
      </div>
    </div>
  );
}
