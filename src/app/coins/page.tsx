import { Suspense } from "react";
import { getCoins, getCategories, getCoinCategorySlugs } from "@/lib/queries";
import { CoinsBrowser } from "@/components/CoinsBrowser";

export const revalidate = 300;

export const metadata = {
  title: "All Coins | cryptomole",
  description:
    "Browse all 50 crypto projects tracked by cryptomole. Official news from AI, DeFi, Gaming, NFTs, and more.",
};

export default async function CoinsPage() {
  const [coinsList, categories, coinCategorySlugs] = await Promise.all([
    getCoins(),
    getCategories(),
    getCoinCategorySlugs(),
  ]);

  const categoryList = categories.map((category) => ({
    slug: category.slug,
    name: category.name,
  }));

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-semibold gradient-text mb-2">
          Tracked Coins
        </h1>
        <p className="text-ui-muted">
          Crypto projects with official news coverage. Click any coin to see
          their latest updates.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="card p-5 animate-pulse">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-white/10" />
                  <div className="space-y-2">
                    <div className="h-4 bg-white/10 rounded w-24" />
                    <div className="h-3 bg-white/10 rounded w-12" />
                  </div>
                </div>
                <div className="h-4 bg-white/10 rounded w-full mb-2" />
                <div className="h-4 bg-white/10 rounded w-3/4" />
              </div>
            ))}
          </div>
        }
      >
        <CoinsBrowser
          coins={coinsList}
          categories={categoryList}
          coinCategorySlugs={coinCategorySlugs}
        />
      </Suspense>
    </div>
  );
}
