import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { splitSqlStatements } from "../../../../db/sql-statements";
import * as schema from "../../../../db/schema";
import {
  methodCoins,
  methodSubscriptions,
  methods,
  trades,
  webhookEvents,
} from "../../../../db/schema";
import { LOCKSTEP_FLOW_ID } from "../../../../lib/mach/constants";
import { TA_METHODS } from "../../../../lib/mach/methods";
import type { MachDatabase } from "../../../../lib/mach/db";
import { handleReconcile } from "./route";

const API_KEY = "mach-test-api-key";
const ACCESS_TOKEN = "mach-test-access-token";
const CRON_SECRET = "cron-test-secret";
const NOW = new Date("2026-12-28T12:00:00.000Z");
const TRADE_ID = "SOLUSDT-2026-12-15T04:57:00Z";

let client: PGlite;
let db: PgliteDatabase<typeof schema>;

function asMach(): MachDatabase {
  return db as unknown as MachDatabase;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function closedRecord(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: TRADE_ID,
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
    status: "closed",
    entryTime: "2026-12-15T04:57:00Z",
    entryPrice: 55.45,
    exitTime: "2026-12-15T05:04:00Z",
    exitPrice: 55.59,
    exitReason: "target",
    net: 0.000525,
    result: "win",
    feeRate: 0.001,
    holdMinutes: 7,
    fillQuality: "normal",
    revision: 1,
    _updatedAt: "2026-12-15T05:04:00Z",
    ...overrides,
  };
}

function openedRecord(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: TRADE_ID,
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
    status: "open",
    entryTime: "2026-12-15T04:57:00Z",
    entryPrice: 55.45,
    fillQuality: "normal",
    _updatedAt: "2026-12-15T04:57:00Z",
    ...overrides,
  };
}

function statusRecord(overrides: Record<string, unknown> = {}) {
  return {
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    status: "halted",
    previousStatus: "trading",
    liquidity: null,
    previousLiquidity: "liquid",
    checkedAt: "2026-12-16T00:00:00Z",
    reason: "binance halt",
    ...overrides,
  };
}

function mockMach(records: {
  trades?: Record<string, unknown>[];
  coin_status?: Record<string, unknown>[];
  views?: Record<string, unknown>[];
  flowStatus?: number;
  missingCollections?: string[];
}) {
  const calls: { method: string; url: string; authorization: string | null }[] = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const authorization = new Headers(init?.headers).get("authorization");
    calls.push({ method, url, authorization });

    if (url === "https://api.mach.ai/v1/auth/token" && method === "POST") {
      assert.equal(authorization, `Bearer ${API_KEY}`);
      return jsonResponse(200, {
        accessToken: ACCESS_TOKEN,
        tokenType: "Bearer",
        expiresAt: "2099-01-01T00:00:00Z",
      });
    }

    assert.equal(authorization, `Bearer ${ACCESS_TOKEN}`);
    const parsed = new URL(url);

    if (parsed.pathname === `/v1/flows/${LOCKSTEP_FLOW_ID}` && (records.flowStatus ?? 200) === 200) {
      return jsonResponse(200, {
        events: [
          { type: "trade.closed", collection: "trades" },
          { type: "market.status_changed", collection: "coin_status" },
        ],
      });
    }

    const tradeMatch = parsed.pathname.match(/^\/v1\/subscriptions\/(\d+)\/records\/trades$/);
    if (tradeMatch) {
      assert.ok(parsed.searchParams.get("updatedSince"));
      assert.equal(parsed.searchParams.get("sort"), "_updatedAt");
      if (records.missingCollections?.includes("trades")) {
        return jsonResponse(404, { error: { code: "not_found", message: url } });
      }
      return jsonResponse(200, { records: records.trades ?? [] });
    }

    const statusMatch = parsed.pathname.match(
      /^\/v1\/subscriptions\/(\d+)\/records\/coin_status$/,
    );
    if (statusMatch) {
      if (records.missingCollections?.includes("coin_status")) {
        return jsonResponse(404, { error: { code: "not_found", message: url } });
      }
      return jsonResponse(200, { records: records.coin_status ?? [] });
    }

    const viewsMatch = parsed.pathname.match(/^\/v1\/subscriptions\/(\d+)\/records\/views$/);
    if (viewsMatch) {
      if (records.missingCollections?.includes("views")) {
        return jsonResponse(404, { error: { code: "not_found", message: url } });
      }
      return jsonResponse(200, { records: records.views ?? [] });
    }

    return jsonResponse(404, { error: { code: "not_found", message: url } });
  };

  return { fetchImpl, calls };
}

