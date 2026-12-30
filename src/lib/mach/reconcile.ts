import { and, eq, lt, max } from "drizzle-orm";
import {
  methodCoins,
  methodSignals,
  methodSubscriptions,
  methods,
  trades,
  webhookEvents,
} from "@/db/schema";
import { applyMachRecord, type SubscriptionRef } from "./apply";
import { MachClient, type MachFetch } from "./client";
import {
  LOCKSTEP_FLOW_ID,
  LOCKSTEP_RECORD_COLLECTIONS,
  RECONCILE_OVERLAP_MS,
  TA_RECORD_COLLECTIONS,
  TRADE_CATCHUP_LOOKBACK_MS,
  WEBHOOK_EVENT_RETENTION_DAYS,
} from "./constants";
import type { MachDatabase } from "./db";

const RECORD_PAGE_SIZE = 100;

export type ReconcileOptions = {
  db: MachDatabase;
  apiKey: string;
  fetchImpl?: MachFetch;
  now?: () => Date;
};

export type ReconcileSubscriptionStatus = "ok" | "skipped" | "error";

export type ReconcileSubscriptionResult = {
  subscriptionId: number;
  methodId: string;
  status: ReconcileSubscriptionStatus;
  collections: string[];
  recordsApplied: number;
  skippedCollections: string[];
  error?: string;
};

export type ReconcileSummary = {
  ok: number;
  skipped: number;
  error: number;
};

export type ReconcileResult = {
  subscriptions: number;
  recordsApplied: number;
  webhookEventsPurged: number;
  summary: ReconcileSummary;
  results: ReconcileSubscriptionResult[];
};

type ActiveSubscription = SubscriptionRef & {
  machFlowId: string;
  externalRef: string;
  createdAt: Date;
};

/**
 * Catch up missed Mach records for every active subscription, then drop
 * webhook_events older than 45 days. Record applies use the same upsert
 * rules as the webhook receiver.
 */
export async function reconcileMach(options: ReconcileOptions): Promise<ReconcileResult> {
  const now = options.now?.() ?? new Date();
  const client = new MachClient({
    apiKey: options.apiKey,
    fetchImpl: options.fetchImpl,
    now: () => now.getTime(),
  });

  const subscriptions = await loadActiveSubscriptions(options.db);
  const collectionsByFlow = new Map<string, string[]>();
  const results: ReconcileSubscriptionResult[] = [];
  let recordsApplied = 0;

  for (const subscription of subscriptions) {
    const result = await reconcileSubscription(
      options.db,
      client,
      subscription,
      collectionsByFlow,
      now,
    );
    results.push(result);
    recordsApplied += result.recordsApplied;
  }

  const webhookEventsPurged = await purgeWebhookEvents(options.db, now);

  return {
    subscriptions: subscriptions.length,
    recordsApplied,
    webhookEventsPurged,
    summary: {
      ok: results.filter((row) => row.status === "ok").length,
      skipped: results.filter((row) => row.status === "skipped").length,
      error: results.filter((row) => row.status === "error").length,
    },
    results,
  };
}

