"use client";

import { useEffect, useMemo, useState } from "react";

import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/multi-select-dropdown";

type AgentSummary = {
  id: number;
  slug: string;
  name: string;
};

type CapabilityGroup = {
  key: string;
  name: string;
  description: string;
  requiresFeishuUserAuth: boolean;
};

type CapabilityLinksResponse = {
  agents: AgentSummary[];
  capabilityGroups: CapabilityGroup[];
  capabilityLinks: Record<string, number[]>;
  feishuDocsAgentIds: number[];
};

export function FeishuAgentLinks() {
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [capabilityGroups, setCapabilityGroups] = useState<CapabilityGroup[]>([]);
  const [selectedAgentIdsByGroup, setSelectedAgentIdsByGroup] = useState<
    Record<string, number[]>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [savingGroupKey, setSavingGroupKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const agentOptions = useMemo<MultiSelectOption[]>(
    () =>
      agents.map((agent) => ({
        id: agent.id,
        label: agent.name,
        description: `@agent:${agent.slug}`,
      })),
    [agents],
  );

  useEffect(() => {
    let ignore = false;

    async function loadLinks() {
      try {
        const response = await fetch("/api/feishu/capability-links");
        const data = (await response.json()) as CapabilityLinksResponse | {
          error: string;
        };

        if (ignore) {
          return;
        }

        if (!response.ok || "error" in data) {
          setError("error" in data ? data.error : "读取 Agent 关联失败");
          return;
        }

        setAgents(data.agents);
        setCapabilityGroups(data.capabilityGroups);
        setSelectedAgentIdsByGroup({
          feishu_docs: data.feishuDocsAgentIds,
          ...data.capabilityLinks,
        });
      } catch {
        if (!ignore) {
          setError("读取 Agent 关联失败");
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    void loadLinks();

    return () => {
      ignore = true;
    };
  }, []);

  async function saveLinks(groupKey: string, nextAgentIds: number[]) {
    setSavingGroupKey(groupKey);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/feishu/capability-links", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupKey, agentIds: nextAgentIds }),
      });
      const data = (await response.json()) as CapabilityLinksResponse | {
        error: string;
      };

      if (!response.ok || "error" in data) {
        setError("error" in data ? data.error : "保存 Agent 关联失败");
        return;
      }

      setAgents(data.agents);
      setCapabilityGroups(data.capabilityGroups);
      setSelectedAgentIdsByGroup({
        feishu_docs: data.feishuDocsAgentIds,
        ...data.capabilityLinks,
      });
      setMessage("Agent 关联已更新");
    } catch {
      setError("保存 Agent 关联失败，请稍后重试");
    } finally {
      setSavingGroupKey(null);
    }
  }

  return (
    <section className="w-full rounded-lg border border-zinc-200 bg-white p-6 text-left shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-col gap-2 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <p className="text-sm font-medium text-zinc-500">Agent 关联</p>
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          哪些 Agent 使用飞书能力
        </h2>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          在这里勾选 Agent，等同于在 Agent 编辑页开启对应的飞书能力组。
        </p>
      </div>

      {isLoading ? (
        <p className="mt-5 text-sm text-zinc-500">正在加载 Agent 列表...</p>
      ) : agents.length === 0 ? (
        <p className="mt-5 text-sm text-zinc-500">
          还没有 Agent，请先在 Agent 页面创建一个。
        </p>
      ) : (
        <div className="mt-5 grid gap-5">
          {capabilityGroups.map((group) => (
            <div
              className="grid gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-black"
              key={group.key}
            >
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  {group.name}
                </h3>
                <p className="mt-1 text-sm leading-6 text-zinc-500">
                  {group.description}
                </p>
              </div>
              <MultiSelectDropdown
                disabled={savingGroupKey === group.key}
                emptyLabel="未关联任何 Agent"
                menuLabel="选择 Agent"
                onChange={(nextIds) => {
                  setSelectedAgentIdsByGroup((current) => ({
                    ...current,
                    [group.key]: nextIds,
                  }));
                  void saveLinks(group.key, nextIds);
                }}
                options={agentOptions}
                selectedIds={selectedAgentIdsByGroup[group.key] ?? []}
                triggerLabel="关联 Agent"
              />
            </div>
          ))}
        </div>
      )}

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mt-4 text-sm text-emerald-700">{message}</p> : null}
    </section>
  );
}
