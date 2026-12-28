import { eq } from "drizzle-orm";
import { methodCoins, methodSubscriptions, methods } from "@/db/schema";
import { MachClient, type MachFetch } from "./client";
import { lockstepCoinRows, lockstepGroups, LOCKSTEP_COINS } from "./coins";
import {
  LOCKSTEP_FLOW_ID,
  LOCKSTEP_METHOD_ID,
  LOCKSTEP_METHOD_NAME,
  LOCKSTEP_SUBSCRIPTION_MODEL,
} from "./constants";
import type { MachDatabase } from "./db";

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

const LOCKSTEP_DESCRIPTION =
  "Compares each coin with a basket of BTC, ETH, BNB and XRP on 1-minute candles and opens a mock trade when they diverge.";

/**
 * Seed Lockstep and ensure the five shared Mach subscriptions exist.
 * Looks up each group by externalRef before creating, so a re-run never
 * duplicates subscriptions. Does not register the account webhook.
 */
export async function setupMach(options: SetupMachOptions): Promise<SetupMachResult> {
  const log = options.log ?? console.log;
  const client = new MachClient({
    apiKey: options.apiKey,
    fetchImpl: options.fetchImpl,
  });

  await options.db
    .insert(methods)
    .values({
      id: LOCKSTEP_METHOD_ID,
      machFlowId: LOCKSTEP_FLOW_ID,
      name: LOCKSTEP_METHOD_NAME,
      description: LOCKSTEP_DESCRIPTION,
      subscriptionModel: LOCKSTEP_SUBSCRIPTION_MODEL,
      visible: true,
    })
    .onConflictDoUpdate({
      target: methods.id,
      set: {
        machFlowId: LOCKSTEP_FLOW_ID,
        name: LOCKSTEP_METHOD_NAME,
        description: LOCKSTEP_DESCRIPTION,
        subscriptionModel: LOCKSTEP_SUBSCRIPTION_MODEL,
      },
    });

  const coinRows = lockstepCoinRows();
  for (const coin of coinRows) {
    await options.db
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
  }

  const subscriptions: SetupSubscriptionSummary[] = [];
  for (const group of lockstepGroups()) {
    const existing = await findSubscription(client, group.externalRef);
    let subscriptionId = existing?.subscriptionId ?? null;
    let created = false;
    let settings = existing?.settings ?? { coins: group.coins };
    let status = existing?.status ?? "active";

    if (subscriptionId === null) {
      const createdBody = await client.postJson(`/v1/flows/${LOCKSTEP_FLOW_ID}/subscriptions`, {
        label: group.label,
        externalRef: group.externalRef,
        settings: { coins: group.coins },
      });
      const parsed = parseSubscription(createdBody.body);
      if (!parsed) {
        throw new Error(`Mach did not return a subscriptionId for ${group.externalRef}`);
      }
      subscriptionId = parsed.subscriptionId;
      settings = parsed.settings ?? { coins: group.coins };
      status = parsed.status ?? "active";
      created = true;
    }

    await upsertSubscription(options.db, {
      machSubscriptionId: subscriptionId,
      methodId: LOCKSTEP_METHOD_ID,
      externalRef: group.externalRef,
      settings,
      status,
    });

    subscriptions.push({
      subscriptionId,
      externalRef: group.externalRef,
      created,
    });
  }

  const visibleCoins = coinRows.filter((coin) => coin.visible).length;
  log(`Lockstep method ${LOCKSTEP_METHOD_ID} ready (${LOCKSTEP_FLOW_ID})`);
  log(`Coins upserted: ${coinRows.length} (${visibleCoins} visible)`);
  log("Subscriptions:");
  for (const row of subscriptions) {
    log(`  ${row.externalRef}  ${row.subscriptionId}${row.created ? "  created" : "  existing"}`);
  }

  return {
    coins: LOCKSTEP_COINS.length,
    visibleCoins,
    subscriptions,
  };
}

async function findSubscription(
  client: MachClient,
  externalRef: string,
): Promise<ParsedSubscription | null> {
  const payload = await client.getJson(`/v1/flows/${LOCKSTEP_FLOW_ID}/subscriptions`, {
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
