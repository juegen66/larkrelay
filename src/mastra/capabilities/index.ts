import type { ToolsInput } from "@mastra/core/agent";

import { createFeishuDocsTools } from "./feishu-docs";

export const CAPABILITY_GROUP_KEYS = ["feishu_docs"] as const;

export type CapabilityGroupKey = (typeof CAPABILITY_GROUP_KEYS)[number];

type CapabilityGroupDefinition = {
  key: CapabilityGroupKey;
  name: string;
  description: string;
  requiresFeishuUserAuth: boolean;
  createTools: () => ToolsInput;
};

export const capabilityGroupRegistry: Record<
  CapabilityGroupKey,
  CapabilityGroupDefinition
> = {
  feishu_docs: {
    key: "feishu_docs",
    name: "飞书文档",
    description: "搜索、读取、创建并追加当前用户有权限访问的飞书文档。",
    requiresFeishuUserAuth: true,
    createTools: createFeishuDocsTools,
  },
};

export function isCapabilityGroupKey(value: string): value is CapabilityGroupKey {
  return CAPABILITY_GROUP_KEYS.includes(value as CapabilityGroupKey);
}

export function createToolsForCapabilityGroups(groupKeys: string[]) {
  return groupKeys.reduce<ToolsInput>((tools, groupKey) => {
    if (!isCapabilityGroupKey(groupKey)) {
      return tools;
    }

    return {
      ...tools,
      ...capabilityGroupRegistry[groupKey].createTools(),
    };
  }, {});
}

export function getPublicCapabilityGroups() {
  return CAPABILITY_GROUP_KEYS.map((key) => {
    const group = capabilityGroupRegistry[key];
    return {
      key: group.key,
      name: group.name,
      description: group.description,
      requiresFeishuUserAuth: group.requiresFeishuUserAuth,
    };
  });
}
