import { and, eq, sql } from "drizzle-orm";

import {
  CAPABILITY_GROUP_KEYS,
  type CapabilityGroupKey,
  isCapabilityGroupKey,
} from "@/mastra/capabilities";
import { db } from "@/server/db";
import { agentCapabilityGroups, userAgents } from "@/server/db/schema";

async function listCapabilityGroupKeysByAgent(clerkId: string) {
  const rows = await db
    .select({
      agentId: agentCapabilityGroups.agentId,
      groupKey: agentCapabilityGroups.groupKey,
    })
    .from(agentCapabilityGroups)
    .where(
      and(
        eq(agentCapabilityGroups.clerkId, clerkId),
        eq(agentCapabilityGroups.isActive, true),
      ),
    );

  return rows.reduce<Record<number, string[]>>((acc, row) => {
    acc[row.agentId] ??= [];
    acc[row.agentId]?.push(row.groupKey);
    return acc;
  }, {});
}

async function replaceAgentCapabilityGroups(
  clerkId: string,
  agentId: number,
  capabilityGroups: string[],
) {
  await db
    .update(agentCapabilityGroups)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(
      and(
        eq(agentCapabilityGroups.clerkId, clerkId),
        eq(agentCapabilityGroups.agentId, agentId),
      ),
    );

  if (capabilityGroups.length === 0) {
    return;
  }

  await db
    .insert(agentCapabilityGroups)
    .values(
      capabilityGroups.map((groupKey) => ({
        clerkId,
        agentId,
        groupKey,
        isActive: true,
      })),
    )
    .onConflictDoUpdate({
      target: [
        agentCapabilityGroups.agentId,
        agentCapabilityGroups.groupKey,
      ],
      set: { isActive: true, updatedAt: sql`now()` },
    });
}

export async function listAgentIdsByCapabilityGroup(
  clerkId: string,
  groupKey: CapabilityGroupKey,
) {
  const groupsByAgent = await listCapabilityGroupKeysByAgent(clerkId);

  return Object.entries(groupsByAgent)
    .filter(([, groupKeys]) => groupKeys.includes(groupKey))
    .map(([agentId]) => Number(agentId));
}

export async function syncCapabilityGroupAgentLinks(
  clerkId: string,
  groupKey: CapabilityGroupKey,
  agentIds: number[],
) {
  if (!isCapabilityGroupKey(groupKey)) {
    throw new Error("unsupported capability group");
  }

  const agents = await db
    .select({ id: userAgents.id })
    .from(userAgents)
    .where(and(eq(userAgents.clerkId, clerkId), eq(userAgents.isActive, true)));

  const validAgentIds = new Set(agents.map((agent) => agent.id));
  const targetAgentIds = new Set(agentIds.filter((id) => validAgentIds.has(id)));
  const groupsByAgent = await listCapabilityGroupKeysByAgent(clerkId);

  for (const agent of agents) {
    const currentGroups = groupsByAgent[agent.id] ?? [];
    const shouldHave = targetAgentIds.has(agent.id);
    const has = currentGroups.includes(groupKey);

    if (shouldHave && !has) {
      await replaceAgentCapabilityGroups(clerkId, agent.id, [
        ...new Set([...currentGroups, groupKey]),
      ]);
      continue;
    }

    if (!shouldHave && has) {
      await replaceAgentCapabilityGroups(
        clerkId,
        agent.id,
        currentGroups.filter((key) => key !== groupKey),
      );
    }
  }
}

export function isSupportedCapabilityLinkGroup(
  value: string,
): value is CapabilityGroupKey {
  return CAPABILITY_GROUP_KEYS.includes(value as CapabilityGroupKey);
}
