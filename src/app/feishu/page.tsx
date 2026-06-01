import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { FeishuAuthPage } from "./feishu-auth-page";

export default async function FeishuPage({
  searchParams,
}: {
  searchParams: Promise<{ feishu_oauth?: string }>;
}) {
  const { userId } = await auth();
  const { feishu_oauth: oauthResult } = await searchParams;

  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <div className="flex flex-1 bg-zinc-50 px-6 py-8 dark:bg-black">
      <FeishuAuthPage oauthResult={oauthResult} />
    </div>
  );
}
