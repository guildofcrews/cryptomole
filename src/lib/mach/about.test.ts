import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseSafeMarkdown } from "../safe-markdown";
import {
  LOCKSTEP_FALLBACK_STEPS,
  METHOD_ABOUT_CACHE_KEY,
  METHOD_ABOUT_CACHE_TAG,
  METHOD_ABOUT_NEGATIVE_CACHE_SECONDS,
  METHOD_ABOUT_REVALIDATE_SECONDS,
  fallbackMethodAbout,
  loadMethodAbouts,
  parseFlowAbout,
} from "./about";
import {
  createMemoryAboutStore,
  loadMethodAboutsWithCache,
} from "./about-cache";
import { LOCKSTEP_FLOW_ID } from "./constants";
import { METHOD_CATALOGUE } from "./methods";

const API_KEY = "mach-test-api-key";
const ACCESS_TOKEN = "mach-test-access-token";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockAboutFetch(handler: (flowId: string) => Response): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url === "https://api.mach.ai/v1/auth/token" && method === "POST") {
      return jsonResponse(200, {
        accessToken: ACCESS_TOKEN,
        tokenType: "Bearer",
        expiresAt: "2099-01-01T00:00:00Z",
      });
    }
    const match = /\/v1\/flows\/([^/]+)\/about$/.exec(new URL(url).pathname);
    if (match && method === "GET") return handler(match[1]);
    return jsonResponse(404, { error: "not found" });
  };
}

