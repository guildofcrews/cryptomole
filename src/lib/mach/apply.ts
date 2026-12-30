import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import {
  methodCoins,
  methodSignals,
  methodSubscriptions,
  methods,
  trades,
  webhookEvents,
} from "@/db/schema";
import type { TradeSource } from "./constants";
import type { MachDatabase } from "./db";

type Tx = Parameters<Parameters<MachDatabase["transaction"]>[0]>[0];

export type SubscriptionRef = {
  machSubscriptionId: number;
  methodId: string;
};

const TRADE_VERSIONS = new Set([1, 2]);
const SIGNAL_VERSION = 1;
const SUPPORTED_TYPES = new Set([
  "trade.opened",
  "trade.closed",
  "trade.voided",
  "market.status_changed",
  "signal.changed",
]);

const V2_OPEN_FIELDS = [
  "model",
  "reasons",
  "signalPrice",
  "stopPrice",
  "targetPrice",
  "stake",
  "filled",
] as const;

const V2_CLOSE_FIELDS = [...V2_OPEN_FIELDS, "gross", "bestPrice", "worstPrice"] as const;

const OPENED_FIELDS = [
  "tradeId",
  "symbol",
  "venue",
  "baseAsset",
  "quoteAsset",
  "side",
  "entryTime",
  "entryPrice",
  "fillQuality",
  ...V2_OPEN_FIELDS,
] as const;

const CLOSED_FIELDS = [
  ...OPENED_FIELDS,
  "exitTime",
  "exitPrice",
  "exitReason",
  "net",
  "result",
  "feeRate",
  "holdMinutes",
  "revision",
  ...V2_CLOSE_FIELDS,
] as const;

const VOIDED_FIELDS = [
  "tradeId",
  "symbol",
  "venue",
  "baseAsset",
  "quoteAsset",
  "side",
  "entryTime",
  "reason",
  "voidedAt",
] as const;

type TradeIdentity = {
  tradeId: string;
  symbol: string;
  venue: string;
  baseAsset: string;
  quoteAsset: string;
  side: string;
  entryTime: Date;
};

type V2TradeFields = {
  model: string | null;
  reasons: string[] | null;
  signalPrice: string | null;
  stopPrice: string | null;
  targetPrice: string | null;
  stake: string | null;
  filled: string | null;
  gross: string | null;
  bestPrice: string | null;
  worstPrice: string | null;
};

/**
 * Claim the CloudEvent id and apply it in one transaction.
 * `ping` never touches the database. `test: true` maps through the same
 * functions as a live event and logs the row that would be written, then
 * stops before any insert or update.
 * A valid event whose subscription or payload cannot be applied is still
 * claimed, so Mach does not retry it, and the handler returns 200.
 */
export async function receiveMachEvent(
  getDb: () => MachDatabase,
  body: unknown,
): Promise<void> {
  const event = asRecord(body);
  if (!event) {
    console.warn("[mach-webhook] ignored non-object body");
    return;
  }
  if (event.type === "ping") return;
  if (event.test === true) {
    await dryRunMachEvent(getDb, event);
    return;
  }

  const id = asString(event.id);
  const type = asString(event.type);
  if (!id || !type) {
    console.warn("[mach-webhook] ignored event without an id and type");
    return;
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    const claimed = await tx
      .insert(webhookEvents)
      .values({ id, type })
      .onConflictDoNothing({ target: webhookEvents.id })
      .returning({ id: webhookEvents.id });
    if (claimed.length === 0) return;

    if (!isSupportedEvent(type, event.standardversion)) {
      console.warn(
        `[mach-webhook] ignored ${type} standardversion ${String(event.standardversion)} (${id})`,
      );
      return;
    }

    const data = asRecord(event.data);
    if (!data) {
      console.warn(`[mach-webhook] event ${id} has no data object`);
      return;
    }

    if (type === "signal.changed") {
      const methodId = await resolveMethodId(tx, id, event);
      if (!methodId) return;
      const payload = { ...data };
      if (payload.subject === undefined && event.subject !== undefined) {
        payload.subject = event.subject;
      }
      await applySignal(tx, id, methodId, payload);
      return;
    }

    const subscription = await resolveSubscription(tx, id, event);
    if (!subscription) return;

    await applyMachPayload(tx, id, subscription, type, data, "webhook");
  });
}

