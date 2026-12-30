import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { splitSqlStatements } from "../../db/sql-statements";
import * as schema from "../../db/schema";
import { methodCoins, methods, trades, users } from "../../db/schema";
import type { TradingDatabase } from "./db";
import { listClosedStrategyTrades, listOpenStrategyTrades, listUserStrategies } from "./queries";
import { createStrategy, deleteStrategy, stopStrategy, updateStrategy } from "./service";
import {
  assertActiveCap,
  assertDeleteStopped,
  assertVisibleCoins,
  isValidationError,
  normalizeCoinSlugs,
} from "./validate";

let client: PGlite;
let db: PgliteDatabase<typeof schema>;

function asTrading(database: PgliteDatabase<typeof schema> = db): TradingDatabase {
  return database as unknown as TradingDatabase;
}

async function applyMigration(file: string) {
  const sqlText = readFileSync(join(process.cwd(), "drizzle", file), "utf8");
  for (const statement of splitSqlStatements(sqlText)) {
    await client.exec(statement);
  }
}

describe("strategy CRUD validation", () => {
  it("rejects hidden coins, more than 10 coins, a fourth active strategy, and deleting an active one", () => {
    const duplicate = normalizeCoinSlugs(["solana", "solana"]);
    const tooMany = normalizeCoinSlugs(Array.from({ length: 11 }, (_, i) => `coin-${i}`));
    assert.equal(isValidationError(duplicate) && duplicate.status, 400);
    assert.equal(isValidationError(tooMany) && tooMany.status, 400);
    assert.equal(assertVisibleCoins(["solana", "apecoin"], ["solana"])?.status, 400);
    assert.equal(assertActiveCap(3)?.status, 409);
    assert.equal(assertDeleteStopped("active")?.status, 409);
    assert.equal(assertDeleteStopped("stopped"), null);
  });
});

