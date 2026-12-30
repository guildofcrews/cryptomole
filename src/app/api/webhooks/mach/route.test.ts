import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getTableName } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { splitSqlStatements } from "../../../../db/sql-statements";
import * as schema from "../../../../db/schema";
import {
  methodCoins,
  methodSignals,
  methodSubscriptions,
  methods,
  trades,
  webhookEvents,
} from "../../../../db/schema";
import { WEBHOOK_EVENT_RETENTION_DAYS } from "../../../../lib/mach/constants";
import type { MachDatabase } from "../../../../lib/mach/db";
import { handleMachWebhook } from "./route";

const FLOW_ID = "flow-d65ec4dd-7aad-44af-b12e-b7fa40d357c3";
const SOURCE = `https://api.mach.ai/v1/flows/${FLOW_ID}`;
const SECRET = `whsec_${Buffer.from("cryptomole-mach-test-secret").toString("base64")}`;
const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const TRADE_ID = "SOLUSDT-2026-12-15T04:57:00Z";

let client: PGlite;
let db: PgliteDatabase<typeof schema>;

function asMach(database: PgliteDatabase<typeof schema> = db): MachDatabase {
  return database as unknown as MachDatabase;
}

function sign(webhookId: string, timestamp: number, rawBody: string, secret = SECRET): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const digest = createHmac("sha256", key)
    .update(`${webhookId}.${timestamp}.${rawBody}`)
    .digest("base64");
  return `v1,${digest}`;
}

function closedData(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: TRADE_ID,
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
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
    bookedNet: 0.0005,
    ...overrides,
  };
}

function openedData(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: TRADE_ID,
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
    entryTime: "2026-12-15T04:57:00Z",
    entryPrice: 55.45,
    fillQuality: "normal",
    ...overrides,
  };
}

function voidedData(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: TRADE_ID,
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
    entryTime: "2026-12-15T04:57:00Z",
    entryPrice: 55.45,
    reason: "bad candle",
    voidedAt: "2026-12-15T06:00:00Z",
    ...overrides,
  };
}