/**
 * Apply one trade, status, or view payload with the same upsert rules as the
 * webhook receiver. Reconcile uses this with `source = 'reconcile'`.
 */
export async function applyMachRecord(
  db: MachDatabase,
  subscription: SubscriptionRef,
  type: string,
  data: Record<string, unknown>,
  source: TradeSource,
  logId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await applyMachPayload(tx, logId, subscription, type, data, source);
  });
}

async function applyMachPayload(
  tx: Tx,
  logId: string,
  subscription: SubscriptionRef,
  type: string,
  data: Record<string, unknown>,
  source: TradeSource,
): Promise<void> {
  if (type === "trade.opened") await applyOpened(tx, logId, subscription, data, source);
  else if (type === "trade.closed") await applyClosed(tx, logId, subscription, data, source);
  else if (type === "trade.voided") await applyVoided(tx, logId, subscription, data, source);
  else if (type === "market.status_changed") await applyStatus(tx, logId, subscription, data);
  else if (type === "signal.changed") await applySignal(tx, logId, subscription.methodId, data);
}

function isSupportedEvent(type: string, version: unknown): boolean {
  if (!SUPPORTED_TYPES.has(type)) return false;
  if (type === "trade.opened" || type === "trade.closed") {
    return typeof version === "number" && TRADE_VERSIONS.has(version);
  }
  if (type === "signal.changed") return version === SIGNAL_VERSION;
  return version === 1;
}

async function resolveMethodId(
  tx: Tx,
  eventId: string,
  event: Record<string, unknown>,
): Promise<string | null> {
  const flowId = flowIdFromSource(event.source);
  if (flowId) {
    const rows = await tx
      .select({ id: methods.id })
      .from(methods)
      .where(eq(methods.machFlowId, flowId))
      .limit(1);
    if (rows[0]) return rows[0].id;
  }

  const subscription = await resolveSubscription(tx, eventId, event);
  return subscription?.methodId ?? null;
}

async function resolveSubscription(
  tx: Tx,
  eventId: string,
  event: Record<string, unknown>,
): Promise<SubscriptionRef | null> {
  const externalRef = asString(event.externalref);
  if (!externalRef) {
    console.warn(`[mach-webhook] event ${eventId} has no externalref; not applied`);
    return null;
  }

  const rows = await tx
    .select({
      machSubscriptionId: methodSubscriptions.machSubscriptionId,
      methodId: methodSubscriptions.methodId,
      machFlowId: methods.machFlowId,
    })
    .from(methodSubscriptions)
    .innerJoin(methods, eq(methods.id, methodSubscriptions.methodId))
    .where(eq(methodSubscriptions.externalRef, externalRef))
    .limit(1);

  const row = rows[0];
  if (!row) {
    console.warn(
      `[mach-webhook] event ${eventId} externalref ${externalRef} matched no subscription; not applied`,
    );
    return null;
  }

  const flowId = flowIdFromSource(event.source);
  if (flowId) {
    const sourceMethods = await tx
      .select({ id: methods.id })
      .from(methods)
      .where(eq(methods.machFlowId, flowId))
      .limit(1);
    const sourceMethodId = sourceMethods[0]?.id;
    if (sourceMethodId && sourceMethodId !== row.methodId) {
      console.warn(
        `[mach-webhook] event ${eventId} source flow ${flowId} does not match externalref ${externalRef} (${row.methodId}); not applied`,
      );
      return null;
    }
    if (!sourceMethodId && flowId !== row.machFlowId) {
      console.warn(
        `[mach-webhook] event ${eventId} source flow ${flowId} does not match method ${row.methodId} (${row.machFlowId})`,
      );
    }
  }
  if (typeof event.subscriptionid === "number" && event.subscriptionid !== row.machSubscriptionId) {
    console.warn(
      `[mach-webhook] event ${eventId} subscriptionid ${event.subscriptionid} does not match externalref ${externalRef} (${row.machSubscriptionId}); using the subscription row`,
    );
  }

  const methodId = flowId
    ? (
        await tx
          .select({ id: methods.id })
          .from(methods)
          .where(eq(methods.machFlowId, flowId))
          .limit(1)
      )[0]?.id ?? row.methodId
    : row.methodId;

  return { machSubscriptionId: row.machSubscriptionId, methodId };
}

