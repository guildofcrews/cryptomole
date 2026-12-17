import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { MACH_WEBHOOK_TOLERANCE_SECONDS } from "./constants";
import { verifyMachWebhook } from "./verify";

const secret = `whsec_${Buffer.from("unit-test-key").toString("base64")}`;
const now = 1_700_000_000_000;
const body = '{"id":"evt_1"}';
const id = "evt_1";

function sign(timestamp: number, raw = body, key = secret): string {
  const rawKey = Buffer.from(key.replace(/^whsec_/, ""), "base64");
  const digest = createHmac("sha256", rawKey).update(`${id}.${timestamp}.${raw}`).digest("base64");
  return `v1,${digest}`;
}

function headers(timestamp: number, signature: string | null): Headers {
  const value = new Headers({
    "webhook-id": id,
    "webhook-timestamp": String(timestamp),
  });
  if (signature) value.set("webhook-signature", signature);
  return value;
}

describe("verifyMachWebhook", () => {
  it("accepts a fresh signature and one exactly 5 minutes old", () => {
    const timestamp = Math.floor(now / 1000);
    assert.equal(verifyMachWebhook(body, headers(timestamp, sign(timestamp)), secret, now), true);

    const edge = timestamp - MACH_WEBHOOK_TOLERANCE_SECONDS;
    assert.equal(verifyMachWebhook(body, headers(edge, sign(edge)), secret, now), true);
  });

  it("rejects a tampered body, a stale or future timestamp, and a bad secret", () => {
    const timestamp = Math.floor(now / 1000);
    assert.equal(verifyMachWebhook(`${body} `, headers(timestamp, sign(timestamp)), secret, now), false);

    const stale = timestamp - MACH_WEBHOOK_TOLERANCE_SECONDS - 1;
    assert.equal(verifyMachWebhook(body, headers(stale, sign(stale)), secret, now), false);

    const future = timestamp + MACH_WEBHOOK_TOLERANCE_SECONDS + 1;
    assert.equal(verifyMachWebhook(body, headers(future, sign(future)), secret, now), false);

    assert.equal(verifyMachWebhook(body, headers(timestamp, null), secret, now), false);
    assert.equal(verifyMachWebhook(body, headers(timestamp, sign(timestamp)), "", now), false);
    assert.equal(
      verifyMachWebhook(body, headers(timestamp, sign(timestamp, body, "whsec_wrong-secret")), secret, now),
      false,
    );
  });

  it("accepts either v1 signature while a secret is rotating", () => {
    const timestamp = Math.floor(now / 1000);
    const good = sign(timestamp);
    const rotated = `v1,${Buffer.from("nope").toString("base64")} ${good}`;
    assert.equal(verifyMachWebhook(body, headers(timestamp, rotated), secret, now), true);
    assert.equal(verifyMachWebhook(body, headers(timestamp, "v1,bm90LXZhbGlk"), secret, now), false);
  });

  it("rejects a non-numeric timestamp", () => {
    const value = new Headers({
      "webhook-id": id,
      "webhook-timestamp": "not-a-time",
      "webhook-signature": "v1,aaaa",
    });
    assert.equal(verifyMachWebhook(body, value, secret, now), false);
  });
});
