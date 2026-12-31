import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  coins,
  methodCoins,
  methods,
  strategies,
  strategyCoins,
  trades,
  users,
  type Trade,
} from "@/db/schema";
import { toNumber } from "./format";
import {
  METHOD_RESULTS_WINDOW_MS,
  type MethodPickerStats,
} from "./method-ranks";
import { catalogueSortIndex } from "@/lib/mach/methods";
import type { TradingDatabase } from "./db";
import type { GoogleProfile } from "@/lib/auth/oauth";

export type MethodCoinView = {
  slug: string;
  symbol: string;
  name: string | null;
  ticker: string | null;
  status: string | null;
  liquidity: string | null;
};

export type MethodView = {
  id: string;
  name: string;
  description: string | null;
  coins: MethodCoinView[];
};

export type TradeView = {
  tradeId: string;
  slug: string;
  symbol: string;
  side: string;
  status: string;
  entryTime: string;
  entryPrice: number | null;
  exitTime: string | null;
  exitPrice: number | null;
  exitReason: string | null;
  net: number | null;
  result: string | null;
  feeRate: number | null;
  holdMinutes: number | null;
  reasons: string[] | null;
};

export type StrategyTotals = {
  trades: number;
  wins: number;
  losses: number;
  flat: number;
  winRate: number | null;
  totalNet: number;
  openTrades: number;
  avgHoldMinutes: number | null;
  lastTradeAt: string | null;
};

export type StrategyCoinView = {
  slug: string;
  status: string | null;
  liquidity: string | null;
};

export type StrategyView = {
  id: string;
  name: string;
  methodId: string;
  methodName: string;
  status: string;
  createdAt: string;
  stoppedAt: string | null;
  coins: StrategyCoinView[];
  totals: StrategyTotals;
};

const TRADE_PAGE_SIZE = 50;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function serializeTrade(row: Trade): TradeView {
  return {
    tradeId: row.tradeId,
    slug: row.slug,
    symbol: row.symbol,
    side: row.side,
    status: row.status,
    entryTime: row.entryTime.toISOString(),
    entryPrice: toNumber(row.entryPrice),
    exitTime: iso(row.exitTime),
    exitPrice: toNumber(row.exitPrice),
    exitReason: row.exitReason,
    net: toNumber(row.net),
    result: row.result,
    feeRate: toNumber(row.feeRate),
    holdMinutes: toNumber(row.holdMinutes),
    reasons: Array.isArray(row.reasons) ? row.reasons : null,
  };
}

function attributedTradeFilter(strategyId: string) {
  return and(
    eq(strategies.id, strategyId),
    eq(trades.methodId, strategies.methodId),
    eq(strategyCoins.strategyId, strategies.id),
    eq(strategyCoins.slug, trades.slug),
    ne(trades.status, "voided"),
    sql`${trades.entryTime} >= ${strategyCoins.addedAt}`,
    or(isNull(strategyCoins.removedAt), sql`${trades.entryTime} < ${strategyCoins.removedAt}`),
    or(isNull(strategies.stoppedAt), sql`${trades.entryTime} < ${strategies.stoppedAt}`),
  );
}

async function attributedTrades(
  db: TradingDatabase,
  strategyId: string,
  status?: "open" | "closed",
): Promise<Trade[]> {
  const rows = await db
    .select({ trade: trades })
    .from(trades)
    .innerJoin(strategies, eq(strategies.id, strategyId))
    .innerJoin(
      strategyCoins,
      and(eq(strategyCoins.strategyId, strategies.id), eq(strategyCoins.slug, trades.slug)),
    )
    .where(
      and(
        attributedTradeFilter(strategyId),
        status ? eq(trades.status, status) : undefined,
      ),
    );

  const unique = new Map<string, Trade>();
  for (const row of rows) {
    unique.set(`${row.trade.machSubscriptionId}:${row.trade.tradeId}`, row.trade);
  }
  return [...unique.values()];
}

export function totalsFromTrades(rows: Trade[]): StrategyTotals {
  const closed = rows.filter((row) => row.status === "closed");
  const open = rows.filter((row) => row.status === "open");
  let wins = 0;
  let losses = 0;
  let flat = 0;
  let totalNet = 0;
  let holdSum = 0;
  let holdCount = 0;
  let lastTradeAt: Date | null = null;

  for (const row of closed) {
    const net = toNumber(row.net) ?? 0;
    totalNet += net;
    if (row.result === "win" || net > 0) wins += 1;
    else if (row.result === "loss" || net < 0) losses += 1;
    else flat += 1;
    const hold = toNumber(row.holdMinutes);
    if (hold !== null) {
      holdSum += hold;
      holdCount += 1;
    }
    const stamp = row.exitTime ?? row.entryTime;
    if (!lastTradeAt || stamp > lastTradeAt) lastTradeAt = stamp;
  }
  for (const row of open) {
    if (!lastTradeAt || row.entryTime > lastTradeAt) lastTradeAt = row.entryTime;
  }

  return {
    trades: closed.length,
    wins,
    losses,
    flat,
    winRate: closed.length === 0 ? null : wins / closed.length,
    totalNet,
    openTrades: open.length,
    avgHoldMinutes: holdCount === 0 ? null : holdSum / holdCount,
    lastTradeAt: lastTradeAt ? lastTradeAt.toISOString() : null,
  };
}