async function dryRunMachEvent(
  getDb: () => MachDatabase,
  event: Record<string, unknown>,
): Promise<void> {
  const type = asString(event.type) ?? "unknown";
  const standardversion =
    typeof event.standardversion === "number" ? event.standardversion : null;
  const id = asString(event.id) ?? "test";
  let method: string | null = null;
  let group: string | null = null;
  let record: Record<string, unknown> | null = null;

  try {
    const db = getDb();
    await db.transaction(async (tx) => {
      if (!isSupportedEvent(type, event.standardversion)) return;
      const data = asRecord(event.data);
      if (!data) return;

      if (type === "signal.changed") {
        const resolved = await resolveDryRunTarget(tx, id, event);
        method = resolved.subscription ? resolved.methodId : null;
        group = resolved.group;
        if (!resolved.methodId) {
          record = mapSignalRecord(null, null, signalPayload(event, data));
          return;
        }
        const payload = signalPayload(event, data);
        const symbol = symbolFromSignal(payload);
        const slug = symbol
          ? await slugForSymbol(tx, id, resolved.methodId, symbol)
          : null;
        record = mapSignalRecord(resolved.methodId, slug, payload);
        return;
      }

      const resolved = await resolveDryRunTarget(tx, id, event);
      method = resolved.subscription ? resolved.methodId : null;
      group = resolved.group;
      const subscription = resolved.subscription ?? {
        machSubscriptionId: 0,
        methodId: resolved.methodId ?? "",
      };
      const slug =
        resolved.methodId && asString(data.symbol)
          ? await slugForSymbol(tx, id, resolved.methodId, asString(data.symbol)!)
          : asString(data.symbol)
            ? unmappedSlug(asString(data.symbol)!)
            : null;
      record = mapTradeRecord(type, subscription, slug, data, "webhook");
      if (record && !resolved.subscription) {
        record.mach_subscription_id = null;
        record.method_id = resolved.methodId;
      }
    });
  } catch (error) {
    console.warn(
      `[mach-dry-run] mapping lookup failed for ${type}: ${error instanceof Error ? error.message : "error"}`,
    );
  }

  console.log(
    `[mach-dry-run] ${JSON.stringify({
      type,
      standardversion,
      method,
      group,
      record,
    })}`,
  );
}

async function resolveDryRunTarget(
  tx: Tx,
  eventId: string,
  event: Record<string, unknown>,
): Promise<{
  subscription: SubscriptionRef | null;
  methodId: string | null;
  group: string | null;
}> {
  const externalRef = asString(event.externalref);
  const subscription = externalRef ? await resolveSubscription(tx, eventId, event) : null;
  if (subscription) {
    return { subscription, methodId: subscription.methodId, group: externalRef };
  }

  const flowId = flowIdFromSource(event.source);
  if (!flowId) return { subscription: null, methodId: null, group: null };
  const rows = await tx
    .select({ id: methods.id })
    .from(methods)
    .where(eq(methods.machFlowId, flowId))
    .limit(1);
  return { subscription: null, methodId: rows[0]?.id ?? null, group: null };
}

function signalPayload(
  event: Record<string, unknown>,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const payload = { ...data };
  if (payload.subject === undefined && event.subject !== undefined) {
    payload.subject = event.subject;
  }
  return payload;
}

async function applyOpened(
  tx: Tx,
  eventId: string,
  subscription: SubscriptionRef,
  data: Record<string, unknown>,
  source: TradeSource,
): Promise<void> {
  const identity = readIdentity(data);
  const entryPrice = asDecimal(data.entryPrice);
  if (!identity || !entryPrice) {
    console.warn(`[mach-webhook] event ${eventId} trade.opened is missing required fields`);
    return;
  }

  const slug = await slugForSymbol(tx, eventId, subscription.methodId, identity.symbol);
  const mapped = mapTradeRecord("trade.opened", subscription, slug, data, source);
  if (!mapped) return;
  await tx
    .insert(trades)
    .values(tradeValuesFromMapped(mapped))
    .onConflictDoNothing({
      target: [trades.machSubscriptionId, trades.tradeId],
    });
}

