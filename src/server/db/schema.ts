import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

/** 示例表：按业务需要增删改 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  email: text("email"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
