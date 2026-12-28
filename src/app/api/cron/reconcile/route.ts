import { NextRequest } from "next/server";
import { getMachDb, type MachDatabase } from "@/lib/mach/db";
import { reconcileMach, type ReconcileResult } from "@/lib/mach/reconcile";
import type { MachFetch } from "@/lib/mach/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type ReconcileDeps = {
  cronSecret: string;
  apiKey: string;
  getDb: () => MachDatabase;
  fetchImpl?: MachFetch;
  now?: () => Date;
};

export async function handleReconcile(
  request: Request,
  deps: ReconcileDeps,
): Promise<Response> {
  const secret = deps.cronSecret.trim();
  const header = request.headers.get("authorization");
  if (!secret || header !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!deps.apiKey.trim()) {
    console.error("[mach-reconcile] MACH_API_KEY is not set");
    return Response.json({ error: "mach api key missing" }, { status: 500 });
  }

  try {
    const result: ReconcileResult = await reconcileMach({
      db: deps.getDb(),
      apiKey: deps.apiKey,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("[mach-reconcile] failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleReconcile(request, {
    cronSecret: process.env.CRON_SECRET ?? "",
    apiKey: process.env.MACH_API_KEY ?? "",
    getDb: getMachDb,
  });
}
