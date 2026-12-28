import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tradeBelongsToStrategy } from "./attribution";

const strategy = { methodId: "lockstep", stoppedAt: null as Date | null };
const added = new Date("2026-12-15T10:00:00Z");
const removed = new Date("2026-12-15T12:00:00Z");

function trade(overrides: Partial<Parameters<typeof tradeBelongsToStrategy>[0]> = {}) {
  return {
    status: "closed",
    slug: "solana",
    methodId: "lockstep",
    entryTime: new Date("2026-12-15T11:00:00Z"),
    ...overrides,
  };
}

describe("strategy-trade attribution", () => {
  it("includes trades opened while the coin was in the strategy", () => {
    assert.equal(
      tradeBelongsToStrategy(trade(), strategy, [
        { slug: "solana", addedAt: added, removedAt: null },
      ]),
      true,
    );
  });

  it("excludes trades opened before add, after remove, after stop, or voided", () => {
    const windows = [{ slug: "solana", addedAt: added, removedAt: removed }];
    assert.equal(
      tradeBelongsToStrategy(trade({ entryTime: new Date("2026-12-15T09:59:00Z") }), strategy, windows),
      false,
    );
    assert.equal(
      tradeBelongsToStrategy(trade({ entryTime: removed }), strategy, windows),
      false,
    );
    assert.equal(
      tradeBelongsToStrategy(
        trade({ entryTime: new Date("2026-12-15T11:30:00Z") }),
        { methodId: "lockstep", stoppedAt: new Date("2026-12-15T11:00:00Z") },
        windows,
      ),
      false,
    );
    assert.equal(tradeBelongsToStrategy(trade({ status: "voided" }), strategy, windows), false);
  });

  it("keeps a trade that opened inside the window even if the coin later left", () => {
    assert.equal(
      tradeBelongsToStrategy(
        trade({ status: "open", entryTime: new Date("2026-12-15T11:00:00Z") }),
        strategy,
        [{ slug: "solana", addedAt: added, removedAt: removed }],
      ),
      true,
    );
  });
});
