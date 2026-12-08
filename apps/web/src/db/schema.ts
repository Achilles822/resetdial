import {
  pgTable,
  text,
  timestamp,
  integer,
  jsonb,
  primaryKey,
} from "drizzle-orm/pg-core";
import type {
  AppLanguage,
  MonitorHealth,
  PoolOverride,
  PostContextItem,
  ProviderId,
  ResetSchedule,
  ResetSourcePost,
} from "@reset-monitor/shared";

/** 监控源元信息与同步游标 */
export const providerStates = pgTable("provider_states", {
  provider: text("provider").primaryKey(),
  lastFullEtag: text("last_full_etag"),
  lastRecentEtag: text("last_recent_etag"),
  checkedAt: text("checked_at"),
  historyFrom: text("history_from"),
  totalCount: integer("total_count").notNull().default(0),
  monitorJson: jsonb("monitor_json").$type<MonitorHealth | null>(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  fullSyncedAt: timestamp("full_synced_at", { withTimezone: true }),
});

/** 结构化重置事件（长期归档，避免上游 30 天后裁剪推文全文） */
export const resetEvents = pgTable(
  "reset_events",
  {
    provider: text("provider").notNull(),
    id: text("id").notNull(),
    type: text("type").notNull(),
    label: text("label").notNull(),
    displayLabel: text("display_label").notNull(),
    status: text("status").notNull(),
    title: text("title").notNull(),
    scope: text("scope").notNull().default(""),
    audienceZh: text("audience_zh"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    confirmedAt: text("confirmed_at"),
    occurredOn: text("occurred_on"),
    scheduleJson: jsonb("schedule_json").$type<ResetSchedule | null>(),
    postsJson: jsonb("posts_json").$type<ResetSourcePost[]>().notNull().default([]),
    url: text("url").notNull(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.id] })]
);

/** 相关推文与官方动态归档 */
export const sourcePosts = pgTable(
  "source_posts",
  {
    provider: text("provider").notNull(),
    postId: text("post_id").notNull(),
    author: text("author").notNull(),
    publishedAt: text("published_at").notNull(),
    stage: text("stage"),
    kind: text("kind"),
    textZh: text("text_zh").notNull().default(""),
    textEn: text("text_en").notNull().default(""),
    fullTextZh: text("full_text_zh"),
    fullTextEn: text("full_text_en"),
    contextJson: jsonb("context_json").$type<PostContextItem[]>().notNull().default([]),
    url: text("url").notNull(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.postId] })]
);

/** Windows / macOS 多设备同步的用户偏好、订阅列表、已读通知与个人窗口校准 */
export const userStates = pgTable("user_states", {
  profileKey: text("profile_key").primaryKey(),
  language: text("language").$type<AppLanguage>().notNull().default("zh"),
  subscribedProviders: jsonb("subscribed_providers")
    .$type<ProviderId[]>()
    .notNull()
    .default(["antigravity", "codex", "claude"]),
  notifiedKeys: jsonb("notified_keys").$type<string[]>().notNull().default([]),
  poolOverridesJson: jsonb("pool_overrides_json")
    .$type<Record<string, PoolOverride>>()
    .notNull()
    .default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
