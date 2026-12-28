import { NextRequest } from "next/server";
import { receiveMachEvent } from "@/lib/mach/apply";
import { getMachDb, type MachDatabase } from "@/lib/mach/db";
import { verifyMachWebhook } from "@/lib/mach/verify";

export const runtime = "nodejs";

export type MachWebhookDeps = {
  secret: string;
  now?: () => number;
  getDb: () => MachDatabase;
};

export async function handleMachWebhook(
  request: Request,
  deps: MachWebhookDeps,
): Promise<Response> {
  const rawBody = await request.text();
  const nowMs = deps.now?.() ?? Date.now();
  if (!verifyMachWebhook(rawBody, request.headers, deps.secret, nowMs)) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    console.warn("[mach-webhook] ignored non-JSON body");
    return Response.json({ ok: true });
  }

  try {
    await receiveMachEvent(deps.getDb, parsed);
  } catch (error) {
    console.error("[mach-webhook] failed to apply event", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }

  return Response.json({ ok: true });
}

export async function POST(request: NextRequest) {
  return handleMachWebhook(request, {
    secret: process.env.MACH_WEBHOOK_SECRET ?? "",
    getDb: getMachDb,
  });
}
