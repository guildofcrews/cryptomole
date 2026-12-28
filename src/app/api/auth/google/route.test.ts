import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { OAUTH_COOKIE } from "@/lib/auth/constants";
import { verifyOAuthState } from "@/lib/auth/oauth";
import { GET } from "./route";

const ORIGINAL_ENV = {
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function readCookie(response: Response, name: string): string | null {
  const header = response.headers.get("set-cookie");
  if (!header) return null;
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

describe("/api/auth/google", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("stores a safe relative next path in the OAuth cookie", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.SESSION_SECRET = "test-session-secret";

    const response = await GET(
      new Request(
        `http://localhost:3000/api/auth/google?next=${encodeURIComponent("/coins?q=btc")}`,
      ),
    );
    assert.equal(response.status, 307);
    assert.match(response.headers.get("location") ?? "", /accounts\.google\.com/);

    const token = readCookie(response, OAUTH_COOKIE);
    const parsed = verifyOAuthState(token, "test-session-secret");
    assert.equal(parsed?.returnTo, "/coins?q=btc");
  });

  it("falls back to mock trading for an unsafe next path", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.SESSION_SECRET = "test-session-secret";

    const response = await GET(
      new Request("http://localhost:3000/api/auth/google?next=https://evil.example"),
    );
    const token = readCookie(response, OAUTH_COOKIE);
    const parsed = verifyOAuthState(token, "test-session-secret");
    assert.equal(parsed?.returnTo, "/mock-trading");
  });

  it("still accepts the existing returnTo query parameter", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.SESSION_SECRET = "test-session-secret";

    const response = await GET(
      new Request("http://localhost:3000/api/auth/google?returnTo=/mock-trading"),
    );
    const token = readCookie(response, OAUTH_COOKIE);
    const parsed = verifyOAuthState(token, "test-session-secret");
    assert.equal(parsed?.returnTo, "/mock-trading");
  });
});
