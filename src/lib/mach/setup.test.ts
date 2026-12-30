import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { splitSqlStatements } from "../../db/sql-statements";
import * as schema from "../../db/schema";
import { methodCoins, methodSubscriptions, methods } from "../../db/schema";
import { LOCKSTEP_COINS } from "./coins";
import { LOCKSTEP_FLOW_ID, LOCKSTEP_METHOD_ID } from "./constants";
import type { MachDatabase } from "./db";
import { METHOD_CATALOGUE, TA_METHODS } from "./methods";
import { sendMachTestWebhooks, setupMach } from "./setup";

const API_KEY = "mach-test-api-key";
const ACCESS_TOKEN = "mach-test-access-token";

type RecordedCall = {
  method: string;
  url: string;
  authorization: string | null;
  body: unknown;
};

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

function mockMach(options: { existing?: Record<string, number> } = {}) {
  const existing = new Map(Object.entries(options.existing ?? {}));
  const calls: RecordedCall[] = [];
  let nextId = 301;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const authorization = headers.get("authorization");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ method, url, authorization, body });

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
    if (method === "POST" && parsed.pathname === "/v1/webhook/test") {
      return jsonResponse(200, { ok: true });
    }
    assert.equal(url.includes("/v1/webhook"), false);

    const flowMatch = /^\/v1\/flows\/([^/]+)\/subscriptions$/.exec(parsed.pathname);
    if (flowMatch && method === "GET") {
      const externalRef = parsed.searchParams.get("externalRef") ?? "";
      const subscriptionId = existing.get(externalRef);
      if (!subscriptionId) return jsonResponse(200, { subscriptions: [] });
      return jsonResponse(200, {
        subscriptions: [
          {
            subscriptionId,
            externalRef,
            status: "active",
            settings: { coins: ["SOLUSDT"] },
          },
        ],
      });
    }

    if (flowMatch && method === "POST") {
      const externalRef = String((body as { externalRef?: string }).externalRef);
      const subscriptionId = nextId;
      nextId += 1;
      existing.set(externalRef, subscriptionId);
      return jsonResponse(201, {
        subscriptionId,
        externalRef,
        status: "active",
        settings: (body as { settings: unknown }).settings,
      });
    }

    return jsonResponse(404, { error: { code: "not_found", message: url } });
  };

  return { fetchImpl, calls, existing };
}

before(async () => {
  client = new PGlite();
  const sqlText = readFileSync(join(process.cwd(), "drizzle", "0002_mach_receiver.sql"), "utf8");
  for (const statement of splitSqlStatements(sqlText)) await client.exec(statement);
  db = drizzle(client, { schema });
});

beforeEach(async () => {
  await client.exec(
    "TRUNCATE trades, webhook_events, method_coins, method_subscriptions, methods CASCADE",
  );
});

describe("Lockstep coin mapping", () => {
  it("lists 50 coins, 23 liquid and visible, across groups 1 to 5", () => {
    assert.equal(LOCKSTEP_COINS.length, 50);
    assert.equal(LOCKSTEP_COINS.filter((coin) => coin.liquidity === "liquid").length, 23);
    assert.equal(LOCKSTEP_COINS.filter((coin) => coin.liquidity === "thin").length, 27);
    assert.deepEqual(
      [...new Set(LOCKSTEP_COINS.map((coin) => coin.group))].sort(),
      [1, 2, 3, 4, 5],
    );
    for (let group = 1; group <= 5; group += 1) {
      assert.equal(LOCKSTEP_COINS.filter((coin) => coin.group === group).length, 10);
    }
  });
});

