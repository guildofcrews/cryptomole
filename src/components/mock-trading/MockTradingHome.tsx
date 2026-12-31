"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  coinStatusLabel,
  formatPctPnl,
  formatUsdPnl,
  formatWinRate,
} from "@/lib/trading/format";
import { AUTH_CHANGED_EVENT, googleSignInHref } from "@/lib/auth/header";
import { CoinLogo } from "@/components/CoinLogo";
import { LocalTime } from "./LocalTime";
import { MethodIcon } from "./MethodIcon";
import { MethodsPicker } from "./MethodsPicker";
import {
  methodSummary,
  type MethodAbout,
} from "@/lib/mach/about-view";
import { waitingForTradeCopy } from "@/lib/mach/about-panel";

type User = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

type MethodCoin = {
  slug: string;
  symbol: string;
  name: string | null;
  ticker: string | null;
  status: string | null;
  liquidity: string | null;
};

type Method = {
  id: string;
  name: string;
  description: string | null;
  about?: MethodAbout;
  coins: MethodCoin[];
  followerCount?: number;
  return30d?: number | null;
};

type Strategy = {
  id: string;
  name: string;
  methodId: string;
  methodName: string;
  status: string;
  createdAt: string;
  stoppedAt: string | null;
  coins: { slug: string; status: string | null; liquidity: string | null }[];
  totals: {
    trades: number;
    wins: number;
    losses: number;
    flat: number;
    winRate: number | null;
    totalNet: number;
    openTrades: number;
    avgHoldMinutes: number | null;
    lastTradeAt: string | null;
  };
};

function coinMeta(methods: Method[], slug: string): MethodCoin | undefined {
  for (const method of methods) {
    const coin = method.coins.find((item) => item.slug === slug);
    if (coin) return coin;
  }
  return undefined;
}

function cardUsd(net: number): string {
  return formatUsdPnl(net).replace(/^-/, "−");
}

function cardPct(net: number): string {
  return formatPctPnl(net).replace(/^-/, "−");
}

function pnlToneClass(net: number): string {
  if (net > 0) return " is-up";
  if (net < 0) return " is-down";
  return "";
}

