import { requireUser } from "@/lib/auth/current-user";
import { stopStrategy } from "@/lib/trading/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Strategy not found" }, { status: 404 });
  }
  const result = await stopStrategy(auth.db, auth.user.id, id);
  if (!result.ok) {
    return Response.json({ error: result.error.error }, { status: result.error.status });
  }
  return Response.json({ strategy: result.value });
}
