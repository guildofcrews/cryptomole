"use client";

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { useFollowedCoins } from "@/hooks/useFollowedCoins";
import { formatPrice } from "@/lib/coingecko";
import { CoinLogo } from "@/components/CoinLogo";

interface Category {
  slug: string;
  name: string;
}

interface Coin {
  slug: string;
  name: string;
  ticker: string;
  coingeckoId: string | null;
  categories: string[];
}

interface Post {
  id: string;
  title: string;
  sourceType: string;
  publishedAt: Date | string | null;
  coin: { slug: string; name: string; ticker: string };
}

interface MarketData {
  id: string;
  price: number;
  priceChange24h: number;
  sparkline: number[];
}

interface HomeFeedProps {
  allCoins: Coin[];
  categories: Category[];
  initialPosts: Post[];
  coinCounts: Record<string, number>;
  coinCounts7d: Record<string, number>;
}

const SOURCES = [
  { key: "all", label: "All" },
  { key: "x", label: "X posts" },
  { key: "blog", label: "Blogs" },
  { key: "announcement", label: "Announcements" },
  { key: "mole", label: "Mole tips" },
];

const sourceLabels: Record<string, string> = {
  x: "X post",
  blog: "Blog",
  announcement: "Announcement",
  call: "Call",
  inbox: "Inbox",
  mole: "Mole tip",
  other: "Other",
};

