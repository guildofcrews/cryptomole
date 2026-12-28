import { tryGetTradingDb } from "@/lib/trading/db";
import { listVisibleMethods } from "@/lib/trading/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = tryGetTradingDb();
  if (!db) {
    return Response.json({ methods: [] });
  }
  try {
    const methods = await listVisibleMethods(db);
    return Response.json({ methods });
  } catch (error) {
    console.error("[methods] failed to list methods", error instanceof Error ? error.message : error);
    return Response.json({ methods: [] });
  }
}
