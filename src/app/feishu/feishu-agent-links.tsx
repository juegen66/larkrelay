"use client";

import { useEffect, useMemo, useState } from "react";

import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/multi-select-dropdown";
import { WorkspacePanel, WorkspacePanelHeader } from "@/components/workspace-ui";
import { notifyAgentsChanged } from "@/lib/agents-sync";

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

  async function saveLinks(
    groupKey: string,
    nextAgentIds: number[],
    previousAgentIds: number[],
  ) {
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
        setSelectedAgentIdsByGroup((current) => ({
          ...current,
          [groupKey]: previousAgentIds,
        }));
        setError("error" in data ? data.error : "保存 Agent 关联失败");
        return;
      }

      setAgents(data.agents);
      setCapabilityGroups(data.capabilityGroups);
      setSelectedAgentIdsByGroup({
        feishu_docs: data.feishuDocsAgentIds,
        ...data.capabilityLinks,
      });
      notifyAgentsChanged();
      setMessage("已保存，对应 Agent 的能力组已自动更新");
    } catch {
      setSelectedAgentIdsByGroup((current) => ({
        ...current,
        [groupKey]: previousAgentIds,
      }));
      setError("保存 Agent 关联失败，请稍后重试");
    } finally {
      setSavingGroupKey(null);
    }
  }

  return (
    <WorkspacePanel className="w-full">
      <WorkspacePanelHeader
        description="在这里勾选 Agent 会立即写入数据库，并同步到 Agent 配置，无需再去 Agent 页点保存。"
        eyebrow="Agent Capability Mapping"
        title="哪些 Agent 使用飞书能力"
      />

      {isLoading ? (
        <p className="mt-5 text-sm text-muted-foreground">正在加载 Agent 列表...</p>
      ) : agents.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">
          还没有 Agent，请先在 Agent 页面创建一个。
        </p>
      ) : (
        <div className="mt-5 grid gap-5">
          {capabilityGroups.map((group) => (
            <div
              className="grid gap-3 rounded-2xl border border-border bg-background p-4"
              key={group.key}
            >
              <div>
                <h3 className="text-sm font-semibold text-foreground">{group.name}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{group.description}</p>
              </div>
              <MultiSelectDropdown
                isLoading={savingGroupKey === group.key}
                emptyLabel="未关联任何 Agent"
                menuLabel="选择 Agent"
                onChange={(nextIds) => {
                  const previousIds = selectedAgentIdsByGroup[group.key] ?? [];
                  setSelectedAgentIdsByGroup((current) => ({
                    ...current,
                    [group.key]: nextIds,
                  }));
                  void saveLinks(group.key, nextIds, previousIds);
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
    </WorkspacePanel>
  );
}
