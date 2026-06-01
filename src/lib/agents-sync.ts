export const AGENTS_CHANGED_EVENT = "xingyunfeishu:agents-changed";

export type AgentsChangedDetail = {
  selectAgentId?: number;
};

export function notifyAgentsChanged(detail?: AgentsChangedDetail) {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<AgentsChangedDetail>(AGENTS_CHANGED_EVENT, { detail }),
  );
}

export function subscribeAgentsChanged(
  listener: (detail: AgentsChangedDetail | undefined) => void,
) {
  if (typeof window === "undefined") {
    return () => {};
  }

  function onChange(event: Event) {
    const customEvent = event as CustomEvent<AgentsChangedDetail | undefined>;
    listener(customEvent.detail);
  }

  window.addEventListener(AGENTS_CHANGED_EVENT, onChange);
  return () => window.removeEventListener(AGENTS_CHANGED_EVENT, onChange);
}
