"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AgentChatOpenButton } from "@/components/agent-chat-open-button";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Overview" },
  { href: "/feishu", label: "Feishu" },
  { href: "/agents", label: "Agents" },
  { href: "/mcp", label: "MCP" },
];

export function AppHeaderNav() {
  const pathname = usePathname();

  return (
    <div className="hidden items-center gap-2 lg:flex">
      {navItems.map((item) => {
        const isActive =
          item.href === "/"
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-[color:var(--header-pill-active)] text-foreground"
                : "text-muted-foreground hover:bg-[color:var(--header-pill)] hover:text-foreground",
            )}
            href={item.href}
            key={item.href}
          >
            {item.label}
          </Link>
        );
      })}

      <AgentChatOpenButton className="ml-2" showIcon />
    </div>
  );
}