async function get(opts: {
  authorization?: string | null;
  fetchImpl?: typeof fetch;
} = {}) {
  const headers = new Headers();
  if (opts.authorization !== null) {
    headers.set("authorization", opts.authorization ?? `Bearer ${CRON_SECRET}`);
  }
  const response = await handleReconcile(
    new Request("https://cryptomole.ai/api/cron/reconcile", { headers }),
    {
      cronSecret: CRON_SECRET,
      apiKey: API_KEY,
      getDb: asMach,
      fetchImpl: opts.fetchImpl,
      now: () => NOW,
    },
  );
  const payload = (await response.json()) as Record<string, unknown>;
  return { response, payload };
}

before(async () => {
  client = new PGlite();
  const sqlText = readFileSync(join(process.cwd(), "drizzle", "0002_mach_receiver.sql"), "utf8");
  for (const statement of splitSqlStatements(sqlText)) await client.exec(statement);
  const v2Sql = readFileSync(join(process.cwd(), "drizzle", "0004_ta_methods.sql"), "utf8");
  for (const statement of splitSqlStatements(v2Sql)) await client.exec(statement);
  db = drizzle(client, { schema });
});

beforeEach(async () => {
  await client.exec(
    "TRUNCATE trades, webhook_events, method_coins, method_subscriptions, methods CASCADE",
  );
  await db.insert(methods).values({
    id: "lockstep",
    machFlowId: LOCKSTEP_FLOW_ID,
    name: "Lockstep",
    description: "Research strategy",
    subscriptionModel: "shared",
    visible: true,
  });
  await db.insert(methodSubscriptions).values({
    machSubscriptionId: 201,
    methodId: "lockstep",
    externalRef: "lockstep/group-1",
    settings: { coins: ["SOLUSDT"] },
    status: "active",
    createdAt: new Date("2026-12-15T00:00:00Z"),
  });
  await db.insert(methodCoins).values({
    methodId: "lockstep",
    slug: "solana",
    symbol: "SOLUSDT",
    venue: "binance",
    groupNo: 1,
    visible: true,
    status: "trading",
    liquidity: "liquid",
    statusCheckedAt: new Date("2026-12-15T00:00:00Z"),
  });
});

