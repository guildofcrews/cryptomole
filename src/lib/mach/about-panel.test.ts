import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aboutGlance, aboutTabs, parseDefItem, waitingForTradeCopy } from "./about-panel";
import type { MethodAbout } from "./about-view";

const rsiAbout: MethodAbout = {
  live: true,
  summary: "Buys when a coin bounces out of oversold and sells when it drops out of overbought, using the hourly RSI.",
  steps: [
    {
      title: "Measure",
      text: "Every 5 minutes, works out each coin's RSI: how strongly it has risen or fallen over the last 14 hours.",
    },
    {
      title: "Turn",
      text: "Goes long when RSI turns back up through 30 (oversold), and short when it turns back down through 70 (overbought).",
    },
    {
      title: "Exit",
      text: "Closes when RSI reaches 50, at a stop or target, or after 48 hours.",
    },
  ],
  details: `## How it works
Every 5 minutes the flow reads the last 500 hourly candles.

## Calculations
- **RSI** (relative strength index, 14 hours): compares the average hourly gain with the average hourly loss.
- **Result**: the price change from entry to exit, less a 0.1% fee on entry and again on exit.

## Decisions
- Long when RSI was below 30 at the last close and is 30 or more now.
- The stop is 1.5 ATR from the entry and the target 3 ATR. A trade still open after 48 hours closes at the current price.

## Settings
- **Coins**: up to 10 Binance spot symbols, such as BTCUSDT.
`,
  limits: ["Mock trades only: nothing is bought or sold."],
};

describe("method about panel mapping", () => {
  it("maps existing about headings onto the four how-it-works tabs", () => {
    const tabs = aboutTabs(rsiAbout);
    assert.deepEqual(
      tabs.map((tab) => tab.id),
      ["run", "calc", "dec", "set"],
    );
    assert.equal(tabs[0]?.blocks[0]?.type, "paragraph");
    assert.equal(tabs[1]?.blocks[0]?.type, "list");
  });

  it("reads glance tiles only from numbers already in the about", () => {
    const tiles = aboutGlance(rsiAbout, "rsi");
    assert.deepEqual(
      tiles.map((tile) => [tile.label, tile.value]),
      [
        ["Checks every", "5 min"],
        ["RSI window", "14 hours"],
        ["Go long", "RSI ↑ 30"],
        ["Go short", "RSI ↓ 70"],
        ["Exit", "RSI at 50"],
        ["Stop", "1.5 ATR"],
        ["Target", "3 ATR"],
        ["Time limit", "48 hours"],
        ["Fee", "0.1% a side"],
      ],
    );
  });

  it("omits glance tiles when the about has no key numbers", () => {
    assert.deepEqual(
      aboutGlance(
        {
          live: false,
          summary: "Follows a research method.",
          steps: [],
          details: null,
          limits: [],
        },
        "lockstep",
      ),
      [],
    );
  });

  it("parses calculation list items without inventing labels", () => {
    assert.deepEqual(parseDefItem("**RSI** (relative strength index, 14 hours): compares gains and losses."), {
      term: "RSI",
      tag: "relative strength index, 14 hours",
      text: "compares gains and losses.",
    });
  });

  it("keeps Lockstep waiting copy and uses a generic line for other methods", () => {
    assert.match(waitingForTradeCopy("lockstep"), /first divergence/);
    assert.equal(
      waitingForTradeCopy("bollinger"),
      "Waiting for the first signal. Trades will appear here as they open.",
    );
  });
});
