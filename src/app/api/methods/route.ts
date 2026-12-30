import { fallbackMethodAbout, fallbackMethodAbouts } from "@/lib/mach/about";
import { loadCachedMethodAbouts } from "@/lib/mach/about-cache";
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
    const [methods, abouts] = await Promise.all([
      listVisibleMethods(db),
      loadCachedMethodAbouts().catch((error) => {
        console.error(
          "[methods] failed to load method about",
          error instanceof Error ? error.message : error,
        );
        return fallbackMethodAbouts();
      }),
    ]);
    return Response.json({
      methods: methods.map((method) => ({
        ...method,
        about: abouts[method.id] ?? fallbackMethodAbout(method.id),
      })),
    });
  } catch (error) {
    console.error("[methods] failed to list methods", error instanceof Error ? error.message : error);
    return Response.json({ methods: [] });
  }
}
