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
  DEFAULT_RECORD_COLLECTIONS,
  RECONCILE_OVERLAP_MS,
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

export type ReconcileResult = {
  subscriptions: number;
  recordsApplied: number;
  webhookEventsPurged: number;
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
  let recordsApplied = 0;

  for (const subscription of subscriptions) {
    let collections = collectionsByFlow.get(subscription.machFlowId);
    if (!collections) {
      collections = await loadCollections(client, subscription.machFlowId);
      collectionsByFlow.set(subscription.machFlowId, collections);
    }

    for (const collection of collections) {
      const updatedSince = await lastSeenSince(
        options.db,
        subscription,
        collection,
      );
      const records = await fetchRecords(client, subscription.machSubscriptionId, collection, updatedSince);
      for (const record of records) {
        const applied = await applyRecord(options.db, subscription, collection, record);
        if (applied) recordsApplied += 1;
      }
    }
  }

  const webhookEventsPurged = await purgeWebhookEvents(options.db, now);

  return {
    subscriptions: subscriptions.length,
    recordsApplied,
    webhookEventsPurged,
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
  try {
    const payload = await client.getJson(`/v1/flows/${flowId}`);
    const collections = collectionsFromFlow(payload);
    if (collections.length > 0) return collections;
  } catch (error) {
    const message = error instanceof Error ? error.message : "flow lookup failed";
    console.warn(`[mach-reconcile] ${message}; using default record collections`);
  }
  return [...DEFAULT_RECORD_COLLECTIONS];
}

function collectionsFromFlow(payload: unknown): string[] {
  const record = asRecord(payload);
  const events = Array.isArray(record?.events) ? record.events : [];
  const collections = new Set<string>();
  for (const event of events) {
    const row = asRecord(event);
    if (typeof row?.collection === "string" && row.collection.length > 0) {
      collections.add(normalizeCollection(row.collection));
    }
  }
  return [...collections];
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
): Promise<string> {
  const fallback = subscription.createdAt;
  let lastSeen = fallback;

  if (collection === "trades") {
    const [row] = await db
      .select({ lastSeen: max(trades.updatedAt) })
      .from(trades)
      .where(eq(trades.machSubscriptionId, subscription.machSubscriptionId));
    if (row?.lastSeen) lastSeen = row.lastSeen;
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