function formatStoryDate(value: Date | string | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDelta(pct: number): string {
  const abs = Math.abs(pct).toFixed(2);
  if (pct > 0) return `+${abs}%`;
  if (pct < 0) return `−${abs}%`;
  return `${abs}%`;
}

function sparkPath(vals: number[]): string {
  if (vals.length < 2) return "";
  const w = 84;
  const h = 32;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  return vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * (w - 4) + 2;
      const y = h - 2 - ((v - min) / range) * (h - 4);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

type PriceStatus = "live" | "stale" | "paused";

interface PriceQuote {
  id: string;
  price: number;
  change7d: number;
  ts: number;
}

function useLivePrices(
  coingeckoIds: string[],
  onQuote: (quote: PriceQuote) => void
) {
  const [status, setStatus] = useState<PriceStatus>("live");
  const [lastTick, setLastTick] = useState<number | null>(null);
  const onQuoteRef = useRef(onQuote);
  const idsKey = coingeckoIds.join(",");

  useEffect(() => {
    onQuoteRef.current = onQuote;
  }, [onQuote]);

  useEffect(() => {
    if (!idsKey) return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let lastSuccess = Date.now();
    const staleAfterMs = 30_000;
    const pollMs = 15_000;

    const fetchPrices = async () => {
      try {
        const response = await fetch(`/api/prices?ids=${idsKey}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Failed to fetch");
        const quotes: PriceQuote[] = await response.json();
        if (cancelled || !Array.isArray(quotes)) return;

        const tick = quotes.reduce(
          (min, quote) => Math.min(min, quote.ts || Date.now()),
          Date.now()
        );
        lastSuccess = Date.now();
        setLastTick(tick);
        setStatus("live");
        quotes.forEach((quote) => onQuoteRef.current(quote));
      } catch {
        // The interval retries. Status flips to stale if nothing lands.
      }
    };

    const startPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      void fetchPrices();
      pollTimer = setInterval(() => {
        void fetchPrices();
      }, pollMs);
    };

    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling();
        setStatus("paused");
      } else {
        setStatus("live");
        startPolling();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    startPolling();

    const staleTimer = setInterval(() => {
      if (cancelled || document.hidden) return;
      if (Date.now() - lastSuccess > staleAfterMs) setStatus("stale");
    }, 1000);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      stopPolling();
      clearInterval(staleTimer);
    };
  }, [idsKey]);

  return { status, lastTick };
}

export function HomeFeed({
  allCoins,
  initialPosts,
  coinCounts,
  coinCounts7d,
}: HomeFeedProps) {
  const { followedSlugs, isLoaded } = useFollowedCoins();
  const [selectedCoin, setSelectedCoin] = useState<string>("all");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [marketData, setMarketData] = useState<Record<string, MarketData>>({});
  const [priceFlash, setPriceFlash] = useState<Record<string, "up" | "down" | null>>({});
  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const followedCoins = useMemo(
    () => allCoins.filter((c) => followedSlugs.includes(c.slug)),
    [allCoins, followedSlugs]
  );

  const coingeckoIdsList = useMemo(
    () => followedCoins.filter((c) => c.coingeckoId).map((c) => c.coingeckoId!),
    [followedCoins]
  );

  const handlePriceQuote = useCallback((quote: PriceQuote) => {
    setMarketData((prev) => {
      const existing = prev[quote.id];
      const prevPrice = existing?.price ?? 0;

      if (prevPrice !== 0 && quote.price !== prevPrice) {
        const direction = quote.price > prevPrice ? "up" : "down";
        setPriceFlash((f) => ({ ...f, [quote.id]: direction }));

        if (flashTimers.current[quote.id]) {
          clearTimeout(flashTimers.current[quote.id]);
        }

        flashTimers.current[quote.id] = setTimeout(() => {
          setPriceFlash((f) => ({ ...f, [quote.id]: null }));
        }, 900);
      }

      return {
        ...prev,
        [quote.id]: {
          id: quote.id,
          price: quote.price,
          priceChange24h: existing?.priceChange24h ?? 0,
          sparkline: existing?.sparkline ?? [],
        },
      };
    });
  }, []);

  const { status: priceStatus, lastTick } = useLivePrices(
    coingeckoIdsList,
    handlePriceQuote
  );

  useEffect(() => {
    const ids = coingeckoIdsList.join(",");
    if (!ids) return;
    let cancelled = false;

    fetch(`/api/market?ids=${ids}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((data) => {
        if (cancelled) return;
        setMarketData((prev) => {
          const map: Record<string, MarketData> = { ...prev };
          for (const coin of data.coins || []) {
            const existing = map[coin.id];
            map[coin.id] = {
              id: coin.id,
              price: existing?.price ?? coin.price,
              priceChange24h: coin.priceChange24h ?? existing?.priceChange24h ?? 0,
              sparkline: coin.sparkline?.length
                ? coin.sparkline
                : existing?.sparkline ?? [],
            };
          }
          return map;
        });
      })
      .catch(console.error);

    return () => {
      cancelled = true;
    };
  }, [coingeckoIdsList]);

  useEffect(() => {
    const timers = flashTimers.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const handleCoinClick = useCallback((slug: string) => {
    setSelectedCoin((prev) => (prev === slug && slug !== "all" ? "all" : slug));
  }, []);

  const handleSourceClick = useCallback((src: string) => {
    setSelectedSource(src);
  }, []);

  const filteredPosts = useMemo(() => {
    return initialPosts.filter((post) => {
      const matchesCoin =
        selectedCoin === "all" ||
        (selectedCoin === "followed"
          ? followedSlugs.includes(post.coin.slug)
          : post.coin.slug === selectedCoin);
      const matchesSource =
        selectedSource === "all" || post.sourceType === selectedSource;
      return matchesCoin && matchesSource;
    });
  }, [initialPosts, selectedCoin, selectedSource, followedSlugs]);

  const topPost = filteredPosts[0];
  const restPosts = filteredPosts.slice(1);

  const activityData = useMemo(() => {
    const counts: { name: string; count: number }[] = [];
    for (const coin of followedCoins) {
      counts.push({ name: coin.name, count: coinCounts7d[coin.slug] || 0 });
    }
    return counts.sort((a, b) => b.count - a.count).slice(0, 3);
  }, [followedCoins, coinCounts7d]);

  const maxActivity = Math.max(...activityData.map((a) => a.count), 1);

  const [currentTime, setCurrentTime] = useState<number>(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const liveStatusText = useMemo(() => {
    if (priceStatus === "stale") return "Reconnecting prices…";
    if (priceStatus === "paused") return "Prices paused";
    if (lastTick == null) {
      return coingeckoIdsList.length ? "Fetching prices…" : "Prices live";
    }
    const ago = Math.max(0, Math.round((currentTime - lastTick) / 1000));
    return `Prices live · ${ago < 2 ? "just now" : `${ago}s ago`}`;
  }, [priceStatus, lastTick, currentTime, coingeckoIdsList.length]);

  const feedLabel =
    selectedCoin === "all"
      ? `All ${followedCoins.length} coins you follow`
      : followedCoins.find((c) => c.slug === selectedCoin)?.name || "Selected";

  if (!isLoaded) {
    return (
      <div className="cm-main">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-white/10 rounded" />
          <div className="h-64 bg-white/5 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="cm-main">
      <header className="cm-hero">
        <div className="cm-hero__text">
          <div className="cm-eyebrow cm-eyebrow--live">
            <span className="cm-dot cm-dot--halo" />
            Live · straight from project teams
          </div>
          <h1 className="cm-h1">
            Crypto news, straight <em>from the source.</em>
          </h1>
          <p className="cm-lede">
            Official news from the teams behind each coin: their X accounts, blogs
            and community calls, plus our{" "}
            <Link href="/about">moles on project teams</Link> who flag updates
            shared in channels you&apos;d likely miss. Surfaced here the moment it
            lands.
          </p>
          <div className="cm-hero__actions">
            <Link href="/about" className="cm-btn cm-btn--primary">
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              Get alerts for my coins
            </Link>
            <Link href="/coins" className="cm-btn">
              Browse all {allCoins.length} coins
            </Link>
          </div>
        </div>
        <div className="cm-stats">
          <div className="cm-stat">
            <div className="cm-stat__num">{allCoins.length}</div>
            <div className="cm-stat__label">coins tracked</div>
          </div>
          <div className="cm-stat">
            <div className="cm-stat__num">{followedSlugs.length}</div>
            <div className="cm-stat__label">in your burrow</div>
          </div>
          <div className="cm-stat">
            <div className="cm-stat__num cm-stat__num--accent">{initialPosts.length}</div>
            <div className="cm-stat__label">new stories</div>
          </div>
        </div>
      </header>

      <section className="cm-section" aria-labelledby="burrow-title">
        <div className="cm-section__head">
          <div className="cm-section__title">
            <h2 id="burrow-title" className="cm-h2">
              Your burrow
            </h2>
            <span className="cm-sub">
              Following {followedSlugs.length} of {allCoins.length} coins · tap a
              coin to filter the feed
            </span>
          </div>
          <div className="cm-section__aside">
            <span
              className="cm-mono cm-live"
              data-state={
                priceStatus === "stale"
                  ? "stale"
                  : priceStatus === "paused"
                    ? "paused"
                    : coingeckoIdsList.length > 0 && lastTick == null
                      ? "loading"
                      : "live"
              }
            >
              <span className="cm-dot" />
              {liveStatusText}
            </span>
            <Link href="/coins">Manage coins →</Link>
          </div>
        </div>
        <div className="cm-coins">
          <button
            type="button"
            className={`cm-coin cm-coin--all${selectedCoin === "all" ? " is-selected" : ""}`}
            aria-pressed={selectedCoin === "all"}
            onClick={() => handleCoinClick("all")}
          >
            <span className="cm-coin__allicon">
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
                <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
                <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
                <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
              </svg>
            </span>
            <span>
              <span className="cm-coin__alltitle">All coins</span>
              <span className="cm-coin__allsub">{initialPosts.length} stories</span>
            </span>
          </button>

          {followedCoins.map((coin) => {
            const market = coin.coingeckoId ? marketData[coin.coingeckoId] : null;
            const change = market?.priceChange24h ?? 0;
            const isDown = change < 0;
            const isUp = change > 0;
            const postCount = coinCounts[coin.slug] || 0;
            const flash = coin.coingeckoId ? priceFlash[coin.coingeckoId] : null;
            const spark = market?.sparkline ?? [];
            const path = sparkPath(spark);

            return (
              <button
                key={coin.slug}
                type="button"
                className={`cm-coin${selectedCoin === coin.slug ? " is-selected" : ""}`}
                aria-pressed={selectedCoin === coin.slug}
                aria-label={`${coin.name}, ${market ? formatPrice(market.price) : "—"}, ${market ? formatDelta(change) : "—"} over 24 hours, ${postCount} new stories`}
                onClick={() => handleCoinClick(coin.slug)}
              >
                <span className="cm-coin__top">
                  <span className="cm-coin__id">
                    <CoinLogo slug={coin.slug} ticker={coin.ticker} size="md" />
                    <span className="cm-coin__ticker">{coin.ticker}</span>
                    <span className="cm-coin__name">{coin.name}</span>
                  </span>
                  <span className="cm-badge">{postCount} new</span>
                </span>
                <span className="cm-coin__bottom">
                  <span>
                    <span className="cm-coin__price" data-flash={flash || undefined}>
                      {market ? formatPrice(market.price) : "—"}
                    </span>
                    <span className={`cm-delta${isUp ? " is-up" : ""}${isDown ? " is-down" : ""}`}>
                      {market ? formatDelta(change) : "—"}
                    </span>
                  </span>
                  {path ? (
                    <svg
                      className={`cm-spark${isUp ? " is-up" : ""}${isDown ? " is-down" : ""}`}
                      aria-hidden="true"
                      viewBox="0 0 84 32"
                    >
                      <path d={path} />
                    </svg>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="cm-layout">
        <section className="cm-section cm-feed">
          <div className="cm-section__head">
            <div className="cm-section__title">
              <h2 className="cm-h2">The dig</h2>
              <span className="cm-sub">
                {feedLabel} · {filteredPosts.length} stories
              </span>
            </div>
            <div className="cm-seg" role="tablist" aria-label="Story type">
              {SOURCES.map((src) => (
                <button
                  key={src.key}
                  type="button"
                  className={`cm-seg__item${selectedSource === src.key ? " is-active" : ""}`}
                  aria-pressed={selectedSource === src.key}
                  onClick={() => handleSourceClick(src.key)}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>

          <div aria-live="polite">
            {filteredPosts.length === 0 ? (
              <div className="cm-empty">
                Nothing has surfaced for this filter yet. The mole is still digging.
              </div>
            ) : (
              <>
                {topPost ? <FeaturedPost post={topPost} /> : null}

                {restPosts.length > 0 ? (
                  <>
                    <div className="cm-divider">
                      DEEPER<span>earlier this week</span>
                    </div>
                    <div className="cm-card cm-stories">
                      {restPosts.map((post) => (
                        <FeedItem key={post.id} post={post} />
                      ))}
                    </div>
                  </>
                ) : null}
              </>
            )}
          </div>

          <div className="cm-more">
            <button className="cm-btn cm-btn--solid" type="button">
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
              Dig deeper · load older news
            </button>
          </div>
        </section>

        <aside className="cm-rail">
          <section className="cm-card" aria-label="Surfacing now">
            <div className="cm-card__head">
              Surfacing now<span>auto-updating</span>
            </div>
            {initialPosts.slice(0, 3).map((post) => (
              <Link key={post.id} href={`/post/${post.id}`} className="cm-railitem">
                <span className="cm-railitem__title">{post.title}</span>
                <span className="cm-railitem__meta">
                  {post.coin.name} · {sourceLabels[post.sourceType] || post.sourceType} ·{" "}
                  {formatStoryDate(post.publishedAt)}
                </span>
              </Link>
            ))}
          </section>

          <section className="cm-card cm-card--bars">
            <div className="cm-card__head">
              Who&apos;s talking · 7 days<span>stories</span>
            </div>
            {activityData.map((item) => (
              <div key={item.name}>
                <div className="cm-bar__row">
                  <span>{item.name}</span>
                  <span>{item.count}</span>
                </div>
                <div className="cm-bar__track">
                  <div
                    className="cm-bar__fill"
                    style={{
                      width: `${Math.round((item.count / maxActivity) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
            {activityData.length === 0 ? (
              <p className="cm-sub">Follow coins to see activity</p>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}

function FeaturedPost({ post }: { post: Post }) {
  return (
    <Link className="cm-topdig" href={`/post/${post.id}`}>
      <div className="cm-topdig__meta">
        <div className="cm-topdig__tags">
          <span className="cm-tag">TOP DIG</span>
          <span>{post.coin.name}</span>
          <span className="cm-chip cm-chip--md">
            {sourceLabels[post.sourceType] || post.sourceType}
          </span>
        </div>
        <span className="cm-mono">{formatStoryDate(post.publishedAt)}</span>
      </div>
      <h3 className="cm-topdig__title">{post.title}</h3>
      <div className="cm-topdig__more">Read at the source →</div>
    </Link>
  );
}

function FeedItem({ post }: { post: Post }) {
  return (
    <Link className="cm-story" href={`/post/${post.id}`}>
      <CoinLogo slug={post.coin.slug} ticker={post.coin.ticker} size="lg" />
      <span className="cm-story__body">
        <span className="cm-story__meta">
          <span className="cm-story__coin">{post.coin.name}</span>
          <span className="cm-chip">
            {sourceLabels[post.sourceType] || post.sourceType}
          </span>
        </span>
        <span className="cm-story__title">{post.title}</span>
      </span>
      <span className="cm-mono cm-story__date">{formatStoryDate(post.publishedAt)}</span>
    </Link>
  );
}
