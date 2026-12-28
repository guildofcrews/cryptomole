import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatExitReason,
  formatFeeRate,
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
});
