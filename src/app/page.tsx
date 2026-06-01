import { Show } from "@clerk/nextjs";
import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center bg-zinc-50 px-6 py-16 dark:bg-black">
      <main className="flex w-full max-w-2xl flex-col items-center gap-8 text-center">
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
            Clerk + Feishu
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-5xl">
            登录后绑定你的飞书应用
          </h1>
          <p className="text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            使用 Clerk 管理账号，每个账号保存一套飞书开放平台应用凭据，用于多用户机器人接入。
          </p>
        </div>

        <Show when="signed-out">
          <div className="flex flex-col gap-4 sm:flex-row">
            <Link
              href="/sign-in"
              className="inline-flex h-12 min-w-[140px] items-center justify-center rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              前往登录
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex h-12 min-w-[140px] items-center justify-center rounded-full border border-zinc-300 px-6 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
            >
              创建账号
            </Link>
          </div>
        </Show>

        <Show when="signed-in">
          <div className="flex w-full flex-col gap-4">
            <Link
              href="/feishu"
              className="inline-flex h-11 items-center justify-center rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              飞书授权与绑定
            </Link>
            <Link
              href="/agents"
              className="inline-flex h-11 items-center justify-center rounded-md border border-zinc-300 px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-white dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
            >
              管理自定义 Agent
            </Link>
            <Link
              href="/mcp"
              className="inline-flex h-11 items-center justify-center rounded-md border border-zinc-300 px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-white dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
            >
              管理 MCP 外部能力
            </Link>
          </div>
        </Show>
      </main>
    </div>
  );
}
