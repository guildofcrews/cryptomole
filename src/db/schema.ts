import { relations, sql } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  uuid,
  pgEnum,
  primaryKey,
  date,
  varchar,
  boolean,
  integer,
  jsonb,
  numeric,
  unique,
  index,
} from "drizzle-orm/pg-core";

export const postStatusEnum = pgEnum("post_status", [
  "draft",
  "approved",
  "rejected",
]);

export const sourceTypeEnum = pgEnum("source_type", [
  "x",
  "inbox",
  "blog",
  "call",
  "announcement",
  "other",
]);

export const coinClassEnum = pgEnum("coin_class", [
  "project",
  "macro",
  "macro+project",
  "issuer",
]);

export const VALID_TOPICS = ["regulation", "etf", "legislation", "stablecoin-reg"] as const;
export type PostTopic = (typeof VALID_TOPICS)[number];

export const coins = pgTable("coins", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  ticker: text("ticker").notNull(),
  description: text("description"),
  website: text("website"),
  xHandle: text("x_handle"),
  discordUrl: text("discord_url"),
  telegramUrl: text("telegram_url"),
  logoUrl: text("logo_url"),
  coingeckoId: text("coingecko_id"),
  coinClass: coinClassEnum("coin_class").default("project"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const subcategories = pgTable("subcategories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  categoryId: uuid("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const coinCategories = pgTable(
  "coin_categories",
  {
    coinId: uuid("coin_id")
      .notNull()
      .references(() => coins.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.coinId, t.categoryId] })]
);

export const coinSubcategories = pgTable(
  "coin_subcategories",
  {
    coinId: uuid("coin_id")
      .notNull()
      .references(() => coins.id, { onDelete: "cascade" }),
    subcategoryId: uuid("subcategory_id")
      .notNull()
      .references(() => subcategories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.coinId, t.subcategoryId] })]
);

export const posts = pgTable("posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  coinId: uuid("coin_id")
    .notNull()
    .references(() => coins.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary"),
  body: text("body"),
  sourceType: sourceTypeEnum("source_type").notNull().default("other"),
  sourceUrl: text("source_url"),
  publishedAt: timestamp("published_at"),
  status: postStatusEnum("status").notNull().default("draft"),
  topics: text("topics").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const postCoins = pgTable(
  "post_coins",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    coinId: uuid("coin_id")
      .notNull()
      .references(() => coins.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.coinId] })]
);

export const coinsRelations = relations(coins, ({ many }) => ({
  posts: many(posts),
  coinCategories: many(coinCategories),
  coinSubcategories: many(coinSubcategories),
  postCoins: many(postCoins),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  subcategories: many(subcategories),
  coinCategories: many(coinCategories),
}));

export const subcategoriesRelations = relations(subcategories, ({ one, many }) => ({
  category: one(categories, {
    fields: [subcategories.categoryId],
    references: [categories.id],
  }),
  coinSubcategories: many(coinSubcategories),
}));

export const coinCategoriesRelations = relations(coinCategories, ({ one }) => ({
  coin: one(coins, {
    fields: [coinCategories.coinId],
    references: [coins.id],
  }),
  category: one(categories, {
    fields: [coinCategories.categoryId],
    references: [categories.id],
  }),
}));

export const coinSubcategoriesRelations = relations(coinSubcategories, ({ one }) => ({
  coin: one(coins, {
    fields: [coinSubcategories.coinId],
    references: [coins.id],
  }),
  subcategory: one(subcategories, {
    fields: [coinSubcategories.subcategoryId],
    references: [subcategories.id],
  }),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  coin: one(coins, {
    fields: [posts.coinId],
    references: [coins.id],
  }),
  postCoins: many(postCoins),
}));

export const postCoinsRelations = relations(postCoins, ({ one }) => ({
  post: one(posts, {
    fields: [postCoins.postId],
    references: [posts.id],
  }),
  coin: one(coins, {
    fields: [postCoins.coinId],
    references: [coins.id],
  }),
}));

// Device type enum for analytics
export const deviceTypeEnum = pgEnum("device_type", [
  "desktop",
  "mobile",
  "tablet",
]);

