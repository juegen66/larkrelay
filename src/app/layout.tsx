import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { ClerkProvider, Show, UserButton } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { SparklesIcon } from "lucide-react";
import "./globals.css";

import { AgentChatOpenButton } from "@/components/agent-chat-open-button";
import { AppHeaderNav } from "@/components/app-header-nav";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";

import { AgentChatSidebar } from "./agent-chat-sidebar";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lark Relay",
  description: "飞书 Agent 与 MCP 工作台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ClerkProvider>
          <TooltipProvider>
            <div className="sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur">
              <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
                <div className="flex min-w-0 items-center gap-4">
                  <Link href="/" className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-2xl border border-[color:var(--border-strong)] bg-[color:var(--panel)] text-foreground">
                      <SparklesIcon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold tracking-tight text-foreground">
                        Lark Relay
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        Feishu Agent Workspace
                      </p>
                    </div>
                  </Link>
                  <Show when="signed-in">
                    <AppHeaderNav />
                  </Show>
                </div>

                <div className="flex items-center gap-2 sm:gap-3">
                  <Show when="signed-in">
                    <AgentChatOpenButton className="lg:hidden" />
                  </Show>
                  <Show when="signed-out">
                    <Link
                      className={cn(buttonVariants({ size: "sm", variant: "ghost" }))}
                      href="/sign-in"
                    >
                      登录
                    </Link>
                    <Link className={cn(buttonVariants({ size: "sm" }))} href="/sign-up">
                      创建账号
                    </Link>
                  </Show>
                  <Show when="signed-in">
                    <UserButton />
                  </Show>
                </div>
              </header>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-w-0 flex-1">{children}</div>
              <AgentChatSidebar />
            </div>
          </TooltipProvider>
        </ClerkProvider>
        <Analytics />
      </body>
    </html>
  );
}
