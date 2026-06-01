import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-7xl flex-1 items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid w-full max-w-5xl gap-6 rounded-[28px] border border-[color:var(--border-strong)] bg-[color:var(--panel)] p-6 shadow-[0_1px_0_rgba(36,30,24,0.04)] lg:grid-cols-[minmax(0,1fr)_440px] lg:p-8">
        <div className="hidden flex-col justify-between rounded-[24px] border border-border bg-background/80 p-8 lg:flex">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Create Account
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-foreground">
              建一个真正可运营的飞书 Agent 后台。
            </h1>
            <p className="text-sm leading-7 text-muted-foreground">
              注册后你会进入统一工作区，依次完成飞书绑定、Agent 配置和 MCP 接入，不再需要在零散页面之间切换。
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center rounded-[24px] border border-border bg-card px-2 py-4">
          <SignUp
            appearance={{
              variables: {
                colorBackground: "#fcfaf5",
                colorInputBackground: "#f6f1e8",
                colorInputText: "#332b23",
                colorPrimary: "#2f2923",
                colorText: "#2f2923",
                colorTextSecondary: "#73675b",
                borderRadius: "0.75rem",
              },
            }}
          />
        </div>
      </div>
    </div>
  );
}
