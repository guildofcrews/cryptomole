"use client";

import {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useFollowedCoins } from "@/hooks/useFollowedCoins";
import { formatPrice } from "@/lib/coingecko";
import { CoinLogo } from "@/components/CoinLogo";
import { AUTH_CHANGED_EVENT } from "@/lib/auth/header";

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
}

interface HomeFeedProps {
  allCoins: Coin[];
  categories: Category[];
  initialPosts: Post[];
  coinCounts: Record<string, number>;
  coinCounts7d: Record<string, number>;
}

const SOURCES = [
  { key: "all", label: "All types" },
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
  inbox: "Mole tip",
  mole: "Mole tip",
  other: "Other",
};

const SCOPE_KEY = "cm-feed-scope";
const PAGE_SIZE = 20;

type FeedScope = "mine" | "all";

function formatStoryDate(value: Date | string | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatDelta(pct: number): string {
  const abs = Math.abs(pct).toFixed(2);
  if (pct > 0) return `+${abs}%`;
  if (pct < 0) return `−${abs}%`;
  return `${abs}%`;
}

const scopeSubscribers = new Set<() => void>();

function readSavedScope(): FeedScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === "all" ? "all" : "mine";
  } catch {
    return "mine";
  }
}

function saveScope(scope: FeedScope) {
  try {
    localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    // ignore
  }
  scopeSubscribers.forEach((cb) => cb());
}

function subscribeScope(callback: () => void): () => void {
  scopeSubscribers.add(callback);
  const handler = (event: StorageEvent) => {
    if (event.key === SCOPE_KEY || event.key === null) callback();
  };
  window.addEventListener("storage", handler);
  return () => {
    scopeSubscribers.delete(callback);
    window.removeEventListener("storage", handler);
  };
}

