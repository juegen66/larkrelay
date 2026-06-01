import type { Metadata } from "next";
import { ClerkProvider, Show, UserButton } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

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
  title: "星云飞书",
  description: "Clerk 登录注册示例",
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
            <header className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <Link
                href="/"
                className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
              >
                星云飞书
              </Link>
              <div className="flex items-center gap-3">
                <Show when="signed-in">
                  <Link
                    href="/feishu"
                    className="rounded-md px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    飞书
                  </Link>
                  <Link
                    href="/agents"
                    className="rounded-md px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    Agent
                  </Link>
                  <Link
                    href="/mcp"
                    className="rounded-md px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    MCP
                  </Link>
                </Show>
                <Show when="signed-out">
                  <Link
                    href="/sign-in"
                    className="rounded-full px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    登录
                  </Link>
                  <Link
                    href="/sign-up"
                    className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    注册
                  </Link>
                </Show>
                <Show when="signed-in">
                  <UserButton />
                </Show>
              </div>
            </header>
            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1">{children}</div>
              <AgentChatSidebar />
            </div>
          </TooltipProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
