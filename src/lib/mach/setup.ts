import { eq } from "drizzle-orm";
import { methodCoins, methodSubscriptions, methods } from "@/db/schema";
import { MachClient, type MachFetch } from "./client";
import { LOCKSTEP_COINS } from "./coins";
import { LOCKSTEP_FLOW_ID, LOCKSTEP_METHOD_ID } from "./constants";
import type { MachDatabase } from "./db";
import {
  METHOD_CATALOGUE,
  TA_METHODS,
  methodCoinRows,
  methodGroups,
  taSubscriptionSettings,
  type MethodCatalogueEntry,
} from "./methods";

export type SetupMachOptions = {
  db: MachDatabase;
  apiKey: string;
  fetchImpl?: MachFetch;
  log?: (line: string) => void;
};

export type SetupSubscriptionSummary = {
  subscriptionId: number;
  externalRef: string;
  created: boolean;
};

export type SetupMachResult = {
  coins: number;
  visibleCoins: number;
  subscriptions: SetupSubscriptionSummary[];
};

export type TestWebhookResult = {
  type: string;
  standardversion: number;
  status: number;
};

/**
 * Seed every catalogue method and coin mapping. Does not call Mach.
 */
export async function seedMethodCatalogue(db: MachDatabase): Promise<{
  methods: number;
  coins: number;
  visibleCoins: number;
}> {
  let coins = 0;
  let visibleCoins = 0;

  for (const method of METHOD_CATALOGUE) {
    await db
      .insert(methods)
      .values({
        id: method.id,
        machFlowId: method.flowId,
        name: method.name,
        description: method.description,
        subscriptionModel: method.subscriptionModel,
        visible: true,
      })
      .onConflictDoUpdate({
        target: methods.id,
        set: {
          machFlowId: method.flowId,
          name: method.name,
          description: method.description,
          subscriptionModel: method.subscriptionModel,
          visible: true,
        },
      });

    for (const coin of methodCoinRows(method.id)) {
      await db
        .insert(methodCoins)
        .values(coin)
        .onConflictDoUpdate({
          target: [methodCoins.methodId, methodCoins.slug],
          set: {
            symbol: coin.symbol,
            venue: coin.venue,
            groupNo: coin.groupNo,
            visible: coin.visible,
            liquidity: coin.liquidity,
          },
        });
      coins += 1;
      if (coin.visible) visibleCoins += 1;
    }
  }

  return { methods: METHOD_CATALOGUE.length, coins, visibleCoins };
}

/**
 * Seed Lockstep plus the ten TA methods and ensure subscriptions exist.
 * Lockstep keeps its five shared groups. The new methods get 50 per_strategy
 * subscriptions, one per method per group. Looks up each group by externalRef
 * before creating, so a re-run never duplicates subscriptions.
 * Does not register the account webhook.
 */
export async function setupMach(options: SetupMachOptions): Promise<SetupMachResult> {
  const log = options.log ?? console.log;
  const client = new MachClient({
    apiKey: options.apiKey,
    fetchImpl: options.fetchImpl,
  });

  const seeded = await seedMethodCatalogue(options.db);
  const subscriptions: SetupSubscriptionSummary[] = [];

  const lockstep = METHOD_CATALOGUE.find((method) => method.id === LOCKSTEP_METHOD_ID);
  if (!lockstep) throw new Error("Lockstep is missing from the method catalogue");

  for (const group of methodGroups(LOCKSTEP_METHOD_ID)) {
    subscriptions.push(
      await ensureSubscription(options.db, client, lockstep, group, { coins: group.coins }),
    );
  }

  for (const method of TA_METHODS) {
    for (const group of methodGroups(method.id)) {
      subscriptions.push(
        await ensureSubscription(
          options.db,
          client,
          method,
          group,
          taSubscriptionSettings(method, group.coins),
        ),
      );
    }
  }

  log(`Methods ready: ${seeded.methods}`);
  log(`Coins upserted: ${seeded.coins} (${seeded.visibleCoins} visible)`);
  log("Subscriptions:");
  for (const row of subscriptions) {
    log(`  ${row.externalRef}  ${row.subscriptionId}${row.created ? "  created" : "  existing"}`);
  }

  return {
    coins: LOCKSTEP_COINS.length,
    visibleCoins: LOCKSTEP_COINS.filter((coin) => coin.liquidity === "liquid").length,
    subscriptions,
  };
}

/**
 * Ask Mach to POST signed sample webhooks. Does not create subscriptions
 * and does not write to the database. Samples are marked test: true, so the
 * receiver logs a [mach-dry-run] mapping line, returns 200, and books nothing.
 */
