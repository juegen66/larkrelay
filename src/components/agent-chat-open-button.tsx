"use client";

import { MessageSquareTextIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

type AgentChatOpenButtonProps = {
  className?: string;
  showIcon?: boolean;
};

export function AgentChatOpenButton({
  className,
  showIcon = false,
}: AgentChatOpenButtonProps) {
  return (
    <Button
      className={className}
      onClick={() => {
        window.dispatchEvent(new CustomEvent("xingyun:open-agent-chat"));
      }}
      size="sm"
      type="button"
      variant="outline"
    >
      {showIcon ? <MessageSquareTextIcon className="size-4" /> : null}
      Assistant
    </Button>
  );
}
