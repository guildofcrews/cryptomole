import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatEntryReasons,
  formatExitReason,
  formatFeeRate,
  formatTradeSide,
  plainEntryReason,
  formatPctPnl,
  formatUsdPnl,
  pnlTone,
} from "./format";

describe("$1,000-per-trade P&L formatting", () => {
  it("turns net 0.000525 into +$0.52 and colours wins, losses, and flats", () => {
    assert.equal(formatUsdPnl(0.000525), "+$0.52");
    assert.equal(formatUsdPnl(-0.000525), "-$0.52");
    assert.equal(formatUsdPnl(0), "$0.00");
    assert.equal(formatUsdPnl(0.001), "+$1.00");
    assert.equal(pnlTone(0.000525), "win");
    assert.equal(pnlTone(-0.000525), "loss");
    assert.equal(pnlTone(0), "flat");
    assert.match(formatPctPnl(0.000525), /^\+0\.0525%$/);
  });

  it("describes fees and exit reasons in plain English", () => {
    assert.equal(formatFeeRate(0.001), "After fees (0.10% per side)");
    assert.equal(formatExitReason("target"), "target");
    assert.equal(formatExitReason("stop"), "stop");
    assert.equal(formatExitReason("time"), "end of day");
    assert.equal(formatExitReason("rule"), "rule");
    assert.equal(formatExitReason("halt"), "trading halted");
  });

  it("labels shorts as mock shorts and rewrites simple entry reasons", () => {
    assert.equal(formatTradeSide("short"), "Mock short");
    assert.equal(formatTradeSide("long"), "Long");
    assert.equal(
      plainEntryReason("RSI(14) turned up through 30: 28.1 to 31.4 on the 1h close"),
      "RSI turned up through 30 (28.1 to 31.4) on the 1-hour close",
    );
    assert.equal(
      formatEntryReasons(["a close above the 20-hour high on 2x average volume"]),
      "a close above the 20-hour high on 2x average volume",
    );
  });
});
