import { NextRequest, NextResponse } from "next/server";
import { countTodayPostsOutsideSlugs, getFeedPosts } from "@/lib/queries";

export const dynamic = "force-dynamic";

function parseSlugs(raw: string | null): string[] | undefined {
  if (raw == null) return undefined;
  return [
    ...new Set(
      raw
        .split(",")
        .map((slug) => slug.trim())
        .filter(Boolean),
    ),
  ].slice(0, 100);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const scope = params.get("scope") === "mine" ? "mine" : "all";
  const slugs = parseSlugs(params.get("slugs"));
  const coin = params.get("coin")?.trim() || "";
  const rawSource = params.get("source")?.trim() || "all";
  const sourceType = rawSource === "mole" ? "inbox" : rawSource;
  const limit = Number(params.get("limit") ?? "20");
  const offset = Number(params.get("offset") ?? "0");

  let querySlugs: string[] | undefined;
  if (coin && coin !== "all") {
    querySlugs = [coin];
  } else if (scope === "mine") {
    querySlugs = slugs ?? [];
  }

  const [{ posts, total }, otherToday] = await Promise.all([
    getFeedPosts({
      slugs: querySlugs,
      sourceType,
      limit: Number.isFinite(limit) ? limit : 20,
      offset: Number.isFinite(offset) ? offset : 0,
    }),
    scope === "mine" ? countTodayPostsOutsideSlugs(slugs ?? []) : Promise.resolve(0),
  ]);

  return NextResponse.json(
    {
      posts: posts.map((post) => ({
        ...post,
        publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
      })),
      total,
      otherToday,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    },
  );
}
