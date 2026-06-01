import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** 示例表：按业务需要增删改 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  email: text("email"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const feishuAppCredentials = pgTable("feishu_app_credentials", {
  id: serial("id").primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  appId: text("app_id").notNull().unique(),
  encryptedAppSecret: text("encrypted_app_secret").notNull(),
  encryptedVerificationToken: text("encrypted_verification_token").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const feishuUserTokens = pgTable(
  "feishu_user_tokens",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull().unique(),
    appId: text("app_id").notNull(),
    feishuUserId: text("feishu_user_id"),
    openId: text("open_id"),
    unionId: text("union_id"),
    encryptedAccessToken: text("encrypted_access_token").notNull(),
    encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }).notNull(),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("feishu_user_tokens_clerk_id_idx").on(table.clerkId),
    index("feishu_user_tokens_app_id_idx").on(table.appId),
  ],
);

export const agentRouteScopeType = pgEnum("agent_route_scope_type", [
  "command",
  "chat",
  "user",
  "default",
]);

export const userAgents = pgTable(
  "user_agents",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    instructions: text("instructions").notNull(),
    model: text("model"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("user_agents_clerk_id_slug_idx").on(table.clerkId, table.slug),
    index("user_agents_clerk_id_idx").on(table.clerkId),
  ],
);

export const agentCapabilityGroups = pgTable(
  "agent_capability_groups",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    agentId: integer("agent_id")
      .notNull()
      .references(() => userAgents.id),
    groupKey: text("group_key").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("agent_capability_groups_agent_group_idx").on(
      table.agentId,
      table.groupKey,
    ),
    index("agent_capability_groups_clerk_id_idx").on(table.clerkId),
    index("agent_capability_groups_agent_id_idx").on(table.agentId),
  ],
);

export const agentRoutes = pgTable(
  "agent_routes",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    agentId: integer("agent_id")
      .notNull()
      .references(() => userAgents.id),
    scopeType: agentRouteScopeType("scope_type").notNull(),
    scopeValue: text("scope_value").notNull(),
    priority: integer("priority").default(100).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("agent_routes_lookup_idx").on(
      table.clerkId,
      table.scopeType,
      table.scopeValue,
      table.isActive,
    ),
    index("agent_routes_agent_id_idx").on(table.agentId),
  ],
);
