import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  currentRelativePath,
  googleSignInHref,
  headerDisplayName,
  headerInitial,
  headerShortName,
  parseHeaderUser,
  safeHeaderReturnTo,
} from "./header";

const user = {
  id: "user-1",
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: "https://example.com/ada.png",
};

describe("header auth helpers", () => {
  it("keeps relative next paths and rejects open redirects", () => {
    assert.equal(safeHeaderReturnTo("/coins"), "/coins");
    assert.equal(safeHeaderReturnTo("/coin/solana?tab=news"), "/coin/solana?tab=news");
    assert.equal(safeHeaderReturnTo("https://evil.example"), "/mock-trading");
    assert.equal(safeHeaderReturnTo("//evil.example"), "/mock-trading");
    assert.equal(safeHeaderReturnTo("/\\evil"), "/mock-trading");
    assert.equal(safeHeaderReturnTo(null), "/mock-trading");
  });

  it("builds a Google sign-in URL with the current relative path", () => {
    assert.equal(currentRelativePath("/coins", "?q=btc"), "/coins?q=btc");
    assert.equal(
      googleSignInHref("/coins?q=btc"),
      "/api/auth/google?next=%2Fcoins%3Fq%3Dbtc",
    );
    assert.equal(googleSignInHref("https://evil.example"), "/api/auth/google?next=%2Fmock-trading");
  });

  it("prefers a display name, then email, and truncates long labels", () => {
    assert.equal(headerDisplayName(user), "Ada Lovelace");
    assert.equal(headerDisplayName({ ...user, name: "  " }), "ada@example.com");
    assert.equal(headerShortName(user), "Ada Lovelace");
    assert.equal(headerShortName({ ...user, name: "Alexandria Catherine" }), "Alexandria Cath…");
    assert.equal(headerInitial({ ...user, name: null }), "A");
  });

  it("parses a public /api/me payload and ignores incomplete users", () => {
    assert.deepEqual(parseHeaderUser({ user }), user);
    assert.equal(parseHeaderUser({ error: "unauthorized" }), null);
    assert.equal(parseHeaderUser({ user: { id: "user-1" } }), null);
  });
});