describe("GET /api/cron/reconcile", () => {
  it("returns 401 when CRON_SECRET is missing or the bearer token is wrong", async () => {
    const missing = await handleReconcile(
      new Request("https://cryptomole.ai/api/cron/reconcile"),
      {
        cronSecret: CRON_SECRET,
        apiKey: API_KEY,
        getDb: asMach,
      },
    );
    assert.equal(missing.status, 401);

    const wrong = await get({ authorization: "Bearer nope" });
    assert.equal(wrong.response.status, 401);

    const unset = await handleReconcile(
      new Request("https://cryptomole.ai/api/cron/reconcile", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: "",
        apiKey: API_KEY,
        getDb: asMach,
      },
    );
    assert.equal(unset.status, 401);
    assert.equal((await db.select().from(trades)).length, 0);
  });

  it("applies trade and status records with the webhook upsert rules", async () => {
    const mach = mockMach({
      trades: [closedRecord()],
      coin_status: [statusRecord()],
    });
    const first = await get({ fetchImpl: mach.fetchImpl });
    assert.equal(first.response.status, 200);
    assert.equal(first.payload.ok, true);
    assert.deepEqual(first.payload.summary, { ok: 1, skipped: 0, error: 0 });

    const [trade] = await db.select().from(trades);
    assert.equal(trade.status, "closed");
    assert.equal(trade.source, "reconcile");
    assert.equal(trade.revision, 1);
    assert.equal(Number(trade.net), 0.000525);
    assert.equal(trade.bookedNet, null);

    const [coin] = await db.select().from(methodCoins);
    assert.equal(coin.status, "halted");
    assert.equal(coin.statusCheckedAt?.toISOString(), "2026-12-16T00:00:00.000Z");

    const replay = mockMach({
      trades: [
        openedRecord({ entryPrice: 99 }),
        closedRecord({ revision: 1, net: 0.9 }),
        closedRecord({ revision: 2, net: 0.0002, exitPrice: 60 }),
      ],
      coin_status: [statusRecord({ status: "trading", checkedAt: "2026-12-15T12:00:00Z" })],
    });
    const second = await get({ fetchImpl: replay.fetchImpl });
    assert.equal(second.response.status, 200);

    const [updated] = await db.select().from(trades);
    assert.equal(updated.status, "closed");
    assert.equal(updated.revision, 2);
    assert.equal(Number(updated.net), 0.0002);
    assert.equal(Number(updated.exitPrice), 60);
    assert.equal((await db.select().from(trades)).length, 1);

    const [sameCoin] = await db.select().from(methodCoins);
    assert.equal(sameCoin.status, "halted");
  });

  it("keeps a voided trade final and does not reopen a closed trade", async () => {
    await get({
      fetchImpl: mockMach({
        trades: [
          {
            ...openedRecord(),
            status: "voided",
            reason: "bad candle",
            voidedAt: "2026-12-15T06:00:00Z",
          },
        ],
      }).fetchImpl,
    });
    await get({
      fetchImpl: mockMach({
        trades: [closedRecord({ revision: 4, net: 0.9 }), openedRecord()],
      }).fetchImpl,
    });

    const [voided] = await db.select().from(trades);
    assert.equal(voided.status, "voided");
    assert.equal(voided.voidReason, "bad candle");
  });

  it("purges webhook_events older than 45 days and keeps newer ids", async () => {
    await db.insert(webhookEvents).values([
      {
        id: "evt_old",
        type: "trade.closed",
        receivedAt: new Date("2026-11-01T00:00:00Z"),
      },
      {
        id: "evt_recent",
        type: "trade.closed",
        receivedAt: new Date("2026-12-20T00:00:00Z"),
      },
    ]);

    const { response, payload } = await get({
      fetchImpl: mockMach({ trades: [], coin_status: [] }).fetchImpl,
    });
    assert.equal(response.status, 200);
    assert.equal(payload.webhookEventsPurged, 1);

    const remaining = await db.select().from(webhookEvents);
    assert.deepEqual(
      remaining.map((row) => row.id),
      ["evt_recent"],
    );
  });

  it("keeps reconciling Lockstep trades when flow lookup 404s and a TA collection is missing", async () => {
    const ema = TA_METHODS[0];
    await db.insert(methods).values({
      id: ema.id,
      machFlowId: ema.flowId,
      name: ema.name,
      description: ema.description,
      subscriptionModel: ema.subscriptionModel,
      visible: true,
    });
    await db.insert(methodSubscriptions).values({
      machSubscriptionId: 209,
      methodId: ema.id,
      externalRef: "ema-trend/group-1",
      settings: { coins: ["SOLUSDT"], stake: 1000, sides: "both" },
      status: "active",
      createdAt: new Date("2026-12-30T00:00:00Z"),
    });

    const mach = mockMach({
      flowStatus: 404,
      trades: [closedRecord()],
      views: [],
      missingCollections: ["coin_status"],
    });
    const { response, payload } = await get({ fetchImpl: mach.fetchImpl });
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.subscriptions, 2);
    assert.deepEqual(payload.summary, { ok: 1, skipped: 1, error: 0 });
    assert.equal((payload.results as { subscriptionId: number }[]).length, 2);

    const stored = await db.select().from(trades);
    assert.equal(stored.length, 2);
    assert.deepEqual(
      stored.map((row) => row.machSubscriptionId).sort((a, b) => a - b),
      [201, 209],
    );
    assert.equal(
      stored.every((row) => row.status === "closed"),
      true,
    );

    const requested = mach.calls.map((call) => new URL(call.url).pathname);
    assert.equal(
      requested.includes("/v1/subscriptions/209/records/coin_status"),
      false,
    );
    assert.equal(requested.includes("/v1/subscriptions/209/records/trades"), true);
    assert.equal(requested.includes("/v1/subscriptions/209/records/views"), true);
    assert.equal(requested.includes("/v1/subscriptions/201/records/trades"), true);
    assert.equal(requested.includes("/v1/subscriptions/201/records/coin_status"), true);

    const replay = mockMach({
      flowStatus: 404,
      trades: [closedRecord()],
      views: [],
    });
    const second = await get({ fetchImpl: replay.fetchImpl });
    assert.equal(second.response.status, 200);
    assert.equal((await db.select().from(trades)).length, 2);
  });
});