// Page views table for first-party analytics
// Visitor hash is a daily-salted SHA-256 of IP + UA (never stores raw IPs)
export const pageViews = pgTable("page_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  viewDate: date("view_date").notNull(),
  path: text("path").notNull(),
  visitorHash: varchar("visitor_hash", { length: 64 }).notNull(),
  referrerHost: text("referrer_host"),
  deviceType: deviceTypeEnum("device_type").notNull().default("desktop"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Mach method catalogue. A method is one Mach flow (Lockstep first).
export const methods = pgTable("methods", {
  id: text("id").primaryKey(),
  machFlowId: text("mach_flow_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  subscriptionModel: text("subscription_model").notNull(),
  visible: boolean("visible").notNull().default(false),
});

// Coin mapping for a method, plus the latest market status pushed by Mach.
// slug is the CryptoMole coin slug; symbol is the venue instrument (SOLUSDT).
export const methodCoins = pgTable(
  "method_coins",
  {
    methodId: text("method_id")
      .notNull()
      .references(() => methods.id),
    slug: text("slug").notNull(),
    symbol: text("symbol").notNull(),
    venue: text("venue").notNull(),
    groupNo: integer("group_no"),
    visible: boolean("visible").notNull().default(false),
    status: text("status"),
    liquidity: text("liquidity"),
    statusCheckedAt: timestamp("status_checked_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.methodId, t.slug] }),
    unique("method_coins_method_id_symbol_unique").on(t.methodId, t.symbol),
  ],
);

// Shared (and per-strategy) Mach subscriptions. Events map here by external_ref.
export const methodSubscriptions = pgTable("method_subscriptions", {
  machSubscriptionId: integer("mach_subscription_id").primaryKey(),
  methodId: text("method_id")
    .notNull()
    .references(() => methods.id),
  externalRef: text("external_ref").notNull().unique(),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Mock trades booked from Mach. Keyed by the Mach subscription and trade id so
// out-of-order opened/closed/voided events upsert the same row.
export const trades = pgTable(
  "trades",
  {
    machSubscriptionId: integer("mach_subscription_id").notNull(),
    tradeId: text("trade_id").notNull(),
    methodId: text("method_id")
      .notNull()
      .references(() => methods.id),
    slug: text("slug").notNull(),
    symbol: text("symbol").notNull(),
    venue: text("venue").notNull(),
    baseAsset: text("base_asset").notNull(),
    quoteAsset: text("quote_asset").notNull(),
    side: text("side").notNull(),
    status: text("status").notNull(),
    entryTime: timestamp("entry_time", { withTimezone: true }).notNull(),
    entryPrice: numeric("entry_price").notNull(),
    exitTime: timestamp("exit_time", { withTimezone: true }),
    exitPrice: numeric("exit_price"),
    exitReason: text("exit_reason"),
    net: numeric("net"),
    bookedNet: numeric("booked_net"),
    result: text("result"),
    feeRate: numeric("fee_rate"),
    holdMinutes: numeric("hold_minutes"),
    fillQuality: text("fill_quality"),
    revision: integer("revision").notNull().default(0),
    voidReason: text("void_reason"),
    model: text("model"),
    reasons: jsonb("reasons").$type<string[] | null>(),
    signalPrice: numeric("signal_price"),
    stopPrice: numeric("stop_price"),
    targetPrice: numeric("target_price"),
    stake: numeric("stake"),
    filled: numeric("filled"),
    gross: numeric("gross"),
    bestPrice: numeric("best_price"),
    worstPrice: numeric("worst_price"),
    extra: jsonb("extra")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    source: text("source").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.machSubscriptionId, t.tradeId] })],
);

// Dedup ledger for inbound CloudEvent ids. Retain rows for 45 days; pruning
// uses received_at and is intentionally not part of the receiver.
// Latest signal.changed view per method and coin. No UI yet.
export const methodSignals = pgTable(
  "method_signals",
  {
    methodId: text("method_id")
      .notNull()
      .references(() => methods.id),
    slug: text("slug").notNull(),
    symbol: text("symbol").notNull(),
    direction: text("direction"),
    family: text("family"),
    timeframe: text("timeframe"),
    reasons: jsonb("reasons").$type<string[] | null>(),
    price: numeric("price"),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.methodId, t.slug] })],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("webhook_events_received_at_idx").on(t.receivedAt)],
);

