import { Show } from "@clerk/nextjs";
import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-zinc-50 px-6 py-24 dark:bg-black">
      <main className="flex w-full max-w-2xl flex-col items-center gap-8 text-center">
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
            Clerk Authentication
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-5xl">
            登录与注册已就绪
          </h1>
          <p className="text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            使用 Clerk 预置组件完成邮箱、社交账号登录与注册。你可以访问独立页面，或使用顶部导航栏的弹窗模式。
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
          <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-5 dark:border-zinc-800 dark:bg-zinc-950">
            <p className="text-base text-zinc-700 dark:text-zinc-300">
              你已登录，点击右上角头像可管理账号或退出。
            </p>
          </div>
        </Show>
      </main>
    </div>
  );
}
