import { and, eq, isNull } from "drizzle-orm";
import { methods, strategies, strategyCoins } from "@/db/schema";
import type { TradingDatabase } from "./db";
import {
  countActiveStrategies,
  getOwnedStrategy,
  serializeStrategy,
  visibleCoinSlugs,
  type StrategyView,
} from "./queries";
import {
  assertActiveCap,
  assertDeleteStopped,
  assertVisibleCoins,
  isValidationError,
  normalizeCoinSlugs,
  normalizeStrategyName,
  type ValidationError,
} from "./validate";

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: ValidationError | { status: 404; error: string } };

function fail(error: ValidationError | { status: 404; error: string }): ServiceResult<never> {
  return { ok: false, error };
}

export async function createStrategy(
  db: TradingDatabase,
  userId: string,
  input: { methodId?: unknown; name?: unknown; coins?: unknown },
  now = new Date(),
): Promise<ServiceResult<StrategyView>> {
  if (typeof input.methodId !== "string" || !input.methodId.trim()) {
    return fail({ status: 400, error: "Method is required" });
  }
  const methodId = input.methodId.trim();
  const name = normalizeStrategyName(input.name);
  if (isValidationError(name)) return fail(name);
  const coins = normalizeCoinSlugs(input.coins);
  if (isValidationError(coins)) return fail(coins);

  const method = await db
    .select()
    .from(methods)
    .where(and(eq(methods.id, methodId), eq(methods.visible, true)))
    .limit(1);
  if (!method[0]) return fail({ status: 400, error: "Method is not available" });

  const visible = await visibleCoinSlugs(db, methodId);
  const hidden = assertVisibleCoins(coins, visible);
  if (hidden) return fail(hidden);

  const cap = assertActiveCap(await countActiveStrategies(db, userId));
  if (cap) return fail(cap);

  const inserted = await db
    .insert(strategies)
    .values({
      userId,
      methodId,
      name,
      status: "active",
      createdAt: now,
    })
    .returning();
  const strategy = inserted[0];
  if (!strategy) return fail({ status: 400, error: "Could not start strategy" });

  await db.insert(strategyCoins).values(
    coins.map((slug) => ({
      strategyId: strategy.id,
      slug,
      addedAt: now,
    })),
  );

  return { ok: true, value: await serializeStrategy(db, strategy) };
}

export async function updateStrategy(
  db: TradingDatabase,
  userId: string,
  strategyId: string,
  input: { name?: unknown; coins?: unknown },
  now = new Date(),
): Promise<ServiceResult<StrategyView>> {
  const strategy = await getOwnedStrategy(db, userId, strategyId);
  if (!strategy) return fail({ status: 404, error: "Strategy not found" });
  if (strategy.status !== "active") {
    return fail({ status: 400, error: "Stopped strategies cannot be edited" });
  }

  if (input.name !== undefined) {
    const name = normalizeStrategyName(input.name);
    if (isValidationError(name)) return fail(name);
    await db.update(strategies).set({ name }).where(eq(strategies.id, strategy.id));
  }

  if (input.coins !== undefined) {
    const coins = normalizeCoinSlugs(input.coins);
    if (isValidationError(coins)) return fail(coins);
    const visible = await visibleCoinSlugs(db, strategy.methodId);
    const hidden = assertVisibleCoins(coins, visible);
    if (hidden) return fail(hidden);

    const current = await db
      .select()
      .from(strategyCoins)
      .where(and(eq(strategyCoins.strategyId, strategy.id), isNull(strategyCoins.removedAt)));
    const currentSlugs = new Set(current.map((row) => row.slug));
    const nextSlugs = new Set(coins);

    for (const row of current) {
      if (!nextSlugs.has(row.slug)) {
        await db
          .update(strategyCoins)
          .set({ removedAt: now })
          .where(eq(strategyCoins.id, row.id));
      }
    }
    const added = coins.filter((slug) => !currentSlugs.has(slug));
    if (added.length > 0) {
      await db.insert(strategyCoins).values(
        added.map((slug) => ({
          strategyId: strategy.id,
          slug,
          addedAt: now,
        })),
      );
    }
  }

  const updated = await getOwnedStrategy(db, userId, strategyId);
  if (!updated) return fail({ status: 404, error: "Strategy not found" });
  return { ok: true, value: await serializeStrategy(db, updated) };
}

export async function stopStrategy(
  db: TradingDatabase,
  userId: string,
  strategyId: string,
  now = new Date(),
): Promise<ServiceResult<StrategyView>> {
  const strategy = await getOwnedStrategy(db, userId, strategyId);
  if (!strategy) return fail({ status: 404, error: "Strategy not found" });
  if (strategy.status === "stopped") {
    return { ok: true, value: await serializeStrategy(db, strategy) };
  }

  const updated = await db
    .update(strategies)
    .set({ status: "stopped", stoppedAt: now })
    .where(eq(strategies.id, strategy.id))
    .returning();
  const row = updated[0] ?? { ...strategy, status: "stopped", stoppedAt: now };
  return { ok: true, value: await serializeStrategy(db, row) };
}

export async function deleteStrategy(
  db: TradingDatabase,
  userId: string,
  strategyId: string,
): Promise<ServiceResult<{ id: string }>> {
  const strategy = await getOwnedStrategy(db, userId, strategyId);
  if (!strategy) return fail({ status: 404, error: "Strategy not found" });
  const blocked = assertDeleteStopped(strategy.status);
  if (blocked) return fail(blocked);
  await db.delete(strategies).where(eq(strategies.id, strategy.id));
  return { ok: true, value: { id: strategy.id } };
}
