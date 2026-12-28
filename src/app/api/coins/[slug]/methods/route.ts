import { tryGetTradingDb } from "@/lib/trading/db";
import { coinMethodResults } from "@/lib/trading/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const db = tryGetTradingDb();
  if (!db) {
    return Response.json({ slug, methods: [] });
  }
  try {
    const methods = await coinMethodResults(db, slug);
    return Response.json({ slug, methods });
  } catch (error) {
    console.error(
      "[coin-methods] failed to load results",
      error instanceof Error ? error.message : error,
    );
    return Response.json({ slug, methods: [] });
  }
}
