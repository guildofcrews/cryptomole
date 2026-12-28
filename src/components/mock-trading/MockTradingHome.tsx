"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  coinStatusLabel,
  formatFeeRate,
  formatPctPnl,
  formatUsdPnl,
  formatWinRate,
  pnlClass,
} from "@/lib/trading/format";
import { AUTH_CHANGED_EVENT, notifyAuthChanged } from "@/lib/auth/header";
import { LocalTime } from "./LocalTime";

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

export function MockTradingHome({ signin }: { signin: string | null }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [methods, setMethods] = useState<Method[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);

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
  const lockstep = methods[0];

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setStrategies([]);
    notifyAuthChanged();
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
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-wide text-ui-accent mb-2">Mock trading</p>
        <h1 className="text-2xl sm:text-3xl font-semibold text-white mb-3">
          Follow a method on the coins you pick
        </h1>
        <p className="text-ui-muted leading-relaxed">
          Mock Trading lets you follow simulated trades from a research method such as Lockstep.
          Lockstep compares each coin with a basket of majors and opens a mock trade when they
          diverge. Results use a pretend $1,000 per trade. Simulated results, not financial advice.
        </p>
      </header>

      {signin === "unavailable" && (
        <div className="card p-4 mb-6 text-sm text-amber-200">
          Sign-in is not available yet. You can still browse the public Lockstep overview.
        </div>
      )}
      {signin === "denied" || signin === "invalid" ? (
        <div className="card p-4 mb-6 text-sm text-rose-300">
          Google sign-in did not complete. Try again.
        </div>
      ) : null}
      {error && <div className="card p-4 mb-6 text-sm text-rose-300">{error}</div>}

      {user === undefined ? (
        <div className="card p-8 text-center">
          <div className="spinner mx-auto mb-3" />
          <p className="text-ui-muted text-sm">Loading mock trading...</p>
        </div>
      ) : user ? (
        <SignedInView
          user={user}
          methods={methods}
          active={active}
          stopped={stopped}
          showNew={showNew}
          setShowNew={setShowNew}
          onLogout={logout}
          onDelete={removeStrategy}
          onCreated={async () => {
            setShowNew(false);
            await load();
          }}
        />
      ) : (
        <SignedOutView methods={methods} lockstep={lockstep} />
      )}
    </div>
  );
}

