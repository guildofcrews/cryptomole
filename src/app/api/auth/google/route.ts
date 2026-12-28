import { NextResponse } from "next/server";
import { OAUTH_COOKIE } from "@/lib/auth/constants";
import { sessionCookieOptions } from "@/lib/auth/cookies";
import {
  googleAuthorizeUrl,
  googleCredentials,
  newOAuthState,
  requestOrigin,
  safeReturnTo,
  signOAuthState,
} from "@/lib/auth/oauth";
import { sessionSecret } from "@/lib/auth/session";
import { OAUTH_TTL_SECONDS } from "@/lib/auth/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = requestOrigin(request);
  const credentials = googleCredentials();
  const secret = sessionSecret();
  const params = new URL(request.url).searchParams;
  const returnTo = safeReturnTo(params.get("next") ?? params.get("returnTo"));

  if (!credentials || !secret) {
    const fallback = new URL("/mock-trading", origin);
    fallback.searchParams.set("signin", "unavailable");
    return NextResponse.redirect(fallback);
  }

  const state = newOAuthState();
  const redirectUri = `${origin}/api/auth/callback`;
  const response = NextResponse.redirect(
    googleAuthorizeUrl({
      clientId: credentials.clientId,
      redirectUri,
      state,
    }),
  );
  response.cookies.set(
    OAUTH_COOKIE,
    signOAuthState({ state, returnTo }, secret),
    sessionCookieOptions(OAUTH_TTL_SECONDS),
  );
  return response;
}
