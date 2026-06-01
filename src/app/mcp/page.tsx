import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { McpManager } from "./mcp-manager";

export default async function McpPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <div className="flex flex-1 bg-zinc-50 px-6 py-8 dark:bg-black">
      <McpManager />
    </div>
  );
}
