import { and, eq } from "drizzle-orm";

import { db } from "@/server/db";
import { userAgents } from "@/server/db/schema";

const AGENT_REFERENCE_PATTERN = /@agent:([a-z0-9_-]{2,40})/gi;

type AgentReferenceNode = {
  id: number;
  slug: string;
  instructions: string;
};

export class AgentReferenceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentReferenceValidationError";
  }
}

export function parseAgentReferences(instructions: string) {
  const references = new Set<string>();

  for (const match of instructions.matchAll(AGENT_REFERENCE_PATTERN)) {
    const slug = match[1]?.toLowerCase();
    if (slug) {
      references.add(slug);
    }
  }

  return [...references];
}

export function isAgentReferenceValidationError(
  error: unknown,
): error is AgentReferenceValidationError {
  return error instanceof AgentReferenceValidationError;
}

export async function validateAgentReferences(params: {
  clerkId: string;
  currentAgentId?: number;
  currentSlug: string;
  instructions: string;
}) {
  const currentSlug = params.currentSlug.toLowerCase();
  const activeAgents = await db
    .select({
      id: userAgents.id,
      slug: userAgents.slug,
      instructions: userAgents.instructions,
    })
    .from(userAgents)
    .where(and(eq(userAgents.clerkId, params.clerkId), eq(userAgents.isActive, true)));

  const graph = new Map<string, AgentReferenceNode>();
  for (const agent of activeAgents) {
    if (params.currentAgentId && agent.id === params.currentAgentId) {
      continue;
    }
    graph.set(agent.slug.toLowerCase(), {
      id: agent.id,
      slug: agent.slug.toLowerCase(),
      instructions: agent.instructions,
    });
  }

  graph.set(currentSlug, {
    id: params.currentAgentId ?? -1,
    slug: currentSlug,
    instructions: params.instructions,
  });

  const directReferences = parseAgentReferences(params.instructions);
  const missingReferences = directReferences.filter((slug) => !graph.has(slug));
  if (missingReferences.length > 0) {
    throw new AgentReferenceValidationError(
      `引用的 Agent 不存在或未启用：${missingReferences.join(", ")}`,
    );
  }

  if (directReferences.includes(currentSlug)) {
    throw new AgentReferenceValidationError("Agent 不能引用自己");
  }

  const visited = new Set<string>();

  function visit(slug: string, stack: string[]) {
    if (stack.includes(slug)) {
      const cycle = [...stack.slice(stack.indexOf(slug)), slug].join(" -> ");
      throw new AgentReferenceValidationError(`Agent 引用存在循环：${cycle}`);
    }

    if (visited.has(slug)) {
      return;
    }

    const node = graph.get(slug);
    if (!node) {
      return;
    }

    const nextStack = [...stack, slug];
    for (const reference of parseAgentReferences(node.instructions)) {
      visit(reference, nextStack);
    }
    visited.add(slug);
  }

  visit(currentSlug, []);
}