function statusData(overrides: Record<string, unknown> = {}) {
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

function event(
  type: string,
  data: unknown,
  overrides: Record<string, unknown> = {},
) {
  return {
    specversion: "1.0",
    id: `evt_${type}`,
    type,
    source: SOURCE,
    subject: "subscriptions/201",
    time: "2026-12-15T05:07:21Z",
    datacontenttype: "application/json",
    standardversion: 1,
    subscriptionid: 201,
    subscriptionlabel: "Group 1",
    externalref: "lockstep/group-1",
    data,
    ...overrides,
  };
}

async function send(
  body: unknown,
  opts: {
    rawBody?: string;
    signedBody?: string;
    timestamp?: number;
    omitSignature?: boolean;
    webhookId?: string;
    getDb?: () => MachDatabase;
  } = {},
) {
  const original = JSON.stringify(body);
  const rawBody = opts.rawBody ?? original;
  const signedBody = opts.signedBody ?? rawBody;
  const timestamp = opts.timestamp ?? Math.floor(NOW / 1000);
  const webhookId =
    opts.webhookId ??
    (body && typeof body === "object" && "id" in body && typeof body.id === "string"
      ? body.id
      : "evt_missing");
  const headers = new Headers({
    "content-type": "application/cloudevents+json",
    "webhook-id": webhookId,
    "webhook-timestamp": String(timestamp),
  });
  if (!opts.omitSignature) {
    headers.set("webhook-signature", sign(webhookId, timestamp, signedBody));
  }

  const response = await handleMachWebhook(
    new Request("https://cryptomole.ai/api/webhooks/mach", {
      method: "POST",
      headers,
      body: rawBody,
    }),
    {
      secret: SECRET,
      now: () => NOW,
      getDb: opts.getDb ?? (() => asMach()),
    },
  );
  const payload = (await response.json()) as { ok?: boolean; error?: string };
  return { response, payload };
}

function num(value: string | null): number | null {
  return value === null ? null : Number(value);
}

async function tradeRows() {
  return db.select().from(trades);
}

async function eventRows() {
  return db.select().from(webhookEvents);
}

before(async () => {
  client = new PGlite();
  const sqlText = readFileSync(join(process.cwd(), "drizzle", "0002_mach_receiver.sql"), "utf8");
  const statements = splitSqlStatements(sqlText);
  assert.ok(statements.length >= 6);
  for (const statement of statements) await client.exec(statement);
  for (const statement of statements) await client.exec(statement);
  const v2Sql = readFileSync(join(process.cwd(), "drizzle", "0004_ta_methods.sql"), "utf8");
  for (const statement of splitSqlStatements(v2Sql)) await client.exec(statement);
  for (const statement of splitSqlStatements(v2Sql)) await client.exec(statement);
  db = drizzle(client, { schema });
});

beforeEach(async () => {
  await client.exec(
    "TRUNCATE method_signals, trades, webhook_events, method_coins, method_subscriptions, methods CASCADE",
  );
  await db.insert(methods).values({
    id: "lockstep",
    machFlowId: FLOW_ID,
    name: "Lockstep",
    description: "Research strategy",
    subscriptionModel: "shared",
    visible: true,
  });
  await db.insert(methodSubscriptions).values([
    {
      machSubscriptionId: 201,
      methodId: "lockstep",
      externalRef: "lockstep/group-1",
      settings: { coins: ["SOLUSDT"] },
      status: "active",
    },
    {
      machSubscriptionId: 202,
      methodId: "lockstep",
      externalRef: "lockstep/group-2",
      settings: { coins: ["ETHUSDT"] },
      status: "active",
    },
  ]);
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

describe("Mach receiver migration", () => {
  it("keeps webhook ids for 45 days and enforces the trade and coin keys", async () => {
    const sqlText = readFileSync(join(process.cwd(), "drizzle", "0002_mach_receiver.sql"), "utf8");
    assert.equal(WEBHOOK_EVENT_RETENTION_DAYS, 45);
    assert.match(sqlText, /Retain for 45 days/);
    assert.match(sqlText, /webhook_events_received_at_idx/);
    assert.match(sqlText, /booked_net/);

    await assert.rejects(() =>
      db.insert(methodCoins).values({
        methodId: "lockstep",
        slug: "sol",
        symbol: "SOLUSDT",
        venue: "binance",
      }),
    );

    const row = {
      machSubscriptionId: 201,
      tradeId: "pk-test",
      methodId: "lockstep",
      slug: "solana",
      symbol: "SOLUSDT",
      venue: "binance",
      baseAsset: "SOL",
      quoteAsset: "USDT",
      side: "long",
      status: "open",
      entryTime: new Date("2026-12-15T04:57:00Z"),
      entryPrice: "1",
      source: "webhook",
    };
    await db.insert(trades).values(row);
    await assert.rejects(() => db.insert(trades).values(row));
  });
});

describe("POST /api/webhooks/mach", () => {
  it("books a valid trade.closed, including bookedNet beside net", async () => {
    const { response, payload } = await send(
      event("trade.closed", closedData(), { id: "evt_valid" }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(payload, { ok: true });

    const [row] = await tradeRows();
    assert.equal(row.status, "closed");
    assert.equal(row.slug, "solana");
    assert.equal(row.machSubscriptionId, 201);
    assert.equal(row.revision, 1);
    assert.equal(num(row.net), 0.000525);
    assert.equal(num(row.bookedNet), 0.0005);
    assert.equal(row.extra.bookedNet, 0.0005);
    assert.equal(row.source, "webhook");
    assert.equal((await eventRows()).length, 1);
  });

  it("returns 401 for a tampered body", async () => {
    const body = event("trade.closed", closedData(), { id: "evt_tampered" });
    const raw = JSON.stringify(body);
    const { response, payload } = await send(body, { rawBody: `${raw} `, signedBody: raw });
    assert.equal(response.status, 401);
    assert.deepEqual(payload, { error: "invalid signature" });
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 0);
  });

  it("returns 401 for a stale timestamp and 200 at the 5 minute boundary", async () => {
    const stale = await send(event("trade.closed", closedData(), { id: "evt_stale" }), {
      timestamp: Math.floor(NOW / 1000) - 301,
    });
    assert.equal(stale.response.status, 401);
    assert.equal((await tradeRows()).length, 0);

    const edge = await send(event("trade.closed", closedData(), { id: "evt_edge" }), {
      timestamp: Math.floor(NOW / 1000) - 300,
    });
    assert.equal(edge.response.status, 200);
    assert.equal((await tradeRows()).length, 1);
  });

  it("returns 401 when the signature header is missing", async () => {
    const { response } = await send(event("trade.closed", closedData(), { id: "evt_nosig" }), {
      omitSignature: true,
    });
    assert.equal(response.status, 401);
    assert.equal((await tradeRows()).length, 0);
  });

  it("returns 200 for ping and does not write", async () => {
    const { response, payload } = await send({
      specversion: "1.0",
      id: "evt_ping",
      type: "ping",
      source: SOURCE,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(payload, { ok: true });
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 0);
  });

  it("accepts all 5 standard kinds with test: true and books nothing", async () => {
    const samples = [
      event("trade.opened", openedData(), { id: "evt_test_opened", test: true }),
      event("trade.closed", closedData(), { id: "evt_test_closed", test: true }),
      event("trade.voided", voidedData(), { id: "evt_test_voided", test: true }),
      event("market.status_changed", statusData({ status: "halted" }), {
        id: "evt_test_status",
        test: true,
      }),
      event("scorecard.updated", { score: 1 }, { id: "evt_test_score", test: true }),
    ];

    for (const sample of samples) {
      const { response } = await send(sample);
      assert.equal(response.status, 200);
    }

    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 0);
    const [coin] = await db.select().from(methodCoins);
    assert.equal(coin.status, "trading");
    assert.equal(coin.liquidity, "liquid");
  });

  it("dedupes a repeated CloudEvent id inside the apply transaction", async () => {
    const first = event("trade.closed", closedData({ net: 0.000525, revision: 1 }), {
      id: "evt_same",
    });
    assert.equal((await send(first)).response.status, 200);
    const second = event("trade.closed", closedData({ net: 0.9, revision: 9 }), { id: "evt_same" });
    const replay = await send(second);
    assert.equal(replay.response.status, 200);

    const rows = await tradeRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].revision, 1);
    assert.equal(num(rows[0].net), 0.000525);
    assert.equal((await eventRows()).length, 1);
  });

  it("rolls the dedupe row back when applying the event fails", async () => {
    const body = event("trade.closed", closedData(), { id: "evt_boom" });
    const errors: unknown[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    try {
      const failed = await send(body, { getDb: () => databaseThatRejectsTrades(db) });
      assert.equal(failed.response.status, 500);
      assert.equal((await tradeRows()).length, 0);
      assert.equal((await eventRows()).length, 0);

      const retry = await send(body);
      assert.equal(retry.response.status, 200);
      const [row] = await tradeRows();
      assert.equal(row.status, "closed");
      assert.equal(row.tradeId, TRADE_ID);
      assert.equal(errors.length > 0, true);
    } finally {
      console.error = originalError;
    }
  });

  it("keeps a trade closed when trade.opened arrives afterwards", async () => {
    assert.equal(
      (await send(event("trade.closed", closedData({ entryPrice: 55.45 }), { id: "evt_close_first" })))
        .response.status,
      200,
    );
    assert.equal(
      (
        await send(
          event("trade.opened", openedData({ entryPrice: 99.99 }), { id: "evt_open_late" }),
        )
      ).response.status,
      200,
    );

    const [row] = await tradeRows();
    assert.equal(row.status, "closed");
    assert.equal(num(row.entryPrice), 55.45);
    assert.equal(num(row.exitPrice), 55.59);
    assert.equal(num(row.bookedNet), 0.0005);
    assert.equal(row.revision, 1);
  });

  it("applies a higher revision and ignores an older one", async () => {
    await send(event("trade.closed", closedData({ revision: 1, net: 0.0001, bookedNet: 0.0001 }), {
      id: "evt_rev_1",
    }));
    await send(
      event(
        "trade.closed",
        closedData({ revision: 2, net: 0.0002, bookedNet: 0.0002, exitPrice: 60 }),
        { id: "evt_rev_2" },
      ),
    );
    await send(event("trade.closed", closedData({ revision: 1, net: 0.9, bookedNet: 0.9 }), {
      id: "evt_rev_old",
    }));

    const [row] = await tradeRows();
    assert.equal(row.revision, 2);
    assert.equal(num(row.net), 0.0002);
    assert.equal(num(row.bookedNet), 0.0002);
    assert.equal(num(row.exitPrice), 60);
  });

  it("treats trade.voided as final, including when it arrives first", async () => {
    await send(event("trade.voided", voidedData(), { id: "evt_void_first" }));
    await send(
      event("trade.closed", closedData({ revision: 4, net: 0.9, bookedNet: 0.8 }), {
        id: "evt_close_after_void",
      }),
    );
    await send(event("trade.opened", openedData({ entryPrice: 1 }), { id: "evt_open_after_void" }));

    const [voidedFirst] = await tradeRows();
    assert.equal(voidedFirst.status, "voided");
    assert.equal(voidedFirst.voidReason, "bad candle");
    assert.equal(num(voidedFirst.net), null);
    assert.equal(num(voidedFirst.entryPrice), 55.45);

    await client.exec("TRUNCATE trades, webhook_events CASCADE");

    await send(event("trade.closed", closedData(), { id: "evt_close_then_void" }));
    await send(event("trade.voided", voidedData({ reason: "bad candle" }), { id: "evt_void_late" }));
    await send(
      event("trade.closed", closedData({ revision: 9, net: 0.4 }), { id: "evt_close_ignored" }),
    );
    await send(event("trade.opened", openedData({ entryPrice: 1 }), { id: "evt_open_ignored" }));

    const [voidedLater] = await tradeRows();
    assert.equal(voidedLater.status, "voided");
    assert.equal(voidedLater.voidReason, "bad candle");
    assert.equal(num(voidedLater.net), 0.000525);
    assert.equal(voidedLater.revision, 1);
  });

  it("updates coin status only when checkedAt is newer", async () => {
    const older = await send(
      event(
        "market.status_changed",
        statusData({ status: "halted", checkedAt: "2026-12-14T00:00:00Z", liquidity: "thin" }),
        { id: "evt_status_old" },
      ),
    );
    assert.equal(older.response.status, 200);

    const same = await send(
      event(
        "market.status_changed",
        statusData({ status: "halted", checkedAt: "2026-12-15T00:00:00Z", liquidity: "thin" }),
        { id: "evt_status_same" },
      ),
    );
    assert.equal(same.response.status, 200);

    let [coin] = await db.select().from(methodCoins);
    assert.equal(coin.status, "trading");
    assert.equal(coin.liquidity, "liquid");

    await send(
      event(
        "market.status_changed",
        statusData({ status: "no_data", checkedAt: "2026-12-16T00:00:00Z", liquidity: null }),
        { id: "evt_status_new" },
      ),
    );
    [coin] = await db.select().from(methodCoins);
    assert.equal(coin.status, "no_data");
    assert.equal(coin.liquidity, null);
    assert.equal(coin.statusCheckedAt?.toISOString(), "2026-12-16T00:00:00.000Z");
    assert.equal(coin.visible, true);
    assert.equal(coin.slug, "solana");
  });

  it("stores an unknown symbol and warns instead of dropping the trade", async () => {
    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      const { response } = await send(
        event(
          "trade.closed",
          closedData({ symbol: "DOGEUSDT", tradeId: "DOGEUSDT-2026-12-15T04:57:00Z" }),
          { id: "evt_unknown_symbol" },
        ),
      );
      assert.equal(response.status, 200);
    } finally {
      console.warn = original;
    }

    const [row] = await tradeRows();
    assert.equal(row.symbol, "DOGEUSDT");
    assert.equal(row.slug, "unmapped:DOGEUSDT");
    assert.equal(row.status, "closed");
    assert.ok(warnings.some((line) => line.includes("DOGEUSDT") && line.includes("not in method_coins")));
    const coins = await db.select().from(methodCoins);
    assert.equal(coins.length, 1);
    assert.equal(coins[0].symbol, "SOLUSDT");
  });

  it("returns 200 when externalref is missing or unknown and does not book", async () => {
    const missing = await send(
      event("trade.closed", closedData(), { id: "evt_no_ref", externalref: undefined }),
    );
    const unknown = await send(
      event("trade.closed", closedData(), { id: "evt_bad_ref", externalref: "lockstep/missing" }),
    );
    assert.equal(missing.response.status, 200);
    assert.equal(unknown.response.status, 200);
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 2);
  });

  it("maps the subscription by externalref, not subscriptionlabel", async () => {
    const { response } = await send(
      event("trade.closed", closedData(), {
        id: "evt_label",
        externalref: "lockstep/group-1",
        subscriptionlabel: "Group 2",
        subscriptionid: 202,
      }),
    );
    assert.equal(response.status, 200);
    const [row] = await tradeRows();
    assert.equal(row.machSubscriptionId, 201);
    assert.equal(row.methodId, "lockstep");
  });

  it("returns 200 for an unknown type and an unknown standard version without booking", async () => {
    const unknown = await send(
      event("signal.raised", { signalId: "sig_1" }, { id: "evt_unknown_type" }),
    );
    const version = await send(
      event("trade.closed", closedData(), { id: "evt_version", standardversion: 3 }),
    );
    assert.equal(unknown.response.status, 200);
    assert.equal(version.response.status, 200);
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).map((row) => row.id).sort().join(","), "evt_unknown_type,evt_version");
  });

  it("applies trade.opened and trade.closed at standardversion 2, including null TA fields", async () => {
    const opened = await send(
      event(
        "trade.opened",
        openedData({
          model: "ema-trend",
          reasons: ["EMA 20 crossed above EMA 50 on the 1h close"],
          signalPrice: 55.4,
          stopPrice: null,
          targetPrice: null,
          stake: 1000,
          filled: 1000,
        }),
        { id: "evt_v2_open", standardversion: 2 },
      ),
    );
    assert.equal(opened.response.status, 200);
    let [row] = await tradeRows();
    assert.equal(row.status, "open");
    assert.equal(row.model, "ema-trend");
    assert.deepEqual(row.reasons, ["EMA 20 crossed above EMA 50 on the 1h close"]);
    assert.equal(num(row.signalPrice), 55.4);
    assert.equal(row.stopPrice, null);
    assert.equal(row.targetPrice, null);
    assert.equal(num(row.stake), 1000);
    assert.equal(num(row.filled), 1000);

    const closed = await send(
      event(
        "trade.closed",
        closedData({
          model: "ema-trend",
          reasons: ["EMA 20 crossed above EMA 50 on the 1h close"],
          signalPrice: 55.4,
          stopPrice: null,
          targetPrice: null,
          stake: 1000,
          filled: 1000,
          gross: 0.0025,
          bestPrice: 55.7,
          worstPrice: 55.3,
          exitNotes: ["Opposite EMA cross"],
        }),
        { id: "evt_v2_close", standardversion: 2 },
      ),
    );
    assert.equal(closed.response.status, 200);
    [row] = await tradeRows();
    assert.equal(row.status, "closed");
    assert.equal(row.methodId, "lockstep");
    assert.equal(num(row.gross), 0.0025);
    assert.equal(num(row.bestPrice), 55.7);
    assert.equal(num(row.worstPrice), 55.3);
    assert.deepEqual(row.extra.exitNotes, ["Opposite EMA cross"]);
    assert.equal(row.stopPrice, null);
    assert.equal(row.targetPrice, null);
  });

  it("stores a closed v2 trade when optional fields are missing or null", async () => {
    const { response } = await send(
      event(
        "trade.closed",
        closedData({
          model: null,
          reasons: null,
          signalPrice: null,
          stopPrice: null,
          targetPrice: null,
          stake: null,
          filled: null,
          gross: null,
          bestPrice: null,
          worstPrice: null,
          exitNotes: null,
        }),
        { id: "evt_v2_nulls", standardversion: 2 },
      ),
    );
    assert.equal(response.status, 200);
    const [row] = await tradeRows();
    assert.equal(row.status, "closed");
    assert.equal(row.model, null);
    assert.equal(row.reasons, null);
    assert.equal(row.signalPrice, null);
    assert.equal(row.stopPrice, null);
    assert.equal(row.targetPrice, null);
    assert.equal(row.gross, null);
    assert.equal(row.extra.exitNotes, null);
  });

  it("keeps the newest signal.changed view and ignores an earlier at", async () => {
    const later = await send(
      event(
        "signal.changed",
        {
          direction: "bullish",
          family: "momentum",
          timeframe: "1h",
          reasons: ["RSI turned up"],
          price: 55.5,
          at: "2026-12-15T06:00:00Z",
        },
        {
          id: "evt_sig_later",
          standardversion: 1,
          subject: "binance:SOLUSDT",
        },
      ),
    );
    const earlier = await send(
      event(
        "signal.changed",
        {
          direction: "bearish",
          family: "momentum",
          timeframe: "1h",
          reasons: ["RSI turned down"],
          price: 54.1,
          at: "2026-12-15T05:00:00Z",
        },
        {
          id: "evt_sig_earlier",
          standardversion: 1,
          subject: "binance:SOLUSDT",
        },
      ),
    );
    assert.equal(later.response.status, 200);
    assert.equal(earlier.response.status, 200);

    const rows = await db.select().from(methodSignals);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].methodId, "lockstep");
    assert.equal(rows[0].slug, "solana");
    assert.equal(rows[0].direction, "bullish");
    assert.equal(rows[0].family, "momentum");
    assert.equal(num(rows[0].price), 55.5);
    assert.equal(rows[0].at.toISOString(), "2026-12-15T06:00:00.000Z");
  });

  it("logs a dry-run mapping for test events that matches the real write", async () => {
    const v2Closed = closedData({
      model: "ema-trend",
      reasons: ["EMA 20 crossed above EMA 50 on the 1h close"],
      signalPrice: 55.4,
      stopPrice: null,
      targetPrice: null,
      stake: 1000,
      filled: 1000,
      gross: 0.0025,
      bestPrice: 55.7,
      worstPrice: 55.3,
      exitNotes: ["Opposite EMA cross"],
    });
    const signal = {
      direction: "bullish",
      family: "trend",
      timeframe: "1h",
      reasons: ["EMA cross"],
      price: 55.5,
      at: "2026-12-15T06:00:00Z",
    };

    const openedLog = await captureDryRun(
      event("trade.opened", openedData({ model: "rsi", reasons: null, stopPrice: null }), {
        id: "evt_dry_open",
        test: true,
        standardversion: 2,
      }),
    );
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 0);
    assert.equal(
      (await send(event("trade.opened", openedData({ model: "rsi", reasons: null, stopPrice: null }), {
        id: "evt_real_open",
        standardversion: 2,
      }))).response.status,
      200,
    );
    assert.deepEqual(openedLog.record, tradeRecordFromRow((await tradeRows())[0]));
    assert.equal(openedLog.method, "lockstep");
    assert.equal(openedLog.group, "lockstep/group-1");
    assert.equal(openedLog.type, "trade.opened");
    assert.equal(openedLog.standardversion, 2);

    await client.exec("TRUNCATE trades, webhook_events CASCADE");

    const closedLog = await captureDryRun(
      event("trade.closed", v2Closed, { id: "evt_dry_close", test: true, standardversion: 2 }),
    );
    assert.equal((await tradeRows()).length, 0);
    assert.equal(
      (await send(event("trade.closed", v2Closed, { id: "evt_real_close", standardversion: 2 })))
        .response.status,
      200,
    );
    assert.deepEqual(closedLog.record, tradeRecordFromRow((await tradeRows())[0]));
    assert.equal(closedLog.record?.stop_price, null);
    assert.equal(closedLog.record?.target_price, null);
    assert.deepEqual((closedLog.record?.extra as { exitNotes?: unknown }).exitNotes, [
      "Opposite EMA cross",
    ]);

    const v1Log = await captureDryRun(
      event("trade.closed", closedData(), { id: "evt_dry_v1", test: true, standardversion: 1 }),
    );
    assert.equal(v1Log.standardversion, 1);
    assert.equal(v1Log.record?.status, "closed");
    assert.equal(v1Log.record?.model, null);

    const signalLog = await captureDryRun(
      event("signal.changed", signal, {
        id: "evt_dry_signal",
        test: true,
        standardversion: 1,
        subject: "binance:SOLUSDT",
      }),
    );
    assert.equal((await db.select().from(methodSignals)).length, 0);
    assert.equal(
      (
        await send(
          event("signal.changed", signal, {
            id: "evt_real_signal",
            standardversion: 1,
            subject: "binance:SOLUSDT",
          }),
        )
      ).response.status,
      200,
    );
    const [stored] = await db.select().from(methodSignals);
    assert.deepEqual(signalLog.record, {
      method_id: stored.methodId,
      slug: stored.slug,
      symbol: stored.symbol,
      direction: stored.direction,
      family: stored.family,
      timeframe: stored.timeframe,
      reasons: stored.reasons,
      price: stored.price,
      at: stored.at.toISOString(),
    });
    assert.equal(JSON.stringify(signalLog).includes(SECRET), false);
  });

  it("logs null method and group on a test event when no subscription resolves", async () => {
    const log = await captureDryRun(
      event("trade.closed", closedData({ model: "rsi" }), {
        id: "evt_dry_unresolved",
        test: true,
        standardversion: 2,
        externalref: "rsi/group-1",
      }),
    );
    assert.equal(log.method, null);
    assert.equal(log.group, null);
    assert.equal(log.record?.model, "rsi");
    assert.equal(log.record?.mach_subscription_id, null);
    assert.equal((await tradeRows()).length, 0);
    assert.equal((await eventRows()).length, 0);
  });
});

