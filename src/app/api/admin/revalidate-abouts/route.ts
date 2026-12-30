import { revalidatePath, revalidateTag } from "next/cache";
import { METHOD_ABOUT_CACHE_TAG } from "@/lib/mach/about";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type RevalidateAboutsDeps = {
  cronSecret: string;
  revalidateAbouts?: () => void;
};

export async function handleRevalidateAbouts(
  request: Request,
  deps: RevalidateAboutsDeps,
): Promise<Response> {
  const secret = deps.cronSecret.trim();
  const header = request.headers.get("authorization");
  if (!secret || header !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    if (deps.revalidateAbouts) {
      deps.revalidateAbouts();
    } else {
      revalidateTag(METHOD_ABOUT_CACHE_TAG, { expire: 0 });
      revalidatePath("/mock-trading");
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error(
      "[method-about] revalidate failed",
      error instanceof Error ? error.message : error,
    );
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleRevalidateAbouts(request, {
    cronSecret: process.env.CRON_SECRET ?? "",
  });
}
