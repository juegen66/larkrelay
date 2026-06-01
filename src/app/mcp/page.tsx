import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { WorkspacePage } from "@/components/workspace-ui";

import { McpManager } from "./mcp-manager";

export default async function McpPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <WorkspacePage>
      <McpManager />
    </WorkspacePage>
  );
}
