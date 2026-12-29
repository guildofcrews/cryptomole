import type { Metadata } from "next";
import { Suspense } from "react";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "CryptoMole - Crypto News, Dug Up First",
  description:
    "Authentic crypto news from official project teams. No rumors, just facts.",
  path: "/",
});
import {
  getCoins,
  getCategories,
  getApprovedPosts,
  getCoinCountsForPosts,
} from "@/lib/queries";
import { HomeFeed } from "@/components/HomeFeed";

export const revalidate = 300;

async function HomeContent() {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const [allCoins, categories, posts, coinCounts, coinCounts7d] = await Promise.all([
    getCoins(),
    getCategories(),
    getApprovedPosts(50),
    getCoinCountsForPosts(),
    getCoinCountsForPosts(sevenDaysAgo),
  ]);

  const coinsWithData = allCoins.map((coin) => ({
    slug: coin.slug,
    name: coin.name,
    ticker: coin.ticker,
    coingeckoId: coin.coingeckoId,
    categories: [],
  }));

  const categoryList = categories.map((c) => ({
    slug: c.slug,
    name: c.name,
  }));

  const initialPosts = posts.map((post) => ({
    id: post.id,
    title: post.title,
    sourceType: post.sourceType,
    publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
    coin: {
      slug: post.coin.slug,
      name: post.coin.name,
      ticker: post.coin.ticker,
    },
  }));

  return (
    <HomeFeed
      allCoins={coinsWithData}
      categories={categoryList}
      initialPosts={initialPosts}
      coinCounts={coinCounts}
      coinCounts7d={coinCounts7d}
    />
  );
}

function FeedSkeleton() {
  return (
    <div className="cm-main cm-main--home">
      <div className="cm-hero">
        <div className="cm-hero__text">
          <div className="h-4 w-56 bg-white/10 rounded animate-pulse" />
          <div className="h-10 w-full max-w-xl bg-white/10 rounded mt-3 animate-pulse" />
        </div>
      </div>
      <div className="cm-strip">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="cm-coin animate-pulse">
            <div className="h-8 w-8 rounded-full bg-white/10" />
            <div className="h-6 w-24 bg-white/10 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default async function HomePage() {
  return (
    <Suspense fallback={<FeedSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
