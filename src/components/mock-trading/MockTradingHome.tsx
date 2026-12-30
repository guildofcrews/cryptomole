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
import { MethodAboutExtras } from "./MethodAboutExtras";
import {
  methodSteps,
  methodSummary,
  type MethodAbout,
} from "@/lib/mach/about-view";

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

export function MockTradingHome({ signin }: { signin: string | null }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [methods, setMethods] = useState<Method[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [tab, setTab] = useState<"running" | "stopped">("running");
  const [stepMethodId, setStepMethodId] = useState("lockstep");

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
  const liveAbouts = methods.some((method) => method.about?.live);
  const stepMethod =
    methods.find((method) => method.id === stepMethodId) ??
    methods.find((method) => method.id === "lockstep") ??
    methods[0];
  const steps = methodSteps(liveAbouts ? stepMethod?.about : undefined);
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
    <div className="cm-main cm-main--tight">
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
        {user ? (
          <button
            type="button"
            className="cm-btn cm-btn--primary"
            onClick={() => setShowNew(true)}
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
        ) : user === null ? (
          <a href={googleSignInHref("/mock-trading")} className="cm-btn cm-btn--primary">
            Sign in
          </a>
        ) : null}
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

      {liveAbouts && methods.length > 1 ? (
        <label className="cm-about-method">
          Method
          <select
            value={stepMethod?.id ?? "lockstep"}
            onChange={(event) => setStepMethodId(event.target.value)}
          >
            {methods.map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <section
        className="cm-steps"
        aria-label={liveAbouts && stepMethod ? `How ${stepMethod.name} works` : "How Lockstep works"}
      >
        {steps.map((step, index) => (
          <div key={`${step.title}-${index}`} className="cm-step">
            <span className="cm-step__num">{String(index + 1).padStart(2, "0")}</span>
            <div>
              <div className="cm-step__title">{step.title}</div>
              <p>{step.text}</p>
            </div>
          </div>
        ))}
      </section>

      {liveAbouts && stepMethod ? <MethodAboutExtras about={stepMethod.about} /> : null}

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
          showNew={showNew}
          setShowNew={setShowNew}
          onDelete={removeStrategy}
          onCreated={async () => {
            setShowNew(false);
            await load();
          }}
        />
      ) : (
        <SignedOutView methods={methods} />
      )}

      <p className="cm-note">
        Simulated results, not financial advice. These are standard rules, not tuned for profit.
      </p>
    </div>
  );
}

function SignedOutView({ methods }: { methods: Method[] }) {
  return (
    <>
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

      {methods.map((method) => (
        <section key={method.id} className="cm-section">
          <div className="cm-section__head">
            <div className="cm-section__title">
              <h2 className="cm-h2">{method.name} overview</h2>
            </div>
            <span className="cm-sub">{method.coins.length} visible coins</span>
          </div>
          {methodSummary(method.about, method.description) ? (
            <p className="cm-sub">{methodSummary(method.about, method.description)}</p>
          ) : null}
          <MethodAboutExtras about={method.about} />
          {method.coins.length === 0 ? (
            <div className="cm-empty">Visible coins will appear here once the method is loaded.</div>
          ) : (
            <div className="cm-coin-grid">
              {method.coins.map((coin) => {
                const statusLabel = coinStatusLabel(coin.status);
                return (
                  <Link key={coin.slug} href={`/coin/${coin.slug}`} className="cm-coin-tile">
                    <span className="cm-coin__top">
                      <span className="cm-coin__id">
                        <CoinLogo
                          slug={coin.slug}
                          ticker={coin.ticker ?? coin.symbol}
                          size="md"
                        />
                        <span className="cm-coin__name">{coin.name ?? coin.slug}</span>
                      </span>
                    </span>
                    <span className="cm-sub">
                      {coin.ticker ?? coin.symbol}
                      {statusLabel ? ` · ${statusLabel}` : ""}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      ))}

      {methods.length === 0 && (
        <div className="cm-empty">Method results will show here when a method is available.</div>
      )}
    </>
  );
}

function SignedInView({
  methods,
  active,
  stopped,
  tab,
  setTab,
  showNew,
  setShowNew,
  onDelete,
  onCreated,
}: {
  methods: Method[];
  active: Strategy[];
  stopped: Strategy[];
  tab: "running" | "stopped";
  setTab: (value: "running" | "stopped") => void;
  showNew: boolean;
  setShowNew: (value: boolean) => void;
  onDelete: (id: string) => Promise<void>;
  onCreated: () => Promise<void>;
}) {
  const visible = tab === "running" ? active : stopped;

  return (
    <>
      {showNew && (
        <NewStrategyPanel methods={methods} onCancel={() => setShowNew(false)} onCreated={onCreated} />
      )}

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
            <div className="cm-empty">
              No active strategies yet. Start one to follow mock trades on your coins.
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
  const liveSummary = method?.about?.live ? methodSummary(method.about, method.description) : "";

  return (
    <Link href={`/mock-trading/${strategy.id}`} className="cm-strategy">
      <div className="cm-strategy__top">
        <div className="cm-strategy__id">
          <span className="cm-strategy__icon">
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 16c4 0 4-8 8-8s4 8 10 8" />
              <path d="M3 8c4 0 4 8 8 8" />
            </svg>
          </span>
          <div>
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
            {liveSummary ? (
              <p className="cm-sub" style={{ marginTop: 8 }}>
                {liveSummary}
              </p>
            ) : null}
          </div>
        </div>
        <div className="cm-strategy__pnl">
          <b>{formatUsdPnl(strategy.totals.totalNet)}</b>
          <span>
            {formatPctPnl(strategy.totals.totalNet)} · after fees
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
            ? "Waiting for the first divergence. Trades will appear here as they open."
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
  return (
    <div className="cm-strategy">
      <div className="cm-strategy__top">
        <div className="cm-strategy__id">
          <span className="cm-strategy__icon">
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 16c4 0 4-8 8-8s4 8 10 8" />
              <path d="M3 8c4 0 4 8 8 8" />
            </svg>
          </span>
          <div>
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
          </div>
        </div>
        <div className="cm-strategy__pnl">
          <b>{formatUsdPnl(strategy.totals.totalNet)}</b>
          <span>{formatPctPnl(strategy.totals.totalNet)} · after fees</span>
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

function NewStrategyPanel({
  methods,
  onCancel,
  onCreated,
}: {
  methods: Method[];
  onCancel: () => void;
  onCreated: () => Promise<void>;
}) {
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const [name, setName] = useState(methods[0]?.name ? `${methods[0].name} strategy` : "");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const method = useMemo(
    () => methods.find((item) => item.id === methodId) ?? methods[0],
    [methods, methodId],
  );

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
    <div className="cm-card">
      <h2 className="cm-h2" style={{ fontSize: 22, marginBottom: 16 }}>
        New strategy
      </h2>
      <div className="cm-form">
        <label>
          Method
          <select
            value={method?.id ?? ""}
            onChange={(event) => setMethodId(event.target.value)}
          >
            {methods.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        {methodSummary(method?.about, method?.description) ? (
          <p className="cm-sub">{methodSummary(method?.about, method?.description)}</p>
        ) : null}
        <MethodAboutExtras about={method?.about} />

        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} />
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