export async function sendMachTestWebhooks(options: {
  apiKey: string;
  fetchImpl?: MachFetch;
  log?: (line: string) => void;
}): Promise<TestWebhookResult[]> {
  const log = options.log ?? console.log;
  const client = new MachClient({
    apiKey: options.apiKey,
    fetchImpl: options.fetchImpl,
  });

  const samples: Array<{ type: string; standardversion: number }> = [
    { type: "trade.opened", standardversion: 2 },
    { type: "trade.closed", standardversion: 2 },
    { type: "signal.changed", standardversion: 1 },
  ];

  const results: TestWebhookResult[] = [];
  for (const sample of samples) {
    const response = await client.postJson("/v1/webhook/test", sample);
    results.push({ ...sample, status: response.status });
    log(`Test webhook ${sample.type} v${sample.standardversion}: ${response.status}`);
  }
  return results;
}

async function ensureSubscription(
  db: MachDatabase,
  client: MachClient,
  method: MethodCatalogueEntry,
  group: { label: string; externalRef: string; coins: string[] },
  settings: Record<string, unknown>,
): Promise<SetupSubscriptionSummary> {
  const existing = await findSubscription(client, method.flowId, group.externalRef);
  let subscriptionId = existing?.subscriptionId ?? null;
  let created = false;
  let storedSettings = existing?.settings ?? settings;
  let status = existing?.status ?? "active";

  if (subscriptionId === null) {
    const createdBody = await client.postJson(`/v1/flows/${method.flowId}/subscriptions`, {
      label: group.label,
      externalRef: group.externalRef,
      settings,
    });
    const parsed = parseSubscription(createdBody.body);
    if (!parsed) {
      throw new Error(`Mach did not return a subscriptionId for ${group.externalRef}`);
    }
    subscriptionId = parsed.subscriptionId;
    storedSettings = parsed.settings ?? settings;
    status = parsed.status ?? "active";
    created = true;
  }

  await upsertSubscription(db, {
    machSubscriptionId: subscriptionId,
    methodId: method.id,
    externalRef: group.externalRef,
    settings: storedSettings,
    status,
  });

  return {
    subscriptionId,
    externalRef: group.externalRef,
    created,
  };
}

async function findSubscription(
  client: MachClient,
  flowId: string,
  externalRef: string,
): Promise<ParsedSubscription | null> {
  const payload = await client.getJson(`/v1/flows/${flowId}/subscriptions`, {
    externalRef,
  });
  const matches = subscriptionsFrom(payload)
    .map(parseSubscription)
    .filter((row): row is ParsedSubscription => row !== null)
    .filter((row) => !row.externalRef || row.externalRef === externalRef);
  return matches[0] ?? null;
}

async function upsertSubscription(
  db: MachDatabase,
  row: {
    machSubscriptionId: number;
    methodId: string;
    externalRef: string;
    settings: Record<string, unknown>;
    status: string;
  },
): Promise<void> {
  const existing = await db
    .select({ machSubscriptionId: methodSubscriptions.machSubscriptionId })
    .from(methodSubscriptions)
    .where(eq(methodSubscriptions.externalRef, row.externalRef))
    .limit(1);

  if (existing[0] && existing[0].machSubscriptionId !== row.machSubscriptionId) {
    await db
      .delete(methodSubscriptions)
      .where(eq(methodSubscriptions.externalRef, row.externalRef));
  }

  await db
    .insert(methodSubscriptions)
    .values(row)
    .onConflictDoUpdate({
      target: methodSubscriptions.machSubscriptionId,
      set: {
        methodId: row.methodId,
        externalRef: row.externalRef,
        settings: row.settings,
        status: row.status,
      },
    });
}

type ParsedSubscription = {
  subscriptionId: number;
  externalRef: string | null;
  settings: Record<string, unknown> | null;
  status: string | null;
};

function subscriptionsFrom(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return [];
  for (const key of ["subscriptions", "items", "data", "results"]) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }
  if (typeof record.subscriptionId === "number" || typeof record.id === "number") {
    return [record];
  }
  return [];
}

function parseSubscription(value: unknown): ParsedSubscription | null {
  const record = asRecord(value);
  if (!record) return null;
  const subscriptionId = asInteger(record.subscriptionId) ?? asInteger(record.id);
  if (subscriptionId === null) return null;
  const settings = asRecord(record.settings);
  return {
    subscriptionId,
    externalRef: typeof record.externalRef === "string" ? record.externalRef : null,
    settings,
    status: typeof record.status === "string" ? record.status : null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return null;
}

export { LOCKSTEP_FLOW_ID };