describe("method about fetch and fallback", () => {
  it("falls back on 404 so current copy stays in place", async () => {
    const abouts = await loadMethodAbouts({
      apiKey: API_KEY,
      fetchImpl: mockAboutFetch(() => jsonResponse(404, { error: "missing" })),
    });
    const lockstep = abouts.lockstep;
    assert.equal(lockstep.live, false);
    assert.equal(lockstep.summary, fallbackMethodAbout("lockstep").summary);
    assert.deepEqual(lockstep.steps, LOCKSTEP_FALLBACK_STEPS);
    assert.equal(lockstep.details, null);
    assert.deepEqual(lockstep.limits, []);
  });

  it("falls back when about is null", async () => {
    const abouts = await loadMethodAbouts({
      apiKey: API_KEY,
      fetchImpl: mockAboutFetch((flowId) =>
        jsonResponse(200, { flowId, title: "lockstep", about: null, updatedAt: null }),
      ),
    });
    assert.equal(abouts.lockstep.live, false);
    assert.equal(abouts.rsi.summary, fallbackMethodAbout("rsi").summary);
    assert.deepEqual(abouts.lockstep.steps, LOCKSTEP_FALLBACK_STEPS);
  });

  it("uses a full about payload when the endpoint returns one", async () => {
    const payload = {
      flowId: LOCKSTEP_FLOW_ID,
      title: "lockstep",
      about: {
        summary: "Compares a coin with a basket of majors.",
        steps: [
          { title: "Compare", text: "Looks at the coin and the basket." },
          { title: "Diverge", text: "Opens a mock trade when they split." },
          { title: "Track", text: "Follows the mock trade to the close." },
        ],
        details: "## How it works\n\nWatches **1-minute** candles.\n\n- Basket of majors\n- Mock fills only",
        limits: ["Mock trades only: nothing is bought or sold."],
      },
      updatedAt: "2026-12-30T12:00:00Z",
    };
    const parsed = parseFlowAbout(payload);
    assert.equal(parsed?.live, true);
    assert.equal(parsed?.summary, "Compares a coin with a basket of majors.");
    assert.equal(parsed?.steps.length, 3);
    assert.deepEqual(parsed?.limits, ["Mock trades only: nothing is bought or sold."]);

    const abouts = await loadMethodAbouts({
      apiKey: API_KEY,
      fetchImpl: mockAboutFetch((flowId) =>
        jsonResponse(200, { ...payload, flowId }),
      ),
    });
    assert.equal(abouts.lockstep.live, true);
    assert.equal(abouts.lockstep.summary, payload.about.summary);
    assert.equal(abouts.rsi.details?.includes("How it works"), true);
  });

  it("keeps current copy when MACH_API_KEY is missing", async () => {
    const abouts = await loadMethodAbouts({ apiKey: "" });
    assert.equal(Object.keys(abouts).length, METHOD_CATALOGUE.length);
    assert.equal(abouts.lockstep.live, false);
    assert.deepEqual(abouts.lockstep.steps, LOCKSTEP_FALLBACK_STEPS);
  });

  it("fetches about for every registered method in parallel", async () => {
    const seen = new Set<string>();
    const abouts = await loadMethodAbouts({
      apiKey: API_KEY,
      fetchImpl: mockAboutFetch((flowId) => {
        seen.add(flowId);
        return jsonResponse(404, { error: "missing" });
      }),
    });
    assert.equal(seen.size, METHOD_CATALOGUE.length);
    for (const method of METHOD_CATALOGUE) {
      assert.equal(seen.has(method.flowId), true);
      assert.equal(abouts[method.id]?.live, false);
    }
  });

  it("does not cache fallbacks and does cache live abouts", async () => {
    const store = createMemoryAboutStore();
    const negativeUntil = new Map<string, number>();
    let fetches = 0;
    let live = false;
    const now = { value: 1_000 };

    async function load() {
      return loadMethodAboutsWithCache({
        now: () => now.value,
        store,
        negativeUntil,
        fetchLive: async (method) => {
          fetches += 1;
          if (!live) return null;
          return {
            summary: `${method.name} live summary`,
            steps: [
              { title: "One", text: "First live step." },
              { title: "Two", text: "Second live step." },
            ],
            details: "Live details",
            limits: ["Live limit"],
            live: true,
          };
        },
      });
    }

    const first = await load();
    assert.equal(first.lockstep.live, false);
    assert.equal(Object.keys(store.snapshot()).length, 0);
    const fetchesAfterFallback = fetches;

    now.value += 1_000;
    const duringNegativeCache = await load();
    assert.equal(duringNegativeCache.lockstep.live, false);
    assert.equal(fetches, fetchesAfterFallback);

    now.value += METHOD_ABOUT_NEGATIVE_CACHE_SECONDS * 1000;
    live = true;
    const second = await load();
    assert.equal(second.lockstep.live, true);
    assert.equal(second.lockstep.summary, "Lockstep live summary");
    assert.equal(store.snapshot().lockstep?.live, true);
    const fetchesAfterLive = fetches;

    live = false;
    const third = await load();
    assert.equal(third.lockstep.live, true);
    assert.equal(third.lockstep.summary, "Lockstep live summary");
    assert.equal(fetches, fetchesAfterLive);
  });

  it("uses a five-minute live cache key and tag", () => {
    assert.equal(METHOD_ABOUT_REVALIDATE_SECONDS, 300);
    assert.equal(METHOD_ABOUT_NEGATIVE_CACHE_SECONDS, 60);
    assert.equal(METHOD_ABOUT_CACHE_KEY, "method-abouts-v2");
    assert.equal(METHOD_ABOUT_CACHE_TAG, "method-abouts");
    const source = readFileSync(join(process.cwd(), "src/lib/mach/about-cache.ts"), "utf8");
    assert.match(source, /METHOD_ABOUT_CACHE_KEY/);
    assert.match(source, /METHOD_ABOUT_CACHE_TAG/);
    assert.match(source, /METHOD_ABOUT_REVALIDATE_SECONDS/);
    assert.doesNotMatch(source, /method-abouts-v1/);
  });

  it("strips raw HTML and images from details markdown", () => {
    const blocks = parseSafeMarkdown(
      "## How it works\n\nHello <script>alert(1)</script> **world**\n\n![x](https://evil.test/x.png)\n\n- one\n- two",
    );
    assert.equal(blocks[0]?.type, "heading");
    assert.equal(JSON.stringify(blocks).includes("<script>"), false);
    assert.equal(JSON.stringify(blocks).includes("evil.test"), false);
    assert.equal(blocks.some((block) => block.type === "list"), true);
  });
});
