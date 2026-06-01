import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { WorkspacePage } from "@/components/workspace-ui";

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
    <WorkspacePage>
      <FeishuAuthPage oauthResult={oauthResult} />
    </WorkspacePage>
  );
}