async function applyClosed(
  tx: Tx,
  eventId: string,
  subscription: SubscriptionRef,
  data: Record<string, unknown>,
  source: TradeSource,
): Promise<void> {
  const identity = readIdentity(data);
  const entryPrice = asDecimal(data.entryPrice);
  const exitTime = asTimestamp(data.exitTime);
  const exitPrice = asDecimal(data.exitPrice);
  const exitReason = asString(data.exitReason);
  const net = asDecimal(data.net);
  const result = asString(data.result);
  const feeRate = asDecimal(data.feeRate);
  const holdMinutes = asDecimal(data.holdMinutes);
  const revision = asInteger(data.revision);
  if (
    !identity ||
    !entryPrice ||
    !exitTime ||
    !exitPrice ||
    !exitReason ||
    !net ||
    !result ||
    !feeRate ||
    !holdMinutes ||
    revision === null
  ) {
    console.warn(`[mach-webhook] event ${eventId} trade.closed is missing required fields`);
    return;
  }

  const hasBookedNet = "bookedNet" in data;
  const bookedNet = hasBookedNet ? asDecimal(data.bookedNet) : null;
  const slug = await slugForSymbol(tx, eventId, subscription.methodId, identity.symbol);
  const mapped = mapTradeRecord("trade.closed", subscription, slug, data, source);
  if (!mapped) return;
  const values = tradeValuesFromMapped(mapped);
  const extra = values.extra ?? {};
  const v2 = {
    model: values.model ?? null,
    reasons: values.reasons ?? null,
    signalPrice: values.signalPrice ?? null,
    stopPrice: values.stopPrice ?? null,
    targetPrice: values.targetPrice ?? null,
    stake: values.stake ?? null,
    filled: values.filled ?? null,
    gross: values.gross ?? null,
    bestPrice: values.bestPrice ?? null,
    worstPrice: values.worstPrice ?? null,
  };

  await tx
    .insert(trades)
    .values(values)
    .onConflictDoUpdate({
      target: [trades.machSubscriptionId, trades.tradeId],
      set: {
        methodId: subscription.methodId,
        slug,
        symbol: identity.symbol,
        venue: identity.venue,
        baseAsset: identity.baseAsset,
        quoteAsset: identity.quoteAsset,
        side: identity.side,
        status: "closed",
        entryTime: identity.entryTime,
        entryPrice,
        exitTime,
        exitPrice,
        exitReason,
        net,
        bookedNet: hasBookedNet ? bookedNet : sql`${trades.bookedNet}`,
        result,
        feeRate,
        holdMinutes,
        fillQuality: asNullableString(data.fillQuality),
        revision,
        voidReason: null,
        ...v2,
        extra,
        source,
        updatedAt: new Date(),
      },
      // A void is final. An open trade closes. A closed trade moves only forward in revision.
      setWhere: sql.raw(
        `"trades"."status" is distinct from 'voided' and ("trades"."status" = 'open' or excluded.revision > "trades"."revision")`,
      ),
    });
}

async function applyVoided(
  tx: Tx,
  eventId: string,
  subscription: SubscriptionRef,
  data: Record<string, unknown>,
  source: TradeSource,
): Promise<void> {
  const identity = readIdentity(data);
  if (!identity) {
    console.warn(`[mach-webhook] event ${eventId} trade.voided is missing required fields`);
    return;
  }

  const reason = asString(data.reason);
  if (!reason) {
    console.warn(`[mach-webhook] event ${eventId} trade.voided has no reason`);
  }

  // trade.voided does not carry entryPrice. The column is required, so a void
  // that arrives before the open is stored with 0 and excluded from results.
  let entryPrice = asDecimal(data.entryPrice);
  if (!entryPrice) {
    entryPrice = "0";
    console.warn(
      `[mach-webhook] event ${eventId} trade.voided has no entryPrice; stored 0`,
    );
  }

  const slug = await slugForSymbol(tx, eventId, subscription.methodId, identity.symbol);
  await tx
    .insert(trades)
    .values({
      machSubscriptionId: subscription.machSubscriptionId,
      tradeId: identity.tradeId,
      methodId: subscription.methodId,
      slug,
      symbol: identity.symbol,
      venue: identity.venue,
      baseAsset: identity.baseAsset,
      quoteAsset: identity.quoteAsset,
      side: identity.side,
      status: "voided",
      entryTime: identity.entryTime,
      entryPrice,
      voidReason: reason,
      revision: 0,
      extra: extraFields(data, VOIDED_FIELDS),
      source,
    })
    .onConflictDoUpdate({
      target: [trades.machSubscriptionId, trades.tradeId],
      set: {
        status: "voided",
        voidReason: reason,
        updatedAt: new Date(),
      },
      setWhere: sql.raw(`"trades"."status" is distinct from 'voided'`),
    });
}