describe("mock trading migration and strategy service", () => {
  before(async () => {
    client = new PGlite();
    await applyMigration("0002_mach_receiver.sql");
    await applyMigration("0003_mock_trading_users.sql");
    await applyMigration("0003_mock_trading_users.sql");
    await applyMigration("0004_ta_methods.sql");
    db = drizzle(client, { schema });
  });

  beforeEach(async () => {
    await client.exec(
      "TRUNCATE strategy_coins, strategies, users, trades, method_coins, methods CASCADE",
    );
    await db.insert(methods).values({
      id: "lockstep",
      machFlowId: "flow-test",
      name: "Lockstep",
      description: "Research strategy",
      subscriptionModel: "shared",
      visible: true,
    });
    await db.insert(methodCoins).values([
      {
        methodId: "lockstep",
        slug: "solana",
        symbol: "SOLUSDT",
        venue: "binance",
        visible: true,
        status: "trading",
        liquidity: "liquid",
      },
      {
        methodId: "lockstep",
        slug: "uniswap",
        symbol: "UNIUSDT",
        venue: "binance",
        visible: true,
        status: "trading",
        liquidity: "liquid",
      },
      {
        methodId: "lockstep",
        slug: "apecoin",
        symbol: "APEUSDT",
        venue: "binance",
        visible: false,
        status: "trading",
        liquidity: "thin",
      },
    ]);
  });

  async function createUser() {
    const rows = await db
      .insert(users)
      .values({
        googleSub: `sub-${crypto.randomUUID()}`,
        email: "mole@example.com",
        name: "Mole",
      })
      .returning();
    return rows[0]!;
  }

  it("creates a strategy from visible coins and refuses a hidden coin", async () => {
    const user = await createUser();
    const created = await createStrategy(asTrading(), user.id, {
      methodId: "lockstep",
      name: "SOL watch",
      coins: ["solana"],
    });
    assert.equal(created.ok, true);

    const hidden = await createStrategy(asTrading(), user.id, {
      methodId: "lockstep",
      name: "Hidden",
      coins: ["apecoin"],
    });
    assert.equal(hidden.ok, false);
    if (!hidden.ok) assert.equal(hidden.error.status, 400);
  });

  it("caps a user at 3 active strategies and deletes only after stop", async () => {
    const user = await createUser();
    for (const name of ["One", "Two", "Three"]) {
      const created = await createStrategy(asTrading(), user.id, {
        methodId: "lockstep",
        name,
        coins: ["solana"],
      });
      assert.equal(created.ok, true);
    }
    const fourth = await createStrategy(asTrading(), user.id, {
      methodId: "lockstep",
      name: "Four",
      coins: ["solana"],
    });
    assert.equal(fourth.ok, false);
    if (!fourth.ok) assert.equal(fourth.error.status, 409);

    const listed = await listUserStrategies(asTrading(), user.id);
    const first = listed[0]!;
    const blocked = await deleteStrategy(asTrading(), user.id, first.id);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.error.status, 409);

    const stopped = await stopStrategy(asTrading(), user.id, first.id);
    assert.equal(stopped.ok, true);
    const deleted = await deleteStrategy(asTrading(), user.id, first.id);
    assert.equal(deleted.ok, true);
  });

  it("attributes trades by add/remove windows, stop time, and voided exclusion", async () => {
    const user = await createUser();
    const start = new Date("2026-12-15T10:00:00Z");
    const created = await createStrategy(
      asTrading(),
      user.id,
      { methodId: "lockstep", name: "Window", coins: ["solana"] },
      start,
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    await db.insert(trades).values([
      tradeRow("before", "2026-12-15T09:00:00Z", "closed", "0.001"),
      tradeRow("during", "2026-12-15T10:30:00Z", "closed", "0.000525"),
      tradeRow("open-during", "2026-12-15T10:45:00Z", "open", null),
      tradeRow("voided", "2026-12-15T10:50:00Z", "voided", "0.002"),
    ]);

    const removedAt = new Date("2026-12-15T11:00:00Z");
    const patched = await updateStrategy(
      asTrading(),
      user.id,
      created.value.id,
      { coins: ["uniswap"] },
      removedAt,
    );
    assert.equal(patched.ok, true);

    await db.insert(trades).values([
      tradeRow("after-remove", "2026-12-15T11:30:00Z", "closed", "0.003"),
      {
        ...tradeRow("uni-after", "2026-12-15T11:30:00Z", "closed", "0.004"),
        slug: "uniswap",
        symbol: "UNIUSDT",
        tradeId: "UNIUSDT-uni-after",
      },
    ]);

    const closed = await listClosedStrategyTrades(asTrading(), created.value.id, null);
    const open = await listOpenStrategyTrades(asTrading(), created.value.id);
    assert.deepEqual(
      closed.trades.map((row) => row.tradeId).sort(),
      ["SOLUSDT-during", "UNIUSDT-uni-after"].sort(),
    );
    assert.deepEqual(
      open.map((row) => row.tradeId),
      ["SOLUSDT-open-during"],
    );

    const stoppedAt = new Date("2026-12-15T12:00:00Z");
    await stopStrategy(asTrading(), user.id, created.value.id, stoppedAt);
    await db.insert(trades).values([
      {
        ...tradeRow("after-stop", "2026-12-15T12:30:00Z", "closed", "0.005"),
        slug: "uniswap",
        symbol: "UNIUSDT",
        tradeId: "UNIUSDT-after-stop",
      },
    ]);
    const afterStop = await listClosedStrategyTrades(asTrading(), created.value.id, null);
    assert.equal(
      afterStop.trades.some((row) => row.tradeId === "UNIUSDT-after-stop"),
      false,
    );
  });
});

function tradeRow(
  id: string,
  entryTime: string,
  status: string,
  net: string | null,
) {
  return {
    machSubscriptionId: 201,
    tradeId: `SOLUSDT-${id}`,
    methodId: "lockstep",
    slug: "solana",
    symbol: "SOLUSDT",
    venue: "binance",
    baseAsset: "SOL",
    quoteAsset: "USDT",
    side: "long",
    status,
    entryTime: new Date(entryTime),
    entryPrice: "55.45",
    exitTime: status === "closed" ? new Date(entryTime) : null,
    exitPrice: status === "closed" ? "55.59" : null,
    exitReason: status === "closed" ? "target" : null,
    net,
    result: net === null ? null : Number(net) > 0 ? "win" : Number(net) < 0 ? "loss" : "flat",
    feeRate: "0.001",
    holdMinutes: status === "closed" ? "7" : null,
    source: "webhook",
  };
}
