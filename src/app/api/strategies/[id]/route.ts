import { requireUser } from "@/lib/auth/current-user";
import { getOwnedStrategy, serializeStrategy } from "@/lib/trading/queries";
import { deleteStrategy, updateStrategy } from "@/lib/trading/service";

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
  return Response.json({ strategy: await serializeStrategy(auth.db, strategy) });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Strategy not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const result = await updateStrategy(auth.db, auth.user.id, id, input);
  if (!result.ok) {
    return Response.json({ error: result.error.error }, { status: result.error.status });
  }
  return Response.json({ strategy: result.value });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "Strategy not found" }, { status: 404 });
  }
  const result = await deleteStrategy(auth.db, auth.user.id, id);
  if (!result.ok) {
    return Response.json({ error: result.error.error }, { status: result.error.status });
  }
  return Response.json({ ok: true, id: result.value.id });
}
