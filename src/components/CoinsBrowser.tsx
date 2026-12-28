"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Coin } from "@/db";
import { CoinCard } from "@/components/CoinCard";

interface Category {
  slug: string;
  name: string;
}

interface CoinsBrowserProps {
  coins: Coin[];
  categories: Category[];
  coinCategorySlugs: Record<string, string[]>;
}

export function CoinsBrowser({
  coins,
  categories,
  coinCategorySlugs,
}: CoinsBrowserProps) {
  const searchParams = useSearchParams();
  const activeCategory = searchParams.get("category") ?? undefined;
  const coinsList = activeCategory
    ? coins.filter((coin) =>
        (coinCategorySlugs[coin.slug] ?? []).includes(activeCategory),
      )
    : coins;

  return (
    <>
      <div className="flex flex-wrap gap-2 mb-6">
        <Link
          href="/coins"
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
            !activeCategory
              ? "bg-gradient-to-r from-ui-primary to-purple-500 text-white"
              : "bg-white/[0.05] text-ui-muted hover:bg-white/[0.08] hover:text-white"
          }`}
        >
          All
        </Link>
        {categories.map((cat) => (
          <Link
            key={cat.slug}
            href={`/coins?category=${cat.slug}`}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
              activeCategory === cat.slug
                ? "bg-gradient-to-r from-ui-primary to-purple-500 text-white"
                : "bg-white/[0.05] text-ui-muted hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {cat.name}
          </Link>
        ))}
      </div>

      {coinsList.length === 0 ? (
        <div className="card p-8 text-center max-w-md mx-auto">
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
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h3 className="font-semibold text-lg text-white mb-2">
            {activeCategory ? "No coins in this category" : "No coins tracked yet"}
          </h3>
          <p className="text-ui-muted text-sm">
            {activeCategory
              ? "Try selecting a different category."
              : "Coins will appear here once the database is set up with project data."}
          </p>
        </div>
      ) : (
        <>
          <p className="text-sm text-ui-muted mb-4">
            {coinsList.length} coin{coinsList.length !== 1 ? "s" : ""}
            {activeCategory ? " in this category" : " tracked"}
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {coinsList.map((coin, index) => (
              <div
                key={coin.id}
                style={{ animationDelay: `${index * 30}ms` }}
                className="animate-fade-in"
              >
                <CoinCard coin={coin} variant="card" showFollow />
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