async function applyStatus(
  tx: Tx,
  eventId: string,
  subscription: SubscriptionRef,
  data: Record<string, unknown>,
): Promise<void> {
  const symbol = asString(data.symbol);
  const venue = asString(data.venue);
  const status = asString(data.status);
  const checkedAt = asTimestamp(data.checkedAt);
  if (!symbol || !venue || !status || !checkedAt) {
    console.warn(`[mach-webhook] event ${eventId} market.status_changed is missing required fields`);
    return;
  }

  const liquidity =
    data.liquidity === null || data.liquidity === undefined ? null : asString(data.liquidity);
  const existing = await tx
    .select({ slug: methodCoins.slug })
    .from(methodCoins)
    .where(and(eq(methodCoins.methodId, subscription.methodId), eq(methodCoins.symbol, symbol)))
    .limit(1);

  let slug = existing[0]?.slug;
  if (!slug) {
    slug = unmappedSlug(symbol);
    console.warn(
      `[mach-webhook] event ${eventId} symbol ${symbol} is not in method_coins for method ${subscription.methodId}; storing status on slug ${slug}`,
    );
  }

  await tx
    .insert(methodCoins)
    .values({
      methodId: subscription.methodId,
      slug,
      symbol,
      venue,
      visible: false,
      status,
      liquidity,
      statusCheckedAt: checkedAt,
    })
    .onConflictDoUpdate({
      target: [methodCoins.methodId, methodCoins.symbol],
      set: {
        status,
        liquidity,
        statusCheckedAt: checkedAt,
      },
      setWhere: or(isNull(methodCoins.statusCheckedAt), lt(methodCoins.statusCheckedAt, checkedAt)),
    });
}

async function applySignal(
  tx: Tx,
  eventId: string,
  methodId: string,
  data: Record<string, unknown>,
): Promise<void> {
  const symbol = symbolFromSignal(data);
  const at = asTimestamp(data.at);
  if (!symbol || !at) {
    console.warn(`[mach-webhook] event ${eventId} signal.changed is missing symbol or at`);
    return;
  }

  const slug = await slugForSymbol(tx, eventId, methodId, symbol);
  const mapped = mapSignalRecord(methodId, slug, data);
  if (!mapped) return;
  await tx
    .insert(methodSignals)
    .values({
      methodId,
      slug,
      symbol,
      direction: asNullableString(mapped.direction),
      family: asNullableString(mapped.family),
      timeframe: asNullableString(mapped.timeframe),
      reasons: Array.isArray(mapped.reasons) ? (mapped.reasons as string[]) : null,
      price: typeof mapped.price === "string" ? mapped.price : null,
      at,
    })
    .onConflictDoUpdate({
      target: [methodSignals.methodId, methodSignals.slug],
      set: {
        symbol,
        direction: asNullableString(mapped.direction),
        family: asNullableString(mapped.family),
        timeframe: asNullableString(mapped.timeframe),
        reasons: Array.isArray(mapped.reasons) ? (mapped.reasons as string[]) : null,
        price: typeof mapped.price === "string" ? mapped.price : null,
        at,
      },
      setWhere: lt(methodSignals.at, at),
    });
}