type DryRunLog = {
  type: string;
  standardversion: number | null;
  method: string | null;
  group: string | null;
  record: Record<string, unknown> | null;
};

async function captureDryRun(body: unknown): Promise<DryRunLog> {
  const lines: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  try {
    const { response } = await send(body);
    assert.equal(response.status, 200);
  } finally {
    console.log = original;
  }
  const line = lines.find((entry) => entry.startsWith("[mach-dry-run] "));
  assert.ok(line, "expected a [mach-dry-run] log line");
  return JSON.parse(line.slice("[mach-dry-run] ".length)) as DryRunLog;
}

function tradeRecordFromRow(row: typeof trades.$inferSelect): Record<string, unknown> {
  const record: Record<string, unknown> = {
    mach_subscription_id: row.machSubscriptionId,
    trade_id: row.tradeId,
    method_id: row.methodId,
    slug: row.slug,
    symbol: row.symbol,
    venue: row.venue,
    base_asset: row.baseAsset,
    quote_asset: row.quoteAsset,
    side: row.side,
    status: row.status,
    entry_time: row.entryTime.toISOString(),
    entry_price: row.entryPrice,
    fill_quality: row.fillQuality,
    revision: row.revision,
    model: row.model,
    reasons: row.reasons,
    signal_price: row.signalPrice,
    stop_price: row.stopPrice,
    target_price: row.targetPrice,
    stake: row.stake,
    filled: row.filled,
    gross: row.gross,
    best_price: row.bestPrice,
    worst_price: row.worstPrice,
    extra: row.extra,
    source: row.source,
  };
  if (row.status === "closed") {
    record.exit_time = row.exitTime?.toISOString() ?? null;
    record.exit_price = row.exitPrice;
    record.exit_reason = row.exitReason;
    record.net = row.net;
    record.booked_net = row.bookedNet;
    record.result = row.result;
    record.fee_rate = row.feeRate;
    record.hold_minutes = row.holdMinutes;
    record.void_reason = row.voidReason;
  }
  return record;
}

function databaseThatRejectsTrades(real: PgliteDatabase<typeof schema>): MachDatabase {
  return {
    transaction: ((fn: (tx: unknown) => Promise<unknown>) =>
      real.transaction(async (tx) => {
        const wrapped = new Proxy(tx, {
          get(target, prop, receiver) {
            if (prop === "insert") {
              return (table: unknown) => {
                if (getTableName(table as Parameters<typeof getTableName>[0]) === "trades") {
                  throw new Error("forced trade insert failure");
                }
                return Reflect.apply(
                  (target as { insert: (table: unknown) => unknown }).insert,
                  target,
                  [table],
                );
              };
            }
            const value = Reflect.get(target, prop, receiver);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
        return fn(wrapped);
      })) as MachDatabase["transaction"],
  } as MachDatabase;
}
