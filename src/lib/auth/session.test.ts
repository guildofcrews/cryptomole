import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SESSION_TTL_SECONDS } from "./constants";
import { signSession, verifySession } from "./session";
import { safeReturnTo, signOAuthState, verifyOAuthState } from "./oauth";

const secret = "unit-test-session-secret";
const now = 1_700_000_000_000;
const userId = "11111111-1111-4111-8111-111111111111";

describe("session signing", () => {
  it("round-trips a signed session and rejects tampering, expiry, and a missing secret", () => {
    const token = signSession(userId, secret, now);
    assert.deepEqual(verifySession(token, secret, now), {
      uid: userId,
      exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS,
    });

    const [payload, signature] = token.split(".");
    assert.equal(verifySession(`${payload}x.${signature}`, secret, now), null);
    assert.equal(verifySession(token, "other-secret", now), null);
    assert.equal(verifySession(token, "", now), null);
    assert.equal(verifySession(token, secret, now + (SESSION_TTL_SECONDS + 1) * 1000), null);
  });
});

describe("oauth state", () => {
  it("keeps a safe relative return path and rejects open redirects", () => {
    assert.equal(safeReturnTo("/mock-trading/abc"), "/mock-trading/abc");
    assert.equal(safeReturnTo("https://evil.example"), "/mock-trading");
    assert.equal(safeReturnTo("//evil.example"), "/mock-trading");
    assert.equal(safeReturnTo("/\\evil"), "/mock-trading");

    const token = signOAuthState({ state: "abc", returnTo: "/coin/solana" }, secret, now);
    const parsed = verifyOAuthState(token, secret, now);
    assert.equal(parsed?.state, "abc");
    assert.equal(parsed?.returnTo, "/coin/solana");
    assert.equal(verifyOAuthState(token, secret, now + 11 * 60 * 1000), null);
  });
});