function mapTradeRecord(
  type: string,
  subscription: SubscriptionRef,
  slug: string | null,
  data: Record<string, unknown>,
  source: TradeSource,
): Record<string, unknown> | null {
  if (type === "trade.opened") {
    const identity = readIdentity(data);
    const entryPrice = asDecimal(data.entryPrice);
    if (!identity || !entryPrice || !slug) return null;
    const v2 = readV2Fields(data, false);
    return {
      mach_subscription_id: subscription.machSubscriptionId,
      trade_id: identity.tradeId,
      method_id: subscription.methodId,
      slug,
      symbol: identity.symbol,
      venue: identity.venue,
      base_asset: identity.baseAsset,
      quote_asset: identity.quoteAsset,
      side: identity.side,
      status: "open",
      entry_time: identity.entryTime.toISOString(),
      entry_price: entryPrice,
      fill_quality: asNullableString(data.fillQuality),
      revision: 0,
      model: v2.model,
      reasons: v2.reasons,
      signal_price: v2.signalPrice,
      stop_price: v2.stopPrice,
      target_price: v2.targetPrice,
      stake: v2.stake,
      filled: v2.filled,
      gross: v2.gross,
      best_price: v2.bestPrice,
      worst_price: v2.worstPrice,
      extra: extraFields(data, OPENED_FIELDS),
      source,
    };
  }

  if (type !== "trade.closed") return null;

  const identity = readIdentity(data);
  const entryPrice = asDecimal(data.entryPrice);
  const exitTime = asTimestamp(data.exitTime);
  const exitPrice = asDecimal(data.exitPrice);
  const exitReason = asString(data.exitReason);
  const net = asDecimal(data.net);
  const result = asString(data.result);
  const feeRate = asDecimal(data.feeRate);
  const holdMinutes = asDecimal(data.holdMinutes);
  const revision = asInteger(data.revision);
  if (
    !identity ||
    !entryPrice ||
    !exitTime ||
    !exitPrice ||
    !exitReason ||
    !net ||
    !result ||
    !feeRate ||
    !holdMinutes ||
    revision === null ||
    !slug
  ) {
    return null;
  }

  const v2 = readV2Fields(data, true);
  return {
    mach_subscription_id: subscription.machSubscriptionId,
    trade_id: identity.tradeId,
    method_id: subscription.methodId,
    slug,
    symbol: identity.symbol,
    venue: identity.venue,
    base_asset: identity.baseAsset,
    quote_asset: identity.quoteAsset,
    side: identity.side,
    status: "closed",
    entry_time: identity.entryTime.toISOString(),
    entry_price: entryPrice,
    exit_time: exitTime.toISOString(),
    exit_price: exitPrice,
    exit_reason: exitReason,
    net,
    booked_net: "bookedNet" in data ? asDecimal(data.bookedNet) : null,
    result,
    fee_rate: feeRate,
    hold_minutes: holdMinutes,
    fill_quality: asNullableString(data.fillQuality),
    revision,
    void_reason: null,
    model: v2.model,
    reasons: v2.reasons,
    signal_price: v2.signalPrice,
    stop_price: v2.stopPrice,
    target_price: v2.targetPrice,
    stake: v2.stake,
    filled: v2.filled,
    gross: v2.gross,
    best_price: v2.bestPrice,
    worst_price: v2.worstPrice,
    extra: extraFields(data, CLOSED_FIELDS),
    source,
  };
}

function mapSignalRecord(
  methodId: string | null,
  slug: string | null,
  data: Record<string, unknown>,
): Record<string, unknown> | null {
  const symbol = symbolFromSignal(data);
  const at = asTimestamp(data.at);
  if (!symbol || !at) return null;
  return {
    method_id: methodId,
    slug,
    symbol,
    direction: asNullableString(data.direction),
    family: asNullableString(data.family),
    timeframe: asNullableString(data.timeframe),
    reasons: asReasons(data.reasons),
    price: asDecimal(data.price),
    at: at.toISOString(),
  };
}

function tradeValuesFromMapped(mapped: Record<string, unknown>) {
  return {
    machSubscriptionId: mapped.mach_subscription_id as number,
    tradeId: mapped.trade_id as string,
    methodId: mapped.method_id as string,
    slug: mapped.slug as string,
    symbol: mapped.symbol as string,
    venue: mapped.venue as string,
    baseAsset: mapped.base_asset as string,
    quoteAsset: mapped.quote_asset as string,
    side: mapped.side as string,
    status: mapped.status as string,
    entryTime: new Date(mapped.entry_time as string),
    entryPrice: mapped.entry_price as string,
    exitTime: mapped.exit_time ? new Date(mapped.exit_time as string) : null,
    exitPrice: (mapped.exit_price as string | null) ?? null,
    exitReason: (mapped.exit_reason as string | null) ?? null,
    net: (mapped.net as string | null) ?? null,
    bookedNet: (mapped.booked_net as string | null) ?? null,
    result: (mapped.result as string | null) ?? null,
    feeRate: (mapped.fee_rate as string | null) ?? null,
    holdMinutes: (mapped.hold_minutes as string | null) ?? null,
    fillQuality: (mapped.fill_quality as string | null) ?? null,
    revision: mapped.revision as number,
    voidReason: (mapped.void_reason as string | null) ?? null,
    model: (mapped.model as string | null) ?? null,
    reasons: (mapped.reasons as string[] | null) ?? null,
    signalPrice: (mapped.signal_price as string | null) ?? null,
    stopPrice: (mapped.stop_price as string | null) ?? null,
    targetPrice: (mapped.target_price as string | null) ?? null,
    stake: (mapped.stake as string | null) ?? null,
    filled: (mapped.filled as string | null) ?? null,
    gross: (mapped.gross as string | null) ?? null,
    bestPrice: (mapped.best_price as string | null) ?? null,
    worstPrice: (mapped.worst_price as string | null) ?? null,
    extra: (mapped.extra as Record<string, unknown>) ?? {},
    source: mapped.source as string,
  };
}

