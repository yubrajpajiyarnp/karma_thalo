// Better Auth core tables (v1.7 schema) plus our profile fields on `user`.
import { boolean, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps, ts } from "./helpers";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // Profile (DECISIONS #6)
  timezone: text("timezone").notNull().default("UTC"),
  workingHours: jsonb("working_hours")
    .$type<{ start: string; end: string; days: number[] }>()
    .notNull()
    .default({ start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5] }),
  phone: text("phone"), // personal data: only shown to roles with people:view_phone
  skills: jsonb("skills").$type<string[]>().notNull().default([]),
  ...timestamps,
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  ...timestamps,
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  ...timestamps,
});
