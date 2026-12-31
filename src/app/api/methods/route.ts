import { fallbackMethodAbout, fallbackMethodAbouts } from "@/lib/mach/about";
import { loadCachedMethodAbouts } from "@/lib/mach/about-cache";
import { tryGetTradingDb } from "@/lib/trading/db";
import type { MethodPickerStats } from "@/lib/trading/method-ranks";
import { listMethodPickerStats, listVisibleMethods } from "@/lib/trading/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = tryGetTradingDb();
  if (!db) {
    return Response.json({ methods: [] });
  }
  try {
    const [methods, abouts, stats] = await Promise.all([
      listVisibleMethods(db),
      loadCachedMethodAbouts().catch((error) => {
        console.error(
          "[methods] failed to load method about",
          error instanceof Error ? error.message : error,
        );
        return fallbackMethodAbouts();
      }),
      listMethodPickerStats(db).catch((error) => {
        console.error(
          "[methods] failed to load method picker stats",
          error instanceof Error ? error.message : error,
        );
        return {} as Record<string, MethodPickerStats>;
      }),
    ]);
    return Response.json({
      methods: methods.map((method) => ({
        ...method,
        about: abouts[method.id] ?? fallbackMethodAbout(method.id),
        followerCount: stats[method.id]?.followerCount ?? 0,
        return30d: stats[method.id]?.return30d ?? null,
      })),
    });
  } catch (error) {
    console.error("[methods] failed to list methods", error instanceof Error ? error.message : error);
    return Response.json({ methods: [] });
  }
}