async function slugForSymbol(
  tx: Tx,
  eventId: string,
  methodId: string,
  symbol: string,
): Promise<string> {
  const rows = await tx
    .select({ slug: methodCoins.slug })
    .from(methodCoins)
    .where(and(eq(methodCoins.methodId, methodId), eq(methodCoins.symbol, symbol)))
    .limit(1);
  if (rows[0]) return rows[0].slug;

  const slug = unmappedSlug(symbol);
  console.warn(
    `[mach-webhook] event ${eventId} symbol ${symbol} is not in method_coins for method ${methodId}; storing it with slug ${slug}`,
  );
  return slug;
}

function unmappedSlug(symbol: string): string {
  return `unmapped:${symbol}`;
}

function flowIdFromSource(source: unknown): string | null {
  if (typeof source !== "string" || source.length === 0) return null;
  try {
    const url = new URL(source);
    const parts = url.pathname.split("/").filter(Boolean);
    const flowsAt = parts.lastIndexOf("flows");
    const id = flowsAt >= 0 ? parts[flowsAt + 1] : parts[parts.length - 1];
    return id || null;
  } catch {
    return source.startsWith("flow-") ? source : null;
  }
}

function readIdentity(data: Record<string, unknown>): TradeIdentity | null {
  const tradeId = asString(data.tradeId);
  const symbol = asString(data.symbol);
  const venue = asString(data.venue);
  const baseAsset = asString(data.baseAsset);
  const quoteAsset = asString(data.quoteAsset);
  const side = asString(data.side);
  const entryTime = asTimestamp(data.entryTime);
  if (!tradeId || !symbol || !venue || !baseAsset || !quoteAsset || !side || !entryTime) {
    return null;
  }
  return { tradeId, symbol, venue, baseAsset, quoteAsset, side, entryTime };
}

function readV2Fields(data: Record<string, unknown>, closed: boolean): V2TradeFields {
  return {
    model: asNullableString(data.model),
    reasons: asReasons(data.reasons),
    signalPrice: asDecimal(data.signalPrice),
    stopPrice: asDecimal(data.stopPrice),
    targetPrice: asDecimal(data.targetPrice),
    stake: asDecimal(data.stake),
    filled: asDecimal(data.filled),
    gross: closed ? asDecimal(data.gross) : null,
    bestPrice: closed ? asDecimal(data.bestPrice) : null,
    worstPrice: closed ? asDecimal(data.worstPrice) : null,
  };
}

function extraFields(
  data: Record<string, unknown>,
  standardFields: readonly string[],
): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!standardFields.includes(key)) extra[key] = value;
  }
  return extra;
}

function symbolFromSignal(data: Record<string, unknown>): string | null {
  const symbol = asString(data.symbol);
  if (symbol) return symbol;
  const subject = asString(data.subject);
  if (!subject) return null;
  const parts = subject.split(":");
  return parts[parts.length - 1] || null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNullableString(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return value;
}

function asReasons(value: unknown): string[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const reasons = value.filter((item): item is string => typeof item === "string" && item.length > 0);
  return reasons;
}

function asInteger(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value;
}

function asTimestamp(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function asDecimal(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return decimalString(value);
  if (typeof value === "string" && /^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) {
    return value.trim();
  }
  return null;
}

function decimalString(value: number): string {
  if (Object.is(value, -0)) return "0";
  const text = value.toString();
  if (!/[eE]/.test(text)) return text;
  return value.toFixed(20).replace(/\.?0+$/, "");
}