async function reconcileSubscription(
  db: MachDatabase,
  client: MachClient,
  subscription: ActiveSubscription,
  collectionsByFlow: Map<string, string[]>,
  now: Date,
): Promise<ReconcileSubscriptionResult> {
  const skippedCollections: string[] = [];
  let recordsApplied = 0;
  let collections: string[] = [];

  try {
    collections = collectionsByFlow.get(subscription.machFlowId) ?? [];
    if (collections.length === 0) {
      collections = await loadCollections(client, subscription.machFlowId);
      collectionsByFlow.set(subscription.machFlowId, collections);
    }

    for (const collection of collections) {
      try {
        const updatedSince = await lastSeenSince(db, subscription, collection, now);
        const records = await fetchRecords(
          client,
          subscription.machSubscriptionId,
          collection,
          updatedSince,
        );
        for (const record of records) {
          const applied = await applyRecord(db, subscription, collection, record);
          if (applied) recordsApplied += 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "collection fetch failed";
        console.warn(
          `[mach-reconcile] subscription ${subscription.machSubscriptionId} ${collection}: ${message}; continuing`,
        );
        skippedCollections.push(collection);
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "subscription reconcile failed";
    console.warn(
      `[mach-reconcile] subscription ${subscription.machSubscriptionId} failed: ${message}; continuing`,
    );
    return {
      subscriptionId: subscription.machSubscriptionId,
      methodId: subscription.methodId,
      status: "error",
      collections,
      recordsApplied,
      skippedCollections,
      error: message,
    };
  }

  return {
    subscriptionId: subscription.machSubscriptionId,
    methodId: subscription.methodId,
    status: skippedCollections.length > 0 ? "skipped" : "ok",
    collections,
    recordsApplied,
    skippedCollections,
  };
}

async function loadActiveSubscriptions(db: MachDatabase): Promise<ActiveSubscription[]> {
  return db
    .select({
      machSubscriptionId: methodSubscriptions.machSubscriptionId,
      methodId: methodSubscriptions.methodId,
      machFlowId: methods.machFlowId,
      externalRef: methodSubscriptions.externalRef,
      createdAt: methodSubscriptions.createdAt,
    })
    .from(methodSubscriptions)
    .innerJoin(methods, eq(methods.id, methodSubscriptions.methodId))
    .where(eq(methodSubscriptions.status, "active"));
}

async function loadCollections(client: MachClient, flowId: string): Promise<string[]> {
  const allowed = defaultCollectionsForFlow(flowId);
  const fromFlow = allowedCollections(
    await collectionsFromEndpoint(client, `/v1/flows/${flowId}`),
    allowed,
  );
  if (fromFlow.length > 0) return fromFlow;

  const fromAsyncApi = allowedCollections(
    await collectionsFromEndpoint(client, `/v1/flows/${flowId}/asyncapi`),
    allowed,
  );
  if (fromAsyncApi.length > 0) return fromAsyncApi;

  const fromCatalogue = allowedCollections(await collectionsFromCatalogue(client, flowId), allowed);
  if (fromCatalogue.length > 0) return fromCatalogue;

  console.warn(
    `[mach-reconcile] no collections discovered for ${flowId}; using ${allowed.join(", ")}`,
  );
  return allowed;
}

function allowedCollections(discovered: string[], allowed: string[]): string[] {
  const allowedSet = new Set(allowed);
  return discovered.filter((collection) => allowedSet.has(collection));
}

async function collectionsFromCatalogue(client: MachClient, flowId: string): Promise<string[]> {
  try {
    const { status, body } = await client.getJsonAllowingErrors("/v1/flows");
    if (status < 200 || status >= 300) {
      console.warn(`[mach-reconcile] Mach GET /v1/flows failed with ${status}`);
      return [];
    }
    const flow = findFlow(body, flowId);
    return flow ? collectionsFromPayload(flow) : [];
  } catch (error) {
    const message = error instanceof Error ? error.message : "collection lookup failed";
    console.warn(`[mach-reconcile] ${message}`);
    return [];
  }
}

function findFlow(payload: unknown, flowId: string): unknown {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const found = findFlow(item, flowId);
      if (found) return found;
    }
    return null;
  }
  const record = asRecord(payload);
  if (!record) return null;
  if (record.id === flowId || record.flowId === flowId || record.flow_id === flowId) {
    return record;
  }
  for (const nested of Object.values(record)) {
    if (nested && typeof nested === "object") {
      const found = findFlow(nested, flowId);
      if (found) return found;
    }
  }
  return null;
}

async function collectionsFromEndpoint(client: MachClient, path: string): Promise<string[]> {
  try {
    const { status, body } = await client.getJsonAllowingErrors(path);
    if (status < 200 || status >= 300) {
      console.warn(`[mach-reconcile] Mach GET ${path} failed with ${status}`);
      return [];
    }
    return collectionsFromPayload(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "collection lookup failed";
    console.warn(`[mach-reconcile] ${message}`);
    return [];
  }
}

function defaultCollectionsForFlow(flowId: string): string[] {
  if (flowId === LOCKSTEP_FLOW_ID) return [...LOCKSTEP_RECORD_COLLECTIONS];
  return [...TA_RECORD_COLLECTIONS];
}

function collectionsFromPayload(payload: unknown): string[] {
  const collections = new Set<string>();
  collectCollections(payload, collections);
  return [...collections];
}

function collectCollections(value: unknown, collections: Set<string>) {
  if (Array.isArray(value)) {
    for (const item of value) collectCollections(item, collections);
    return;
  }
  const record = asRecord(value);
  if (!record) return;

  if (typeof record.collection === "string" && record.collection.length > 0) {
    collections.add(normalizeCollection(record.collection));
  }
  if (typeof record.type === "string") {
    const fromType = collectionFromEventType(record.type);
    if (fromType) collections.add(fromType);
  }

  for (const nested of Object.values(record)) {
    if (nested && typeof nested === "object") collectCollections(nested, collections);
  }
}

function collectionFromEventType(type: string): string | null {
  if (type.startsWith("trade.")) return "trades";
  if (type === "market.status_changed") return "coin_status";
  if (type === "signal.changed" || type.startsWith("signal.")) return "views";
  return null;
}

function normalizeCollection(collection: string): string {
  const compact = collection.replace(/[-_\s]/g, "").toLowerCase();
  if (compact === "coinstatus" || compact === "status") return "coin_status";
  return collection;
}

async function lastSeenSince(
  db: MachDatabase,
  subscription: ActiveSubscription,
  collection: string,
  now: Date,
): Promise<string> {
  const fallback = subscription.createdAt;
  let lastSeen = fallback;

  if (collection === "trades") {
    const [row] = await db
      .select({ lastSeen: max(trades.updatedAt) })
      .from(trades)
      .where(eq(trades.machSubscriptionId, subscription.machSubscriptionId));
    if (row?.lastSeen) lastSeen = row.lastSeen;
    const lookback = new Date(now.getTime() - TRADE_CATCHUP_LOOKBACK_MS);
    if (lastSeen.getTime() > lookback.getTime() && fallback.getTime() < lastSeen.getTime()) {
      lastSeen = lookback.getTime() > fallback.getTime() ? lookback : fallback;
    }
  } else if (collection === "views") {
    const [row] = await db
      .select({ lastSeen: max(methodSignals.at) })
      .from(methodSignals)
      .where(eq(methodSignals.methodId, subscription.methodId));
    if (row?.lastSeen) lastSeen = row.lastSeen;
  } else if (collection === "coin_status") {
    const groupNo = groupNoFromRef(subscription.externalRef);
    const filters = [eq(methodCoins.methodId, subscription.methodId)];
    if (groupNo !== null) filters.push(eq(methodCoins.groupNo, groupNo));
    const [row] = await db
      .select({ lastSeen: max(methodCoins.statusCheckedAt) })
      .from(methodCoins)
      .where(and(...filters));
    if (row?.lastSeen) lastSeen = row.lastSeen;
  }

  return new Date(lastSeen.getTime() - RECONCILE_OVERLAP_MS).toISOString();
}

async function fetchRecords(
  client: MachClient,
  subscriptionId: number,
  collection: string,
  updatedSince: string,
): Promise<Record<string, unknown>[]> {
  const records: Record<string, unknown>[] = [];
  let offset = 0;

  for (;;) {
    const payload = await client.getJson(
      `/v1/subscriptions/${subscriptionId}/records/${collection}`,
      {
        updatedSince,
        sort: "_updatedAt",
        limit: String(RECORD_PAGE_SIZE),
        offset: String(offset),
      },
    );
    const page = recordsFrom(payload);
    records.push(...page);
    if (page.length < RECORD_PAGE_SIZE) break;
    offset += RECORD_PAGE_SIZE;
  }

  return records;
}

async function applyRecord(
  db: MachDatabase,
  subscription: SubscriptionRef,
  collection: string,
  record: Record<string, unknown>,
): Promise<boolean> {
  const data = recordData(record);
  const type = recordType(collection, data);
  if (!type) {
    console.warn(`[mach-reconcile] ignored ${collection} record with no matching event type`);
    return false;
  }

  const logId = `reconcile:${subscription.machSubscriptionId}:${collection}:${String(data.tradeId ?? data.symbol ?? "record")}`;
  await applyMachRecord(db, subscription, type, data, "reconcile", logId);
  return true;
}

function recordType(collection: string, data: Record<string, unknown>): string | null {
  if (collection === "coin_status") return "market.status_changed";
  if (collection === "views") return "signal.changed";
  if (collection !== "trades") return null;

  const status = typeof data.status === "string" ? data.status : null;
  if (status === "voided" || data.voidedAt || (data.reason && !data.exitTime && status !== "closed")) {
    return "trade.voided";
  }
  if (status === "closed" || data.exitTime) return "trade.closed";
  return "trade.opened";
}

function recordData(record: Record<string, unknown>): Record<string, unknown> {
  const nested = asRecord(record.data);
  if (nested && (nested.tradeId || nested.symbol || nested.direction || nested.subject || nested.at)) {
    return nested;
  }
  return record;
}

function recordsFrom(payload: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(payload)
    ? payload
    : (() => {
        const record = asRecord(payload);
        if (!record) return [];
        for (const key of ["records", "items", "data", "results"]) {
          if (Array.isArray(record[key])) return record[key] as unknown[];
        }
        return [];
      })();

  return rows
    .map((row) => asRecord(row))
    .filter((row): row is Record<string, unknown> => row !== null);
}

async function purgeWebhookEvents(db: MachDatabase, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - WEBHOOK_EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const deleted = await db
    .delete(webhookEvents)
    .where(lt(webhookEvents.receivedAt, cutoff))
    .returning({ id: webhookEvents.id });
  return deleted.length;
}

function groupNoFromRef(externalRef: string): number | null {
  const match = /group-(\d+)$/.exec(externalRef);
  if (!match) return null;
  return Number(match[1]);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
