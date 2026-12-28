import { eq } from "drizzle-orm";
import { users, type User } from "@/db/schema";
import { tryGetTradingDb, type TradingDatabase } from "@/lib/trading/db";
import { SESSION_COOKIE } from "./constants";
import { sessionSecret, verifySession } from "./session";

export type PublicUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
  };
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function getUserById(
  db: TradingDatabase,
  userId: string,
): Promise<User | null> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
}

export async function getCurrentUser(
  request: Request,
  db: TradingDatabase | null = tryGetTradingDb(),
): Promise<User | null> {
  const secret = sessionSecret();
  const session = verifySession(readCookie(request, SESSION_COOKIE), secret);
  if (!session || !db) return null;
  try {
    return await getUserById(db, session.uid);
  } catch (error) {
    console.error("[auth] failed to load user", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function requireUser(
  request: Request,
  db: TradingDatabase | null = tryGetTradingDb(),
): Promise<{ user: User; db: TradingDatabase } | Response> {
  const secret = sessionSecret();
  const session = verifySession(readCookie(request, SESSION_COOKIE), secret);
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!db) {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
  const user = await getCurrentUser(request, db);
  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return { user, db };
}
