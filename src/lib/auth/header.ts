import { DEFAULT_RETURN_TO } from "./constants";

export type HeaderUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export const AUTH_CHANGED_EVENT = "cm:auth";

export function notifyAuthChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

/** Keep post-login redirects on this site. Mirrors server `safeReturnTo`. */
export function safeHeaderReturnTo(value: string | null | undefined): string {
  if (!value) return DEFAULT_RETURN_TO;
  if (!value.startsWith("/")) return DEFAULT_RETURN_TO;
  if (value.startsWith("//") || value.includes("\\") || value.includes("://")) {
    return DEFAULT_RETURN_TO;
  }
  return value;
}

export function currentRelativePath(pathname: string, search = ""): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const query = !search ? "" : search.startsWith("?") ? search : `?${search}`;
  return `${path}${query}`;
}

export function googleSignInHref(nextPath: string | null | undefined): string {
  const next = safeHeaderReturnTo(nextPath);
  return `/api/auth/google?next=${encodeURIComponent(next)}`;
}

export function headerDisplayName(user: HeaderUser): string {
  const name = user.name?.trim();
  return name || user.email;
}

export function headerShortName(user: HeaderUser, maxLength = 16): string {
  const full = headerDisplayName(user);
  if (full.length <= maxLength) return full;
  return `${full.slice(0, Math.max(1, maxLength - 1))}…`;
}

export function headerInitial(user: HeaderUser): string {
  const source = headerDisplayName(user).trim();
  return (source.charAt(0) || "?").toUpperCase();
}

export function parseHeaderUser(payload: unknown): HeaderUser | null {
  if (!payload || typeof payload !== "object") return null;
  const user = (payload as { user?: unknown }).user;
  if (!user || typeof user !== "object") return null;
  const record = user as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (typeof record.email !== "string" || record.email.length === 0) return null;
  return {
    id: record.id,
    email: record.email,
    name: typeof record.name === "string" ? record.name : null,
    avatarUrl: typeof record.avatarUrl === "string" ? record.avatarUrl : null,
  };
}
