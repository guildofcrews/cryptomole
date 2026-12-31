import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  rankPopularMethods,
  rankResultMethods,
  visibleMethodIds,
} from "./method-ranks";

const catalogue = [
  { id: "lockstep", name: "Lockstep", followerCount: 0, return30d: null },
  { id: "ema-trend", name: "EMA trend", followerCount: 0, return30d: null },
  { id: "rsi", name: "RSI", followerCount: 0, return30d: null },
  { id: "bollinger", name: "Bollinger", followerCount: 0, return30d: null },
  { id: "vwap", name: "VWAP", followerCount: 0, return30d: null },
  { id: "volume-breakout", name: "Volume breakout", followerCount: 0, return30d: null },
  { id: "support-resistance", name: "Support/resistance", followerCount: 0, return30d: null },
];

describe("method picker ranks", () => {
  it("falls back to catalogue order when nobody follows a method yet", () => {
    assert.deepEqual(rankPopularMethods(catalogue).slice(0, 3), [
      "lockstep",
      "ema-trend",
      "rsi",
    ]);
  });

  it("ranks most popular by active strategy count", () => {
    const ranked = rankPopularMethods([
      { id: "lockstep", followerCount: 1, return30d: null },
      { id: "rsi", followerCount: 4, return30d: null },
      { id: "bollinger", followerCount: 2, return30d: null },
    ]);
    assert.deepEqual(ranked, ["rsi", "bollinger", "lockstep"]);
  });

  it("ranks top results by 30-day mock return and leaves methods with no trades last", () => {
    const ranked = rankResultMethods([
      { id: "lockstep", followerCount: 9, return30d: -0.02 },
      { id: "rsi", followerCount: 1, return30d: 0.04 },
      { id: "bollinger", followerCount: 3, return30d: null },
      { id: "ema-trend", followerCount: 0, return30d: 0.01 },
    ]);
    assert.deepEqual(ranked, ["rsi", "ema-trend", "lockstep", "bollinger"]);
  });

  it("pins the selected method first when it is outside the current six", () => {
    const visible = visibleMethodIds({
      methods: catalogue,
      view: "popular",
      query: "",
      selectedId: "support-resistance",
      expanded: false,
    });
    assert.equal(visible[0], "support-resistance");
    assert.equal(visible.length, 7);
    assert.deepEqual(visible.slice(1), [
      "lockstep",
      "ema-trend",
      "rsi",
      "bollinger",
      "vwap",
      "volume-breakout",
    ]);
  });

  it("filters by method name", () => {
    const visible = visibleMethodIds({
      methods: catalogue,
      view: "popular",
      query: "rsi",
      selectedId: "lockstep",
      expanded: false,
    });
    assert.deepEqual(visible, ["rsi"]);
  });
});