describe("setupMach", () => {
  it("exchanges MACH_API_KEY for an access token and never logs secrets", async () => {
    const mach = mockMach();
    const lines: string[] = [];
    await setupMach({
      db: asMach(),
      apiKey: API_KEY,
      fetchImpl: mach.fetchImpl,
      log: (line) => lines.push(line),
    });

    const tokenCall = mach.calls[0];
    assert.equal(tokenCall.method, "POST");
    assert.equal(tokenCall.url, "https://api.mach.ai/v1/auth/token");
    assert.equal(tokenCall.authorization, `Bearer ${API_KEY}`);
    assert.ok(mach.calls.slice(1).every((call) => call.authorization === `Bearer ${ACCESS_TOKEN}`));
    assert.equal(lines.join("\n").includes(API_KEY), false);
    assert.equal(lines.join("\n").includes(ACCESS_TOKEN), false);
  });

  it("upserts Lockstep plus the ten TA methods and hides thin coins", async () => {
    const mach = mockMach();
    const result = await setupMach({
      db: asMach(),
      apiKey: API_KEY,
      fetchImpl: mach.fetchImpl,
      log: () => undefined,
    });

    const methodRows = await db.select().from(methods);
    assert.equal(methodRows.length, METHOD_CATALOGUE.length);
    const lockstep = methodRows.find((row) => row.id === LOCKSTEP_METHOD_ID);
    assert.equal(lockstep?.machFlowId, LOCKSTEP_FLOW_ID);
    assert.equal(lockstep?.subscriptionModel, "shared");
    for (const method of TA_METHODS) {
      const row = methodRows.find((item) => item.id === method.id);
      assert.equal(row?.machFlowId, method.flowId);
      assert.equal(row?.subscriptionModel, "per_strategy");
      assert.equal(row?.visible, true);
      assert.ok(row?.description);
      assert.equal(row?.description?.includes("Mach"), false);
    }

    const coins = await db.select().from(methodCoins);
    assert.equal(coins.length, 50 * METHOD_CATALOGUE.length);
    assert.equal(coins.filter((coin) => coin.visible).length, 23 * METHOD_CATALOGUE.length);
    assert.ok(coins.every((coin) => coin.venue === "binance"));
    assert.equal(result.visibleCoins, 23);

    const subscriptions = await db.select().from(methodSubscriptions);
    assert.equal(subscriptions.length, 55);
    assert.equal(
      subscriptions.filter((row) => row.externalRef.startsWith("lockstep/")).length,
      5,
    );
    assert.equal(
      subscriptions.filter((row) => row.externalRef === "rsi/group-1").length,
      1,
    );
    const rsi = subscriptions.find((row) => row.externalRef === "rsi/group-1");
    assert.equal(rsi?.settings.stake, 1000);
    assert.equal(rsi?.settings.sides, "both");
    const agreement = subscriptions.find((row) => row.externalRef === "agreement/group-1");
    assert.equal(agreement?.settings.agree, 3);
    assert.equal(agreement?.settings.stake, 1000);
    assert.equal(agreement?.settings.sides, "both");
  });

  it("looks up each group by externalRef and creates only missing subscriptions", async () => {
    const first = mockMach();
    const created = await setupMach({
      db: asMach(),
      apiKey: API_KEY,
      fetchImpl: first.fetchImpl,
      log: () => undefined,
    });
    assert.equal(created.subscriptions.every((row) => row.created), true);
    assert.equal(created.subscriptions.length, 55);
    assert.equal(
      first.calls.filter((call) => call.method === "POST" && call.url.includes("/subscriptions")).length,
      55,
    );

    const second = mockMach({
      existing: Object.fromEntries(
        created.subscriptions.map((row) => [row.externalRef, row.subscriptionId]),
      ),
    });
    const again = await setupMach({
      db: asMach(),
      apiKey: API_KEY,
      fetchImpl: second.fetchImpl,
      log: () => undefined,
    });

    assert.equal(again.subscriptions.every((row) => row.created === false), true);
    assert.deepEqual(
      again.subscriptions.map((row) => row.subscriptionId),
      created.subscriptions.map((row) => row.subscriptionId),
    );
    assert.equal(
      second.calls.filter((call) => call.method === "GET" && call.url.includes("externalRef=")).length,
      55,
    );
    assert.equal(
      second.calls.filter((call) => call.method === "POST" && call.url.includes("/subscriptions")).length,
      0,
    );
    assert.equal((await db.select().from(methodSubscriptions)).length, 55);
    assert.equal((await db.select().from(methodCoins)).length, 50 * METHOD_CATALOGUE.length);
  });

  it("sends only the three test webhooks and creates no subscriptions", async () => {
    const mach = mockMach();
    const results = await sendMachTestWebhooks({
      apiKey: API_KEY,
      fetchImpl: mach.fetchImpl,
      log: () => undefined,
    });
    assert.deepEqual(
      results.map((row) => [row.type, row.standardversion, row.status]),
      [
        ["trade.opened", 2, 200],
        ["trade.closed", 2, 200],
        ["signal.changed", 1, 200],
      ],
    );
    assert.equal(
      mach.calls.filter((call) => call.url.includes("/v1/webhook/test")).length,
      3,
    );
    assert.equal(
      mach.calls.filter((call) => call.url.includes("/subscriptions")).length,
      0,
    );
    assert.equal((await db.select().from(methodSubscriptions)).length, 0);
  });
});