export async function listVisibleMethods(db: TradingDatabase): Promise<MethodView[]> {
  const methodRows = await db
    .select()
    .from(methods)
    .where(eq(methods.visible, true));

  methodRows.sort((a, b) => catalogueSortIndex(a.id) - catalogueSortIndex(b.id));

  if (methodRows.length === 0) return [];

  const coinRows = await db
    .select({
      methodId: methodCoins.methodId,
      slug: methodCoins.slug,
      symbol: methodCoins.symbol,
      status: methodCoins.status,
      liquidity: methodCoins.liquidity,
      name: coins.name,
      ticker: coins.ticker,
    })
    .from(methodCoins)
    .leftJoin(coins, eq(coins.slug, methodCoins.slug))
    .where(
      and(
        eq(methodCoins.visible, true),
        inArray(
          methodCoins.methodId,
          methodRows.map((method) => method.id),
        ),
      ),
    )
    .orderBy(asc(methodCoins.slug));

  return methodRows.map((method) => ({
    id: method.id,
    name: method.name,
    description: method.description,
    coins: coinRows
      .filter((coin) => coin.methodId === method.id)
      .map((coin) => ({
        slug: coin.slug,
        symbol: coin.symbol,
        name: coin.name,
        ticker: coin.ticker,
        status: coin.status,
        liquidity: coin.liquidity,
      })),
  }));
}

export async function coinMethodResults(db: TradingDatabase, slug: string) {
  const mappings = await db
    .select({
      methodId: methods.id,
      methodName: methods.name,
      description: methods.description,
      status: methodCoins.status,
      liquidity: methodCoins.liquidity,
      visibleMethod: methods.visible,
      visibleCoin: methodCoins.visible,
    })
    .from(methodCoins)
    .innerJoin(methods, eq(methods.id, methodCoins.methodId))
    .where(and(eq(methodCoins.slug, slug), eq(methods.visible, true), eq(methodCoins.visible, true)));

  mappings.sort((a, b) => catalogueSortIndex(a.methodId) - catalogueSortIndex(b.methodId));

  const results = [];
  for (const mapping of mappings) {
    const closed = await db
      .select()
      .from(trades)
      .where(
        and(
          eq(trades.methodId, mapping.methodId),
          eq(trades.slug, slug),
          eq(trades.status, "closed"),
        ),
      )
      .orderBy(desc(trades.exitTime), desc(trades.entryTime));

    const recent = closed.slice(0, 8).map(serializeTrade);
    const totals = totalsFromTrades(closed);
    results.push({
      id: mapping.methodId,
      name: mapping.methodName,
      description: mapping.description,
      status: mapping.status,
      liquidity: mapping.liquidity,
      winRate: totals.winRate,
      totalNet: totals.totalNet,
      tradeCount: totals.trades,
      recentTrades: recent,
    });
  }
  return results;
}

async function currentStrategyCoins(
  db: TradingDatabase,
  strategyId: string,
  methodId: string,
): Promise<StrategyCoinView[]> {
  const rows = await db
    .select({
      slug: strategyCoins.slug,
      status: methodCoins.status,
      liquidity: methodCoins.liquidity,
    })
    .from(strategyCoins)
    .leftJoin(
      methodCoins,
      and(eq(methodCoins.methodId, methodId), eq(methodCoins.slug, strategyCoins.slug)),
    )
    .where(and(eq(strategyCoins.strategyId, strategyId), isNull(strategyCoins.removedAt)))
    .orderBy(asc(strategyCoins.slug));
  return rows;
}

