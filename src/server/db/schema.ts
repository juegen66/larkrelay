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
  encryptedEncryptKey: text("encrypted_encrypt_key"),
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

export const feishuConversationMessages = pgTable(
  "feishu_conversation_messages",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    appId: text("app_id").notNull(),
    chatId: text("chat_id").notNull(),
    messageId: text("message_id"),
    senderOpenId: text("sender_open_id"),
    role: text("role").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("feishu_conversation_messages_chat_idx").on(
      table.clerkId,
      table.chatId,
      table.createdAt,
    ),
    index("feishu_conversation_messages_message_idx").on(table.messageId),
    uniqueIndex("feishu_conversation_messages_user_message_idx").on(
      table.clerkId,
      table.messageId,
      table.role,
    ),
  ],
);

export const feishuWebhookEventStatus = pgEnum("feishu_webhook_event_status", [
  "received",
  "queued",
  "processing",
  "done",
  "failed",
]);

export const feishuWebhookEvents = pgTable(
  "feishu_webhook_events",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    appId: text("app_id").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    messageId: text("message_id"),
    status: feishuWebhookEventStatus("status").default("received").notNull(),
    payload: text("payload").notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    lastError: text("last_error"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("feishu_webhook_events_app_event_idx").on(
      table.appId,
      table.eventId,
    ),
    index("feishu_webhook_events_status_idx").on(table.status, table.updatedAt),
    index("feishu_webhook_events_message_idx").on(table.messageId),
  ],
);

export const agentRouteScopeType = pgEnum("agent_route_scope_type", [
  "command",
  "chat",
  "user",
  "default",
]);

export const mcpServerAuthType = pgEnum("mcp_server_auth_type", [
  "none",
  "bearer_token",
  "custom_headers",
]);

export const mcpServerValidationStatus = pgEnum("mcp_server_validation_status", [
  "unknown",
  "success",
  "error",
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

export const userMcpServers = pgTable(
  "user_mcp_servers",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    serverUrl: text("server_url").notNull(),
    authType: mcpServerAuthType("auth_type").default("none").notNull(),
    encryptedAuthConfig: text("encrypted_auth_config"),
    isActive: boolean("is_active").default(true).notNull(),
    lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }),
    lastValidationStatus: mcpServerValidationStatus("last_validation_status")
      .default("unknown")
      .notNull(),
    lastValidationError: text("last_validation_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("user_mcp_servers_clerk_id_idx").on(table.clerkId),
    index("user_mcp_servers_status_idx").on(
      table.clerkId,
      table.isActive,
      table.lastValidationStatus,
    ),
  ],
);

export const agentMcpServers = pgTable(
  "agent_mcp_servers",
  {
    id: serial("id").primaryKey(),
    clerkId: text("clerk_id").notNull(),
    agentId: integer("agent_id")
      .notNull()
      .references(() => userAgents.id),
    mcpServerId: integer("mcp_server_id")
      .notNull()
      .references(() => userMcpServers.id),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("agent_mcp_servers_agent_server_idx").on(
      table.agentId,
      table.mcpServerId,
    ),
    index("agent_mcp_servers_clerk_id_idx").on(table.clerkId),
    index("agent_mcp_servers_agent_id_idx").on(table.agentId),
    index("agent_mcp_servers_server_id_idx").on(table.mcpServerId),
  ],
);
