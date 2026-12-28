import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { DEFAULT_RETURN_TO, OAUTH_TTL_SECONDS } from "./constants";

export type OAuthStatePayload = {
  state: string;
  returnTo: string;
  exp: number;
};

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
};

export function googleCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function safeReturnTo(value: string | null | undefined): string {
  if (!value) return DEFAULT_RETURN_TO;
  if (!value.startsWith("/")) return DEFAULT_RETURN_TO;
  if (value.startsWith("//") || value.includes("\\") || value.includes("://")) {
    return DEFAULT_RETURN_TO;
  }
  return value;
}

export function newOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string | null {
  try {
    return Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function signOAuthState(
  payload: Omit<OAuthStatePayload, "exp">,
  secret: string,
  nowMs = Date.now(),
): string {
  const body: OAuthStatePayload = {
    ...payload,
    returnTo: safeReturnTo(payload.returnTo),
    exp: Math.floor(nowMs / 1000) + OAUTH_TTL_SECONDS,
  };
  const encoded = encode(JSON.stringify(body));
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyOAuthState(
  token: string | undefined | null,
  secret: string | null | undefined,
  nowMs = Date.now(),
): OAuthStatePayload | null {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;
  if (!safeEqual(signature, sign(encoded, secret))) return null;
  const json = decode(encoded);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as Partial<OAuthStatePayload>;
    if (typeof parsed.state !== "string" || parsed.state.length === 0) return null;
    if (typeof parsed.exp !== "number" || parsed.exp * 1000 <= nowMs) return null;
    return {
      state: parsed.state,
      returnTo: safeReturnTo(parsed.returnTo),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const host = forwardedHost?.split(",")[0]?.trim() || url.host;
  const proto = forwardedProto?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function googleAuthorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", opts.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", opts.state);
  url.searchParams.set("access_type", "online");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCode(opts: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error("Google token exchange failed");
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token exchange failed");
  return json.access_token;
}

export async function fetchGoogleProfile(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleProfile> {
  const response = await fetchImpl("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error("Google userinfo failed");
  const json = (await response.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };
  if (!json.sub || !json.email) throw new Error("Google userinfo incomplete");
  return {
    sub: json.sub,
    email: json.email,
    name: json.name ?? null,
    picture: json.picture ?? null,
  };
}