export async function getOwnedStrategy(db: TradingDatabase, userId: string, strategyId: string) {
  const rows = await db
    .select()
    .from(strategies)
    .where(and(eq(strategies.id, strategyId), eq(strategies.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function serializeStrategy(
  db: TradingDatabase,
  strategy: typeof strategies.$inferSelect,
): Promise<StrategyView> {
  const method = await db
    .select({ name: methods.name })
    .from(methods)
    .where(eq(methods.id, strategy.methodId))
    .limit(1);
  const attributed = await attributedTrades(db, strategy.id);
  return {
    id: strategy.id,
    name: strategy.name,
    methodId: strategy.methodId,
    methodName: method[0]?.name ?? strategy.methodId,
    status: strategy.status,
    createdAt: strategy.createdAt.toISOString(),
    stoppedAt: iso(strategy.stoppedAt),
    coins: await currentStrategyCoins(db, strategy.id, strategy.methodId),
    totals: totalsFromTrades(attributed),
  };
}

export async function listUserStrategies(db: TradingDatabase, userId: string): Promise<StrategyView[]> {
  const rows = await db
    .select()
    .from(strategies)
    .where(eq(strategies.userId, userId))
    .orderBy(desc(strategies.createdAt));

  const views = [];
  for (const row of rows) {
    views.push(await serializeStrategy(db, row));
  }
  views.sort((a, b) => {
    if (a.status === b.status) return 0;
    return a.status === "active" ? -1 : 1;
  });
  return views;
}

export async function visibleCoinSlugs(db: TradingDatabase, methodId: string): Promise<string[]> {
  const rows = await db
    .select({ slug: methodCoins.slug })
    .from(methodCoins)
    .innerJoin(methods, eq(methods.id, methodCoins.methodId))
    .where(
      and(eq(methodCoins.methodId, methodId), eq(methodCoins.visible, true), eq(methods.visible, true)),
    );
  return rows.map((row) => row.slug);
}

export async function countActiveStrategies(db: TradingDatabase, userId: string): Promise<number> {
  const rows = await db
    .select({ id: strategies.id })
    .from(strategies)
    .where(and(eq(strategies.userId, userId), eq(strategies.status, "active")));
  return rows.length;
}

export async function upsertGoogleUser(db: TradingDatabase, profile: GoogleProfile) {
  const now = new Date();
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.googleSub, profile.sub))
    .limit(1);

  if (existing[0]) {
    const updated = await db
      .update(users)
      .set({
        email: profile.email,
        name: profile.name,
        avatarUrl: profile.picture,
        lastLoginAt: now,
      })
      .where(eq(users.id, existing[0].id))
      .returning();
    return updated[0] ?? existing[0];
  }

  const inserted = await db
    .insert(users)
    .values({
      googleSub: profile.sub,
      email: profile.email,
      name: profile.name,
      avatarUrl: profile.picture,
      lastLoginAt: now,
    })
    .returning();
  return inserted[0];
}

type TradeCursor = { exitTime: string; tradeId: string };

export function encodeTradeCursor(cursor: TradeCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeTradeCursor(value: string | null): TradeCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<TradeCursor>;
    if (typeof parsed.exitTime !== "string" || typeof parsed.tradeId !== "string") return null;
    return { exitTime: parsed.exitTime, tradeId: parsed.tradeId };
  } catch {
    return null;
  }
}

export async function listClosedStrategyTrades(
  db: TradingDatabase,
  strategyId: string,
  cursor: TradeCursor | null,
): Promise<{ trades: TradeView[]; nextCursor: string | null }> {
  const rows = await attributedTrades(db, strategyId, "closed");
  rows.sort((a, b) => {
    const aTime = (a.exitTime ?? a.entryTime).getTime();
    const bTime = (b.exitTime ?? b.entryTime).getTime();
    if (aTime !== bTime) return bTime - aTime;
    return b.tradeId.localeCompare(a.tradeId);
  });

  const filtered = cursor
    ? rows.filter((row) => {
        const time = (row.exitTime ?? row.entryTime).toISOString();
        if (time < cursor.exitTime) return true;
        if (time > cursor.exitTime) return false;
        return row.tradeId < cursor.tradeId;
      })
    : rows;

  const page = filtered.slice(0, TRADE_PAGE_SIZE);
  const last = page[page.length - 1];
  const nextCursor =
    filtered.length > TRADE_PAGE_SIZE && last
      ? encodeTradeCursor({
          exitTime: (last.exitTime ?? last.entryTime).toISOString(),
          tradeId: last.tradeId,
        })
      : null;

  return { trades: page.map(serializeTrade), nextCursor };
}

export async function listMethodPickerStats(
  db: TradingDatabase,
  now = new Date(),
): Promise<Record<string, MethodPickerStats>> {
  const since = new Date(now.getTime() - METHOD_RESULTS_WINDOW_MS);
  const [followerRows, resultRows] = await Promise.all([
    db
      .select({
        methodId: strategies.methodId,
        followers: sql<number>`count(*)::int`,
      })
      .from(strategies)
      .where(eq(strategies.status, "active"))
      .groupBy(strategies.methodId),
    db
      .select({
        methodId: trades.methodId,
        totalNet: sql<string>`coalesce(sum(${trades.net}), 0)`,
        tradeCount: sql<number>`count(*)::int`,
      })
      .from(trades)
      .where(and(eq(trades.status, "closed"), gte(trades.exitTime, since)))
      .groupBy(trades.methodId),
  ]);

  const stats: Record<string, MethodPickerStats> = {};
  for (const row of followerRows) {
    stats[row.methodId] = {
      followerCount: Number(row.followers) || 0,
      return30d: null,
    };
  }
  for (const row of resultRows) {
    const current = stats[row.methodId] ?? { followerCount: 0, return30d: null };
    const tradeCount = Number(row.tradeCount) || 0;
    current.return30d = tradeCount > 0 ? (toNumber(row.totalNet) ?? 0) : null;
    stats[row.methodId] = current;
  }
  return stats;
}

export async function listOpenStrategyTrades(
  db: TradingDatabase,
  strategyId: string,
): Promise<TradeView[]> {
  const rows = await attributedTrades(db, strategyId, "open");
  rows.sort((a, b) => b.entryTime.getTime() - a.entryTime.getTime());
  return rows.map(serializeTrade);
}