export function MockTradingHome({ signin }: { signin: string | null }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [methods, setMethods] = useState<Method[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [newMethodId, setNewMethodId] = useState<string | null>(null);
  const [tab, setTab] = useState<"running" | "stopped">("running");
  const [selectedMethodId, setSelectedMethodId] = useState("lockstep");
  const [view, setView] = useState<"popular" | "results" | "all">("popular");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  async function load() {
    const methodsRes = await fetch("/api/methods");
    const methodsJson = (await methodsRes.json()) as { methods?: Method[] };
    setMethods(methodsJson.methods ?? []);

    const meRes = await fetch("/api/me");
    if (meRes.status === 401) {
      setUser(null);
      setStrategies([]);
      return;
    }
    if (!meRes.ok) {
      setUser(null);
      return;
    }
    const meJson = (await meRes.json()) as { user: User };
    setUser(meJson.user);

    const strategiesRes = await fetch("/api/strategies");
    if (!strategiesRes.ok) {
      setError("Could not load your strategies.");
      return;
    }
    const strategiesJson = (await strategiesRes.json()) as { strategies: Strategy[] };
    setStrategies(strategiesJson.strategies ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const methodsRes = await fetch("/api/methods");
      const methodsJson = (await methodsRes.json()) as { methods?: Method[] };
      if (!cancelled) setMethods(methodsJson.methods ?? []);

      const meRes = await fetch("/api/me");
      if (cancelled) return;
      if (meRes.status === 401 || !meRes.ok) {
        setUser(null);
        setStrategies([]);
        return;
      }
      const meJson = (await meRes.json()) as { user: User };
      setUser(meJson.user);

      const strategiesRes = await fetch("/api/strategies");
      if (cancelled) return;
      if (!strategiesRes.ok) {
        setError("Could not load your strategies.");
        return;
      }
      const strategiesJson = (await strategiesRes.json()) as { strategies: Strategy[] };
      setStrategies(strategiesJson.strategies ?? []);
    }
    void loadInitial();
    function onAuthChanged() {
      void loadInitial();
    }
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

  const active = strategies.filter((strategy) => strategy.status === "active");
  const stopped = strategies.filter((strategy) => strategy.status === "stopped");
  const selectedMethodIdSafe =
    methods.find((method) => method.id === selectedMethodId)?.id ??
    methods.find((method) => method.id === "lockstep")?.id ??
    methods[0]?.id ??
    "lockstep";

  function openNewStrategy(methodId?: string) {
    if (user === null) {
      window.location.assign(googleSignInHref("/mock-trading"));
      return;
    }
    if (!user) return;
    const nextMethodId = methodId ?? selectedMethodIdSafe;
    setSelectedMethodId(nextMethodId);
    setNewMethodId(nextMethodId);
    setShowNew(true);
    window.setTimeout(() => {
      const form = document.getElementById("new-strategy-form");
      form?.scrollIntoView({ behavior: "smooth", block: "start" });
      const name = document.getElementById("new-strategy-name");
      if (name instanceof HTMLInputElement) name.focus({ preventScroll: true });
    }, 40);
  }

  function selectMethod(methodId: string) {
    setSelectedMethodId(methodId);
    if (showNew) setNewMethodId(methodId);
  }

  async function removeStrategy(id: string) {
    const response = await fetch(`/api/strategies/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const json = (await response.json()) as { error?: string };
      setError(json.error ?? "Could not delete strategy");
      return;
    }
    await load();
  }

  return (
    <div className="cm-main cm-main--mock">
      <aside className="cm-mach" aria-label="Powered by Mach AI">
        {/* Mach logo is the supplied handoff asset. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cm-mach__logo" src="/brand/mach-ai-logo.png" alt="Mach AI" />
        <span className="cm-mach__label">Intelligence by Mach AI</span>
        <span className="cm-mach__text">
          Every method here runs as a Mach AI flow, which sends each mock trade to Crypto Mole
          with its reasons.
        </span>
        <a href="https://mach.ai">Explore Mach AI →</a>
      </aside>

      <header className="cm-pagehead">
        <div className="cm-pagehead__text">
          <div className="cm-eyebrow">Mock trading</div>
          <h1 className="cm-h1 cm-h1--page">Follow a method on the coins you pick</h1>
          <p className="cm-lede">
            Mock Trading lets you follow simulated trades from a research method such as Lockstep
            or RSI. Results use a pretend $1,000 per trade. These are standard rules, not tuned
            for profit.
          </p>
        </div>
        {user === undefined ? null : (
          <button
            type="button"
            className="cm-btn cm-btn--primary"
            onClick={() => openNewStrategy()}
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            New strategy
          </button>
        )}
      </header>

      {signin === "unavailable" && (
        <div className="cm-banner cm-banner--warn">
          Sign-in is not available yet. You can still browse the public Lockstep overview.
        </div>
      )}
      {signin === "denied" || signin === "invalid" ? (
        <div className="cm-banner cm-banner--error">
          Google sign-in did not complete. Try again.
        </div>
      ) : null}
      {error && <div className="cm-banner cm-banner--error">{error}</div>}

      {user === undefined ? (
        <div className="cm-card" style={{ textAlign: "center" }}>
          <div className="spinner mx-auto mb-3" />
          <p className="cm-sub">Loading mock trading...</p>
        </div>
      ) : user ? (
        <SignedInView
          methods={methods}
          active={active}
          stopped={stopped}
          tab={tab}
          setTab={setTab}
          onDelete={removeStrategy}
          onNewStrategy={() => openNewStrategy()}
        />
      ) : (
        <SignedOutView />
      )}

      {methods.length > 0 ? (
        <MethodsPicker
          methods={methods}
          selectedId={selectedMethodIdSafe}
          onSelect={selectMethod}
          view={view}
          onViewChange={setView}
          query={query}
          onQueryChange={setQuery}
          expanded={expanded}
          onExpandedChange={setExpanded}
          signedIn={Boolean(user)}
          onStartStrategy={openNewStrategy}
        >
          {showNew && user ? (
            <NewStrategyForm
              key={newMethodId ?? selectedMethodIdSafe}
              methods={methods}
              methodId={newMethodId ?? selectedMethodIdSafe}
              onCancel={() => setShowNew(false)}
              onCreated={async () => {
                setShowNew(false);
                await load();
              }}
            />
          ) : null}
        </MethodsPicker>
      ) : null}

      <p className="cm-note">
        Simulated results, not financial advice. These are standard rules, not tuned for profit.
      </p>
    </div>
  );
}

function SignedOutView() {
  return (
    <div className="cm-card">
      <h2 className="cm-h2" style={{ fontSize: 22 }}>
        Sign in to start a strategy
      </h2>
      <p className="cm-lede" style={{ marginTop: 12 }}>
        Choose a method, name the strategy, and pick up to 10 visible coins. Open and closed mock
        trades appear as the method makes them. Shorts are mock shorts.
      </p>
      <div style={{ marginTop: 20 }}>
        <a href={googleSignInHref("/mock-trading")} className="cm-btn cm-btn--primary">
          Sign in with Google
        </a>
      </div>
    </div>
  );
}

function SignedInView({
  methods,
  active,
  stopped,
  tab,
  setTab,
  onDelete,
  onNewStrategy,
}: {
  methods: Method[];
  active: Strategy[];
  stopped: Strategy[];
  tab: "running" | "stopped";
  setTab: (value: "running" | "stopped") => void;
  onDelete: (id: string) => Promise<void>;
  onNewStrategy: () => void;
}) {
  const visible = tab === "running" ? active : stopped;
  const hasStrategies = active.length + stopped.length > 0;

  return (
    <>
      <section className="cm-section">
        <div className="cm-section__head">
          <div className="cm-section__title">
            <h2 className="cm-h2">My strategies</h2>
            <span className="cm-sub">{active.length} running</span>
          </div>
          <div className="cm-seg">
            <button
              type="button"
              className={`cm-seg__item${tab === "running" ? " is-active" : ""}`}
              onClick={() => setTab("running")}
            >
              Running
            </button>
            <button
              type="button"
              className={`cm-seg__item${tab === "stopped" ? " is-active" : ""}`}
              onClick={() => setTab("stopped")}
            >
              Stopped
            </button>
          </div>
        </div>

        {tab === "running" ? (
          active.length === 0 ? (
            <div className={`cm-empty${hasStrategies ? "" : " cm-empty--action"}`}>
              <div className="cm-empty__copy">
                <p>
                  {hasStrategies
                    ? "No running strategies. Start one to follow mock trades on your coins."
                    : "No strategies yet. Pick a method and start one on the coins you choose."}
                </p>
              </div>
              {!hasStrategies ? (
                <button type="button" className="cm-btn cm-btn--primary" onClick={onNewStrategy}>
                  New strategy
                </button>
              ) : null}
            </div>
          ) : (
            <div className="cm-section">
              {active.map((strategy) => (
                <StrategyCard key={strategy.id} strategy={strategy} methods={methods} />
              ))}
            </div>
          )
        ) : visible.length === 0 ? (
          <div className="cm-empty">
            <span className="cm-empty__icon">
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5M12 8v4l3 2" />
              </svg>
            </span>
            Stopped strategies will stay here with their history.
          </div>
        ) : (
          <div className="cm-section">
            {stopped.map((strategy) => (
              <StoppedStrategyCard
                key={strategy.id}
                strategy={strategy}
                methods={methods}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}
      </section>

      {tab === "running" ? (
        <section className="cm-section" id="stopped">
          <h2 className="cm-h2">Stopped</h2>
          {stopped.length === 0 ? (
            <div className="cm-empty">
              <span className="cm-empty__icon">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5M12 8v4l3 2" />
                </svg>
              </span>
              Stopped strategies will stay here with their history.
            </div>
          ) : (
            <div className="cm-section">
              {stopped.map((strategy) => (
                <StoppedStrategyCard
                  key={strategy.id}
                  strategy={strategy}
                  methods={methods}
                  onDelete={onDelete}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}

function StrategyCard({ strategy, methods }: { strategy: Strategy; methods: Method[] }) {
  const winRate = formatWinRate(strategy.totals.winRate);
  const lastTradeEmpty = !strategy.totals.lastTradeAt;
  const method = methods.find((item) => item.id === strategy.methodId);
  const description = methodSummary(method?.about, method?.description ?? null);

  return (
    <Link href={`/mock-trading/${strategy.id}`} className="cm-strategy">
      <div className="cm-strategy__top">
        <span className="cm-strategy__icon">
          <MethodIcon methodId={strategy.methodId} size={22} />
        </span>
        <div className="cm-strategy__body">
          <div className="cm-strategy__name">
            <h3>{strategy.name}</h3>
            <span className="cm-status">
              <span className="cm-dot" />
              RUNNING
            </span>
          </div>
          <div className="cm-strategy__meta">
            Method · {strategy.methodName}
            {strategy.coins.map((coin) => {
              const meta = coinMeta(methods, coin.slug);
              const ticker = meta?.ticker ?? meta?.symbol ?? coin.slug;
              const label = (meta?.name ?? ticker).toLowerCase();
              return (
                <span key={coin.slug} className="cm-coinpill">
                  <CoinLogo slug={coin.slug} ticker={ticker} size="xs" />
                  {label}
                  {coinStatusLabel(coin.status) ? ` · ${coin.status}` : ""}
                </span>
              );
            })}
          </div>
          {description ? <p className="cm-strategy__desc">{description}</p> : null}
        </div>
        <div className={`cm-strategy__pnl${pnlToneClass(strategy.totals.totalNet)}`}>
          <b>{cardUsd(strategy.totals.totalNet)}</b>
          <span>
            {cardPct(strategy.totals.totalNet)} · after fees
          </span>
        </div>
      </div>
      <div className="cm-kpis">
        <div className="cm-kpi">
          <div className="cm-kpi__label">Trades</div>
          <div className="cm-kpi__value">{strategy.totals.trades}</div>
        </div>
        <div className="cm-kpi">
          <div className="cm-kpi__label">Win rate</div>
          <div className={`cm-kpi__value${strategy.totals.winRate == null ? " is-empty" : ""}`}>
            {winRate}
          </div>
        </div>
        <div className="cm-kpi">
          <div className="cm-kpi__label">Open</div>
          <div className="cm-kpi__value">{strategy.totals.openTrades}</div>
        </div>
        <div className="cm-kpi">
          <div className="cm-kpi__label">Last trade</div>
          <div className={`cm-kpi__value${lastTradeEmpty ? " is-empty" : ""}`}>
            {lastTradeEmpty ? "—" : <LocalTime iso={strategy.totals.lastTradeAt} />}
          </div>
        </div>
      </div>
      <div className="cm-strategy__foot">
        <span>
          {strategy.totals.trades === 0
            ? waitingForTradeCopy(strategy.methodId)
            : `${strategy.totals.trades} trade${strategy.totals.trades === 1 ? "" : "s"} recorded.`}
        </span>
        <span>View strategy →</span>
      </div>
    </Link>
  );
}

function StoppedStrategyCard({
  strategy,
  methods,
  onDelete,
}: {
  strategy: Strategy;
  methods: Method[];
  onDelete: (id: string) => Promise<void>;
}) {
  const method = methods.find((item) => item.id === strategy.methodId);
  const description = methodSummary(method?.about, method?.description ?? null);

  return (
    <div className="cm-strategy">
      <div className="cm-strategy__top">
        <span className="cm-strategy__icon">
          <MethodIcon methodId={strategy.methodId} size={22} />
        </span>
        <div className="cm-strategy__body">
          <div className="cm-strategy__name">
            <h3>{strategy.name}</h3>
            <span className="cm-status cm-status--stopped">
              <span className="cm-dot" />
              STOPPED
            </span>
          </div>
          <div className="cm-strategy__meta">
            Method · {strategy.methodName}
            {strategy.coins.map((coin) => {
              const meta = coinMeta(methods, coin.slug);
              const ticker = meta?.ticker ?? meta?.symbol ?? coin.slug;
              return (
                <span key={coin.slug} className="cm-coinpill">
                  <CoinLogo slug={coin.slug} ticker={ticker} size="xs" />
                  {(meta?.name ?? ticker).toLowerCase()}
                </span>
              );
            })}
          </div>
          {description ? <p className="cm-strategy__desc">{description}</p> : null}
        </div>
        <div className={`cm-strategy__pnl${pnlToneClass(strategy.totals.totalNet)}`}>
          <b>{cardUsd(strategy.totals.totalNet)}</b>
          <span>{cardPct(strategy.totals.totalNet)} · after fees</span>
        </div>
      </div>
      <div className="cm-strategy__foot">
        <Link href={`/mock-trading/${strategy.id}`}>View strategy →</Link>
        <button type="button" className="cm-btn cm-btn--ghost" onClick={() => void onDelete(strategy.id)}>
          Delete
        </button>
      </div>
    </div>
  );
}

function NewStrategyForm({
  methods,
  methodId,
  onCancel,
  onCreated,
}: {
  methods: Method[];
  methodId: string;
  onCancel: () => void;
  onCreated: () => Promise<void>;
}) {
  const method = useMemo(
    () => methods.find((item) => item.id === methodId) ?? methods[0],
    [methods, methodId],
  );
  const defaultName = method?.name ? `${method.name} strategy` : "";
  const [name, setName] = useState(defaultName);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function toggle(slug: string) {
    setSelected((current) => {
      if (current.includes(slug)) return current.filter((item) => item !== slug);
      if (current.length >= 10) return current;
      return [...current, slug];
    });
  }

  async function submit() {
    setSaving(true);
    setError(null);
    const response = await fetch("/api/strategies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ methodId: method?.id, name, coins: selected }),
    });
    const json = (await response.json()) as { error?: string };
    setSaving(false);
    if (!response.ok) {
      setError(json.error ?? "Could not start strategy");
      return;
    }
    await onCreated();
  }

  return (
    <div className="cm-create" id="new-strategy-form">
      <h2 className="cm-h2" style={{ fontSize: 22, marginBottom: 8 }}>
        New {method?.name ?? ""} strategy
      </h2>
      <p className="cm-create__method">
        Method · {method?.name ?? "Selected method"}
      </p>
      <div className="cm-form" style={{ marginTop: 16 }}>
        <label>
          Name
          <input
            id="new-strategy-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <div className="cm-section__head">
          <label>Coins (up to 10)</label>
          <span className="cm-sub">{selected.length}/10</span>
        </div>
        <div className="cm-choice-grid">
          {(method?.coins ?? []).map((coin) => {
            const checked = selected.includes(coin.slug);
            return (
              <label key={coin.slug} className={`cm-choice${checked ? " is-checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(coin.slug)}
                />
                <CoinLogo slug={coin.slug} ticker={coin.ticker ?? coin.symbol} size="xs" />
                <span>{coin.name ?? coin.slug}</span>
              </label>
            );
          })}
        </div>

        {error && <p className="cm-banner cm-banner--error">{error}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="cm-btn cm-btn--primary" disabled={saving} onClick={() => void submit()}>
            Start
          </button>
          <button type="button" className="cm-btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
