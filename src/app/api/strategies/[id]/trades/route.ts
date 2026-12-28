import { requireUser } from "@/lib/auth/current-user";
import {
  decodeTradeCursor,
  getOwnedStrategy,
  listClosedStrategyTrades,
} from "@/lib/trading/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Strategy not found" }, { status: 404 });
  }
  const strategy = await getOwnedStrategy(auth.db, auth.user.id, id);
  if (!strategy) {
    return Response.json({ error: "Strategy not found" }, { status: 404 });
  }
  const cursor = decodeTradeCursor(new URL(request.url).searchParams.get("cursor"));
  const page = await listClosedStrategyTrades(auth.db, strategy.id, cursor);
  return Response.json(page);
}