function getScopeServerSnapshot(): FeedScope {
  return "mine";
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
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const preferredScope = useSyncExternalStore(
    subscribeScope,
    readSavedScope,
    getScopeServerSnapshot
  );
  const [selectedCoin, setSelectedCoin] = useState<string>("all");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [feedPosts, setFeedPosts] = useState<Post[]>([]);
  const [feedTotal, setFeedTotal] = useState(0);
  const [otherToday, setOtherToday] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [marketData, setMarketData] = useState<Record<string, MarketData>>({});
  const [priceFlash, setPriceFlash] = useState<Record<string, "up" | "down" | null>>({});
  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const feedRequestId = useRef(0);

  const followedCoins = useMemo(
    () => allCoins.filter((c) => followedSlugs.includes(c.slug)),
    [allCoins, followedSlugs]
  );

  const canUseMine = signedIn === true && followedSlugs.length > 0;
  const scope: FeedScope = canUseMine ? preferredScope : "all";
  const feedKey = `${scope}|${followedSlugs.join(",")}|${selectedSource}|${selectedCoin}`;
  const feedLoading = loadedKey !== feedKey;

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
        },
      };
    });
  }, []);

  const { status: priceStatus, lastTick } = useLivePrices(
    coingeckoIdsList,
    handlePriceQuote
  );

  useEffect(() => {
    let cancelled = false;

    async function loadMe() {
      try {
        const response = await fetch("/api/me", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (cancelled) return;
        setSignedIn(response.ok);
      } catch {
        if (!cancelled) setSignedIn(false);
      }
    }

    void loadMe();

    function onAuthChanged() {
      void loadMe();
    }

    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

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

  const loadFeed = useCallback(
    async (offset: number, append: boolean) => {
      const requestId = ++feedRequestId.current;

      const params = new URLSearchParams({
        scope,
        slugs: followedSlugs.join(","),
        source: selectedSource,
        coin: selectedCoin,
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });

      try {
        const response = await fetch(`/api/feed?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Failed to fetch feed");
        const data = (await response.json()) as {
          posts?: Post[];
          total?: number;
          otherToday?: number;
        };
        if (requestId !== feedRequestId.current) return;
        const posts = Array.isArray(data.posts) ? data.posts : [];
        setFeedPosts((prev) => (append ? [...prev, ...posts] : posts));
        setFeedTotal(Number(data.total ?? 0));
        setOtherToday(Number(data.otherToday ?? 0));
        if (!append) setLoadedKey(feedKey);
      } catch (error) {
        console.error(error);
        if (requestId !== feedRequestId.current) return;
        if (!append) {
          setFeedPosts([]);
          setFeedTotal(0);
          setOtherToday(0);
          setLoadedKey(feedKey);
        }
      }
    },
    [scope, followedSlugs, selectedSource, selectedCoin, feedKey]
  );

  useEffect(() => {
    if (!isLoaded || signedIn === null) return;

    const requestId = ++feedRequestId.current;
    const params = new URLSearchParams({
      scope,
      slugs: followedSlugs.join(","),
      source: selectedSource,
      coin: selectedCoin,
      limit: String(PAGE_SIZE),
      offset: "0",
    });

    fetch(`/api/feed?${params.toString()}`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch feed");
        return response.json() as Promise<{
          posts?: Post[];
          total?: number;
          otherToday?: number;
        }>;
      })
      .then((data) => {
        if (requestId !== feedRequestId.current) return;
        setFeedPosts(Array.isArray(data.posts) ? data.posts : []);
        setFeedTotal(Number(data.total ?? 0));
        setOtherToday(Number(data.otherToday ?? 0));
        setLoadedKey(feedKey);
      })
      .catch((error) => {
        console.error(error);
        if (requestId !== feedRequestId.current) return;
        setFeedPosts([]);
        setFeedTotal(0);
        setOtherToday(0);
        setLoadedKey(feedKey);
      });
  }, [
    isLoaded,
    signedIn,
    scope,
    followedSlugs,
    selectedSource,
    selectedCoin,
    feedKey,
  ]);

  const handleCoinClick = useCallback((slug: string) => {
    setSelectedCoin((prev) => (prev === slug && slug !== "all" ? "all" : slug));
  }, []);

  const handleSourceClick = useCallback((src: string) => {
    setSelectedSource(src);
  }, []);

  const handleScopeClick = useCallback(
    (next: FeedScope) => {
      if (next === "mine" && !canUseMine) return;
      saveScope(next);
      setSelectedCoin("all");
    },
    [canUseMine]
  );

  const topPost = feedPosts[0];
  const restPosts = feedPosts.slice(1);
  const canLoadMore = feedPosts.length < feedTotal;

  const activityData = useMemo(() => {
    const counts: { name: string; count: number }[] = [];
    for (const coin of followedCoins) {
      counts.push({ name: coin.name, count: coinCounts7d[coin.slug] || 0 });
    }
    return counts.sort((a, b) => b.count - a.count).slice(0, 3);
  }, [followedCoins, coinCounts7d]);

  const maxActivity = Math.max(...activityData.map((a) => a.count), 1);

  const [currentTime, setCurrentTime] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const liveStatusText = useMemo(() => {
    if (priceStatus === "stale") return "Reconnecting prices…";
    if (priceStatus === "paused") return "Prices paused";
    if (lastTick == null || currentTime === 0) {
      return coingeckoIdsList.length ? "Fetching prices…" : "Prices live";
    }
    const ago = Math.max(0, Math.round((currentTime - lastTick) / 1000));
    return `Prices live · ${ago < 2 ? "just now" : `${ago}s ago`}`;
  }, [priceStatus, lastTick, currentTime, coingeckoIdsList.length]);

  if (!isLoaded || signedIn === null) {
    return (
      <div className="cm-main cm-main--home">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-white/10 rounded" />
          <div className="h-16 bg-white/5 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="cm-main cm-main--home">
      <header className="cm-hero">
        <div className="cm-hero__text">
          <div className="cm-eyebrow cm-eyebrow--live">
            <span className="cm-dot cm-dot--halo" />
            Live · straight from project teams
          </div>
          <h1 className="cm-h1 cm-h1--compact">
            Crypto news, straight <em>from the source.</em>
          </h1>
          <p className="cm-lede cm-lede--compact">
            Official news from the teams behind each coin: their X accounts, blogs
            and community calls, plus our{" "}
            <Link href="/about">moles on project teams</Link> who flag updates
            shared in channels you&apos;d likely miss.
          </p>
        </div>
        <div className="cm-hero__actions">
          <Link href="/about" className="cm-btn cm-btn--sm cm-btn--primary">
            <svg
              aria-hidden="true"
              width="15"
              height="15"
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
          <Link href="/coins" className="cm-btn cm-btn--sm">
            Browse all {allCoins.length} coins
          </Link>
        </div>
      </header>

      <section className="cm-section cm-section--tight" aria-labelledby="burrow-title">
        <div className="cm-section__head">
          <div className="cm-section__title">
            <h2 id="burrow-title" className="cm-h2 cm-h2--sm">
              Your burrow
            </h2>
            <span className="cm-sub cm-sub--sm">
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
        <div className="cm-strip">
          {followedCoins.map((coin) => {
            const market = coin.coingeckoId ? marketData[coin.coingeckoId] : null;
            const change = market?.priceChange24h ?? 0;
            const isDown = change < 0;
            const isUp = change > 0;
            const postCount = coinCounts[coin.slug] || 0;
            const flash = coin.coingeckoId ? priceFlash[coin.coingeckoId] : null;

            return (
              <button
                key={coin.slug}
                type="button"
                className={`cm-coin${selectedCoin === coin.slug ? " is-selected" : ""}`}
                aria-pressed={selectedCoin === coin.slug}
                aria-label={`Filter the feed to ${coin.name}`}
                onClick={() => handleCoinClick(coin.slug)}
              >
                <CoinLogo slug={coin.slug} ticker={coin.ticker} size="sm" />
                <span className="cm-coin__main">
                  <span className="cm-coin__ticker">{coin.ticker}</span>
                  <span className="cm-coin__price" data-flash={flash || undefined}>
                    {market ? formatPrice(market.price) : "—"}
                  </span>
                </span>
                <span className="cm-coin__side">
                  <span className={`cm-delta${isUp ? " is-up" : ""}${isDown ? " is-down" : ""}`}>
                    {market ? formatDelta(change) : "—"}
                  </span>
                  <span className="cm-coin__new">{postCount} new</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="cm-layout">
        <section className="cm-feed" data-cm-scope={scope}>
          <div className="cm-feed__head">
            <div className="cm-feed__title">
              <h2 className="cm-h2">The dig</h2>
              <div className="cm-scope" role="group" aria-label="Whose news to show">
                <button
                  type="button"
                  className="cm-scope__btn"
                  aria-pressed={scope === "mine"}
                  onClick={() => handleScopeClick("mine")}
                >
                  My coins<span>{followedSlugs.length}</span>
                </button>
                <button
                  type="button"
                  className="cm-scope__btn"
                  aria-pressed={scope === "all"}
                  onClick={() => handleScopeClick("all")}
                >
                  All coins<span>{allCoins.length}</span>
                </button>
              </div>
            </div>
            <div className="cm-types" role="tablist" aria-label="Story type">
              {SOURCES.map((src) => (
                <button
                  key={src.key}
                  type="button"
                  className={`cm-types__item${selectedSource === src.key ? " is-active" : ""}`}
                  aria-pressed={selectedSource === src.key}
                  onClick={() => handleSourceClick(src.key)}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>
          <p className="cm-feed__note">
            {scope === "mine"
              ? `Only the ${followedSlugs.length} coins in your burrow`
              : "Every coin we track · stories from your burrow are marked"}
            {feedTotal > 0 ? ` · ${feedTotal} stories` : ""}
          </p>

          <div aria-live="polite">
            {feedLoading ? (
              <div className="cm-empty">Loading stories…</div>
            ) : feedPosts.length === 0 ? (
              <div className="cm-empty">
                Nothing has surfaced for this filter yet. The mole is still digging.
              </div>
            ) : (
              <>
                {topPost ? (
                  <FeaturedPost
                    post={topPost}
                    inBurrow={scope === "all" && followedSlugs.includes(topPost.coin.slug)}
                  />
                ) : null}

                {restPosts.length > 0 ? (
                  <>
                    <div className="cm-divider">Earlier this week</div>
                    <div className="cm-card cm-stories">
                      {restPosts.map((post) => (
                        <FeedItem
                          key={post.id}
                          post={post}
                          inBurrow={
                            scope === "all" && followedSlugs.includes(post.coin.slug)
                          }
                        />
                      ))}
                    </div>
                  </>
                ) : null}
              </>
            )}
          </div>

          {scope === "mine" && otherToday > 0 ? (
            <div className="cm-morehint">
              {otherToday} more {otherToday === 1 ? "story" : "stories"} today from
              coins you don&apos;t follow.
              <button
                type="button"
                className="cm-linkbtn"
                onClick={() => handleScopeClick("all")}
              >
                Show news from all coins →
              </button>
            </div>
          ) : null}

          {canLoadMore ? (
            <div className="cm-more">
              <button
                className="cm-btn cm-btn--solid"
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  setLoadingMore(true);
                  void loadFeed(feedPosts.length, true).finally(() => {
                    setLoadingMore(false);
                  });
                }}
              >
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
                {loadingMore ? "Loading older news…" : "Dig deeper · load older news"}
              </button>
            </div>
          ) : null}
        </section>

        <aside className="cm-rail">
          <section className="cm-card cm-card--list" aria-label="Surfacing now">
            <div className="cm-card__head">
              Surfacing now<span>all coins · live</span>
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

function FeaturedPost({ post, inBurrow }: { post: Post; inBurrow: boolean }) {
  return (
    <Link className="cm-topdig" href={`/post/${post.id}`}>
      <div className="cm-topdig__meta">
        <div className="cm-topdig__tags">
          <span className="cm-tag">TOP DIG</span>
          <span>{post.coin.name}</span>
          <span className="cm-chip cm-chip--md">
            {sourceLabels[post.sourceType] || post.sourceType}
          </span>
          {inBurrow ? <span className="cm-following">In your burrow</span> : null}
        </div>
        <span className="cm-mono">{formatStoryDate(post.publishedAt)}</span>
      </div>
      <h3 className="cm-topdig__title">{post.title}</h3>
      <div className="cm-topdig__more">Read at the source →</div>
    </Link>
  );
}

function FeedItem({ post, inBurrow }: { post: Post; inBurrow: boolean }) {
  return (
    <Link className="cm-story" href={`/post/${post.id}`}>
      <CoinLogo slug={post.coin.slug} ticker={post.coin.ticker} size="md" />
      <span className="cm-story__body">
        <span className="cm-story__meta">
          <span className="cm-story__coin">{post.coin.name}</span>
          <span className="cm-chip">
            {sourceLabels[post.sourceType] || post.sourceType}
          </span>
          {inBurrow ? <span className="cm-following">In your burrow</span> : null}
        </span>
        <span className="cm-story__title">{post.title}</span>
      </span>
      <span className="cm-mono cm-story__date">{formatStoryDate(post.publishedAt)}</span>
    </Link>
  );
}