function SignedOutView({ methods, lockstep }: { methods: Method[]; lockstep?: Method }) {
  return (
    <>
      <div className="card card-cta p-6 mb-8">
        <h2 className="text-lg font-semibold text-white mb-2">Sign in to start a strategy</h2>
        <p className="text-sm text-ui-muted mb-4">
          Choose Lockstep, name the strategy, and pick up to 10 visible coins. Open and closed mock
          trades appear as the method makes them.
        </p>
        <a href="/api/auth/google?returnTo=/mock-trading" className="cm-btn cm-btn--primary">
          Sign in with Google
        </a>
      </div>

      {methods.map((method) => (
        <section key={method.id} className="mb-8">
          <div className="flex items-end justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-white">{method.name} overview</h2>
              {method.description && (
                <p className="text-sm text-ui-muted mt-1">{method.description}</p>
              )}
            </div>
            <span className="text-xs text-ui-muted">{method.coins.length} visible coins</span>
          </div>
          {method.coins.length === 0 ? (
            <div className="card p-6 text-sm text-ui-muted">
              Visible coins will appear here once the method is loaded.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {method.coins.map((coin) => {
                const statusLabel = coinStatusLabel(coin.status);
                return (
                  <Link
                    key={coin.slug}
                    href={`/coin/${coin.slug}`}
                    className="card p-4 hover:border-white/20"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-white font-medium">{coin.name ?? coin.slug}</div>
                        <div className="text-xs text-ui-muted">{coin.ticker ?? coin.symbol}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs capitalize text-ui-muted">{coin.status ?? "unknown"}</div>
                        {statusLabel && (
                          <div className="text-xs text-amber-200 mt-1">{statusLabel}</div>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      ))}

      {!lockstep && methods.length === 0 && (
        <div className="card p-6 text-sm text-ui-muted">
          Lockstep results will show here when the method is available.
        </div>
      )}
    </>
  );
}

function SignedInView({
  user,
  methods,
  active,
  stopped,
  showNew,
  setShowNew,
  onLogout,
  onDelete,
  onCreated,
}: {
  user: User;
  methods: Method[];
  active: Strategy[];
  stopped: Strategy[];
  showNew: boolean;
  setShowNew: (value: boolean) => void;
  onLogout: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreated: () => Promise<void>;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="text-sm text-ui-muted">
          Signed in as <span className="text-white">{user.name ?? user.email}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" className="cm-btn cm-btn--secondary" onClick={() => setShowNew(true)}>
            New strategy
          </button>
          <button type="button" className="cm-btn cm-btn--ghost" onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      </div>

      {showNew && (
        <NewStrategyPanel methods={methods} onCancel={() => setShowNew(false)} onCreated={onCreated} />
      )}

      <section className="mb-10">
        <h2 className="text-lg font-semibold text-white mb-4">My strategies</h2>
        {active.length === 0 ? (
          <div className="card p-6 text-sm text-ui-muted">
            No active strategies yet. Start one to follow mock trades on your coins.
          </div>
        ) : (
          <div className="grid gap-4">
            {active.map((strategy) => (
              <StrategyCard key={strategy.id} strategy={strategy} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold text-white mb-4">Stopped</h2>
        {stopped.length === 0 ? (
          <div className="card p-6 text-sm text-ui-muted">Stopped strategies will stay here with their history.</div>
        ) : (
          <div className="grid gap-4">
            {stopped.map((strategy) => (
              <div key={strategy.id} className="card p-5 opacity-70">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-white font-medium">{strategy.name}</div>
                    <div className="text-xs text-ui-muted mt-1">
                      {strategy.methodName} · {strategy.coins.map((coin) => coin.slug).join(", ")}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link href={`/mock-trading/${strategy.id}`} className="cm-btn cm-btn--ghost">
                      View
                    </Link>
                    <button
                      type="button"
                      className="cm-btn cm-btn--ghost"
                      onClick={() => void onDelete(strategy.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function StrategyCard({ strategy }: { strategy: Strategy }) {
  return (
    <Link href={`/mock-trading/${strategy.id}`} className="card p-5 block">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="text-white font-semibold">{strategy.name}</div>
          <div className="text-xs text-ui-muted mt-1">{strategy.methodName}</div>
        </div>
        <div className={`text-sm font-semibold ${pnlClass(strategy.totals.totalNet)}`}>
          {formatUsdPnl(strategy.totals.totalNet)}{" "}
          <span className="text-ui-muted font-normal">{formatPctPnl(strategy.totals.totalNet)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {strategy.coins.map((coin) => (
          <span
            key={coin.slug}
            className="px-2 py-1 rounded-full text-xs bg-white/[0.05] text-ui-muted border border-white/10"
          >
            {coin.slug}
            {coinStatusLabel(coin.status) ? ` · ${coin.status}` : ""}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div>
          <div className="text-xs text-ui-muted">Trades</div>
          <div className="text-white">{strategy.totals.trades}</div>
        </div>
        <div>
          <div className="text-xs text-ui-muted">Win rate</div>
          <div className="text-white">{formatWinRate(strategy.totals.winRate)}</div>
        </div>
        <div>
          <div className="text-xs text-ui-muted">Open</div>
          <div className="text-white">{strategy.totals.openTrades}</div>
        </div>
        <div>
          <div className="text-xs text-ui-muted">Last trade</div>
          <div className="text-white">
            <LocalTime iso={strategy.totals.lastTradeAt} />
          </div>
        </div>
      </div>
      <p className="text-xs text-ui-muted mt-4">{formatFeeRate(0.001)}. Simulated results, not financial advice.</p>
    </Link>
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
    <div className="card p-5 mb-8">
      <h2 className="text-lg font-semibold text-white mb-4">New strategy</h2>
      <label className="block text-sm text-ui-muted mb-2">Method</label>
      <select
        className="w-full mb-4 rounded-xl bg-[#0d1117] border border-[#30363d] px-3 py-2 text-white"
        value={method?.id ?? ""}
        onChange={(event) => setMethodId(event.target.value)}
      >
        {methods.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>

      <label className="block text-sm text-ui-muted mb-2">Name</label>
      <input
        className="w-full mb-4 rounded-xl bg-[#0d1117] border border-[#30363d] px-3 py-2 text-white"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />

      <div className="flex items-center justify-between mb-2">
        <label className="text-sm text-ui-muted">Coins (up to 10)</label>
        <span className="text-xs text-ui-muted">{selected.length}/10</span>
      </div>
      <div className="grid sm:grid-cols-2 gap-2 mb-4 max-h-64 overflow-y-auto">
        {(method?.coins ?? []).map((coin) => {
          const checked = selected.includes(coin.slug);
          return (
            <label
              key={coin.slug}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm cursor-pointer ${
                checked ? "border-ui-primary bg-ui-primary/10 text-white" : "border-white/10 text-ui-muted"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(coin.slug)}
              />
              <span>{coin.name ?? coin.slug}</span>
            </label>
          );
        })}
      </div>

      {error && <p className="text-sm text-rose-300 mb-3">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="cm-btn cm-btn--primary" disabled={saving} onClick={() => void submit()}>
          Start
        </button>
        <button type="button" className="cm-btn cm-btn--ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
