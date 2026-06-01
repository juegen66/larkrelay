import { Show } from "@clerk/nextjs";
import Link from "next/link";

import { AgentManager } from "./agent-manager";

export default function AgentsPage() {
  return (
    <div className="flex flex-1 bg-zinc-50 px-5 py-8 dark:bg-black sm:px-8">
      <Show when="signed-out">
        <main className="mx-auto flex w-full max-w-xl flex-col items-center justify-center gap-5 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            登录后管理 Agent
          </h1>
          <Link
            href="/sign-in"
            className="inline-flex h-11 items-center justify-center rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
          >
            前往登录
          </Link>
        </main>
      </Show>

      <Show when="signed-in">
        <AgentManager />
      </Show>
    </div>
  );
}
