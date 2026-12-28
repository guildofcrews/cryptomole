"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Coin } from "@/db";
import type { PostWithCoin } from "@/lib/queries";
import { PostCard } from "@/components/PostCard";
import { CoinCard } from "@/components/CoinCard";

interface Subcategory {
  slug: string;
  name: string;
}

interface CategoryBrowserProps {
  categorySlug: string;
  subcategories: Subcategory[];
  posts: PostWithCoin[];
  coins: Coin[];
  coinSubcategorySlugs: Record<string, string[]>;
}

export function CategoryBrowser({
  categorySlug,
  subcategories,
  posts,
  coins,
  coinSubcategorySlugs,
}: CategoryBrowserProps) {
  const searchParams = useSearchParams();
  const activeSubcategory = searchParams.get("sub") ?? undefined;

  const visibleCoins = activeSubcategory
    ? coins.filter((coin) =>
        (coinSubcategorySlugs[coin.slug] ?? []).includes(activeSubcategory),
      )
    : coins;

  const visibleCoinSlugs = new Set(visibleCoins.map((coin) => coin.slug));
  const visiblePosts = activeSubcategory
    ? posts.filter((post) => visibleCoinSlugs.has(post.coin.slug))
    : posts;

  return (
    <>
      {subcategories.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          <Link
            href={`/category/${categorySlug}`}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
              !activeSubcategory
                ? "bg-gradient-to-r from-ui-primary to-purple-500 text-white"
                : "bg-white/[0.05] text-ui-muted hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            All
          </Link>
          {subcategories.map((sub) => (
            <Link
              key={sub.slug}
              href={`/category/${categorySlug}?sub=${sub.slug}`}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                activeSubcategory === sub.slug
                  ? "bg-gradient-to-r from-ui-primary to-purple-500 text-white"
                  : "bg-white/[0.05] text-ui-muted hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              {sub.name}
            </Link>
          ))}
        </div>
      )}

      {visibleCoins.length > 0 && (
        <div className="card p-5 mb-6">
          <h2 className="section-title mb-4">
            {visibleCoins.length} coin{visibleCoins.length !== 1 ? "s" : ""} in
            this category
          </h2>
          <div className="flex flex-wrap gap-2">
            {visibleCoins.map((coin) => (
              <CoinCard key={coin.id} coin={coin} variant="chip" />
            ))}
          </div>
        </div>
      )}

      <section>
        <h2 className="text-lg font-semibold text-white mb-4">Latest Updates</h2>
        {visiblePosts.length === 0 ? (
          <div className="card p-8 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-ui-primary/15 to-purple-500/10 flex items-center justify-center">
              <svg
                className="w-8 h-8 text-ui-accent"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </div>
            <h3 className="font-semibold text-lg text-white mb-2">
              No news in this category yet
            </h3>
            <p className="text-ui-muted text-sm">
              The mole is watching official channels. Check back soon for
              updates!
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {visiblePosts.map((post, index) => (
              <div
                key={post.id}
                style={{ animationDelay: `${index * 50}ms` }}
                className="animate-fade-in"
              >
                <PostCard post={post} />
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
