import { NextResponse } from "next/server";
import { OAUTH_COOKIE, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/auth/constants";
import { clearCookieOptions, sessionCookieOptions } from "@/lib/auth/cookies";
import {
  exchangeGoogleCode,
  fetchGoogleProfile,
  googleCredentials,
  requestOrigin,
  verifyOAuthState,
} from "@/lib/auth/oauth";
import { readCookie } from "@/lib/auth/current-user";
import { sessionSecret, signSession } from "@/lib/auth/session";
import { tryGetTradingDb } from "@/lib/trading/db";
import { upsertGoogleUser } from "@/lib/trading/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failRedirect(origin: string, reason: string) {
  const url = new URL("/mock-trading", origin);
  url.searchParams.set("signin", reason);
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_COOKIE, "", clearCookieOptions());
  return response;
}

export async function GET(request: Request) {
  const origin = requestOrigin(request);
  const url = new URL(request.url);
  const credentials = googleCredentials();
  const secret = sessionSecret();
  const db = tryGetTradingDb();

  if (!credentials || !secret || !db) {
    return failRedirect(origin, "unavailable");
  }

  const error = url.searchParams.get("error");
  if (error) return failRedirect(origin, "denied");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stored = verifyOAuthState(readCookie(request, OAUTH_COOKIE), secret);
  if (!code || !state || !stored || stored.state !== state) {
    return failRedirect(origin, "invalid");
  }

  try {
    const accessToken = await exchangeGoogleCode({
      code,
      clientId: credentials.clientId,
      clientSecret: credentials.clientSecret,
      redirectUri: `${origin}/api/auth/callback`,
    });
    const profile = await fetchGoogleProfile(accessToken);
    const user = await upsertGoogleUser(db, profile);
    if (!user) return failRedirect(origin, "unavailable");

    const response = NextResponse.redirect(new URL(stored.returnTo, origin));
    response.cookies.set(OAUTH_COOKIE, "", clearCookieOptions());
    response.cookies.set(
      SESSION_COOKIE,
      signSession(user.id, secret),
      sessionCookieOptions(SESSION_TTL_SECONDS),
    );
    return response;
  } catch (err) {
    console.error("[auth] Google callback failed", err instanceof Error ? err.message : err);
    return failRedirect(origin, "unavailable");
  }
}