// Signed-in CryptoMole users. google_sub is the stable Google account id.
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  googleSub: text("google_sub").notNull().unique(),
  email: text("email").notNull(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

// A user's choice of method and coins from a start time. Shared methods never
// create a Mach subscription per strategy; mach_subscription_id is for
// per_strategy methods only.
export const strategies = pgTable(
  "strategies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    methodId: text("method_id")
      .notNull()
      .references(() => methods.id),
    name: text("name").notNull(),
    machSubscriptionId: integer("mach_subscription_id"),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
  },
  (t) => [index("strategies_user_id_status_idx").on(t.userId, t.status)],
);

// When each coin was in a strategy. A coin can leave and later rejoin, so
// (strategy_id, slug) is not unique; each stay is its own row.
export const strategyCoins = pgTable(
  "strategy_coins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    strategyId: uuid("strategy_id")
      .notNull()
      .references(() => strategies.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [index("strategy_coins_strategy_id_slug_idx").on(t.strategyId, t.slug)],
);

export const methodsRelations = relations(methods, ({ many }) => ({
  coins: many(methodCoins),
  subscriptions: many(methodSubscriptions),
  trades: many(trades),
  signals: many(methodSignals),
  strategies: many(strategies),
}));

export const methodCoinsRelations = relations(methodCoins, ({ one }) => ({
  method: one(methods, {
    fields: [methodCoins.methodId],
    references: [methods.id],
  }),
}));

export const methodSignalsRelations = relations(methodSignals, ({ one }) => ({
  method: one(methods, {
    fields: [methodSignals.methodId],
    references: [methods.id],
  }),
}));

export const methodSubscriptionsRelations = relations(methodSubscriptions, ({ one }) => ({
  method: one(methods, {
    fields: [methodSubscriptions.methodId],
    references: [methods.id],
  }),
}));

export const tradesRelations = relations(trades, ({ one }) => ({
  method: one(methods, {
    fields: [trades.methodId],
    references: [methods.id],
  }),
}));

export const usersRelations = relations(users, ({ many }) => ({
  strategies: many(strategies),
}));

export const strategiesRelations = relations(strategies, ({ one, many }) => ({
  user: one(users, {
    fields: [strategies.userId],
    references: [users.id],
  }),
  method: one(methods, {
    fields: [strategies.methodId],
    references: [methods.id],
  }),
  coins: many(strategyCoins),
}));

export const strategyCoinsRelations = relations(strategyCoins, ({ one }) => ({
  strategy: one(strategies, {
    fields: [strategyCoins.strategyId],
    references: [strategies.id],
  }),
}));

export type Coin = typeof coins.$inferSelect;
export type NewCoin = typeof coins.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Subcategory = typeof subcategories.$inferSelect;
export type NewSubcategory = typeof subcategories.$inferInsert;
export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type PostCoin = typeof postCoins.$inferSelect;
export type NewPostCoin = typeof postCoins.$inferInsert;
export type CoinClass = typeof coinClassEnum.enumValues[number];
export type PageView = typeof pageViews.$inferSelect;
export type NewPageView = typeof pageViews.$inferInsert;
export type DeviceType = typeof deviceTypeEnum.enumValues[number];
export type Method = typeof methods.$inferSelect;
export type NewMethod = typeof methods.$inferInsert;
export type MethodCoin = typeof methodCoins.$inferSelect;
export type NewMethodCoin = typeof methodCoins.$inferInsert;
export type MethodSubscription = typeof methodSubscriptions.$inferSelect;
export type NewMethodSubscription = typeof methodSubscriptions.$inferInsert;
export type Trade = typeof trades.$inferSelect;
export type NewTrade = typeof trades.$inferInsert;
export type MethodSignal = typeof methodSignals.$inferSelect;
export type NewMethodSignal = typeof methodSignals.$inferInsert;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type NewWebhookEvent = typeof webhookEvents.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Strategy = typeof strategies.$inferSelect;
export type NewStrategy = typeof strategies.$inferInsert;
export type StrategyCoin = typeof strategyCoins.$inferSelect;
export type NewStrategyCoin = typeof strategyCoins.$inferInsert;
