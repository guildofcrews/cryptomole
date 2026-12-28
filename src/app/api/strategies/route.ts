import { requireUser } from "@/lib/auth/current-user";
import { listUserStrategies } from "@/lib/trading/queries";
import { createStrategy } from "@/lib/trading/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  try {
    const strategies = await listUserStrategies(auth.db, auth.user.id);
    return Response.json({ strategies });
  } catch (error) {
    console.error("[strategies] list failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  try {
    const result = await createStrategy(auth.db, auth.user.id, input);
    if (!result.ok) {
      return Response.json({ error: result.error.error }, { status: result.error.status });
    }
    return Response.json({ strategy: result.value }, { status: 201 });
  } catch (error) {
    console.error("[strategies] create failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
