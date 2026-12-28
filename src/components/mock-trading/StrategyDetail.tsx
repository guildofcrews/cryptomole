"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  coinStatusLabel,
  formatExitReason,
  formatFeeRate,
  formatHoldMinutes,
  formatPctPnl,
  formatUsdPnl,
  formatWinRate,
  pnlClass,
} from "@/lib/trading/format";
import { AUTH_CHANGED_EVENT } from "@/lib/auth/header";
import { LocalTime } from "./LocalTime";

type Strategy = {
  id: string;
  name: string;
  methodId: string;
  methodName: string;
  status: string;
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
  };
};

type Trade = {
  tradeId: string;
  slug: string;
  side: string;
  entryTime: string;
  entryPrice: number | null;
  exitTime: string | null;
  exitPrice: number | null;
  exitReason: string | null;
  net: number | null;
  feeRate: number | null;
  holdMinutes: number | null;
};

type MethodCoin = { slug: string; name: string | null };

export function StrategyDetail({ id }: { id: string }) {
  const router = useRouter();
  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [openTrades, setOpenTrades] = useState<Trade[]>([]);
  const [closedTrades, setClosedTrades] = useState<Trade[]>([]);
  const [availableCoins, setAvailableCoins] = useState<MethodCoin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    const me = await fetch("/api/me");
    if (me.status === 401) {
      router.replace("/mock-trading");
      return;
    }
    const strategyRes = await fetch(`/api/strategies/${id}`);
    if (strategyRes.status === 404) {
      setError("Strategy not found");
      return;
    }
    if (!strategyRes.ok) {
      setError("Could not load strategy");
      return;
    }
    const strategyJson = (await strategyRes.json()) as { strategy: Strategy };
    setStrategy(strategyJson.strategy);
    setName(strategyJson.strategy.name);
    setSelected(strategyJson.strategy.coins.map((coin) => coin.slug));

    const [openRes, closedRes, methodsRes] = await Promise.all([
      fetch(`/api/strategies/${id}/open`),
      fetch(`/api/strategies/${id}/trades`),
      fetch("/api/methods"),
    ]);
    if (openRes.ok) {
      const json = (await openRes.json()) as { trades: Trade[] };
      setOpenTrades(json.trades ?? []);
    }
    if (closedRes.ok) {
      const json = (await closedRes.json()) as { trades: Trade[] };
      setClosedTrades(json.trades ?? []);
    }
    if (methodsRes.ok) {
      const json = (await methodsRes.json()) as {
        methods: { id: string; coins: MethodCoin[] }[];
      };
      const method = json.methods.find((item) => item.id === strategyJson.strategy.methodId);
      setAvailableCoins(method?.coins ?? []);
    }
  }, [id, router]);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      if (cancelled) return;
      await load();
    }
    void refresh();
    function onAuthChanged() {
      void refresh();
    }
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    const timer = window.setInterval(() => {
      void refresh();
    }, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
      window.clearInterval(timer);
    };
  }, [load]);

  async function saveEdits() {
    const response = await fetch(`/api/strategies/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, coins: selected }),
    });
    const json = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(json.error ?? "Could not save changes");
      return;
    }
    setEditing(false);
    await load();
  }

  async function stop() {
    const response = await fetch(`/api/strategies/${id}/stop`, { method: "POST" });
    if (!response.ok) {
      const json = (await response.json()) as { error?: string };
      setError(json.error ?? "Could not stop strategy");
      return;
    }
    await load();
  }

  async function remove() {
    const response = await fetch(`/api/strategies/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const json = (await response.json()) as { error?: string };
      setError(json.error ?? "Could not delete strategy");
      return;
    }
    router.push("/mock-trading");
  }

  if (error && !strategy) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-rose-300">{error}</p>
        <Link href="/mock-trading" className="text-ui-accent text-sm">
          Back to mock trading
        </Link>
      </div>
    );
  }

  if (!strategy) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="card p-8 text-center">
          <div className="spinner mx-auto mb-3" />
          <p className="text-ui-muted text-sm">Loading strategy...</p>
        </div>
      </div>
    );
  }

  const feeRate = closedTrades.find((trade) => trade.feeRate !== null)?.feeRate ?? 0.001;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8">
      <Link href="/mock-trading" className="inline-flex text-sm text-ui-muted hover:text-white mb-6">
        Back to mock trading
      </Link>

      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-ui-accent mb-2">{strategy.methodName}</p>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">{strategy.name}</h1>
            <p className="text-sm text-ui-muted mt-1 capitalize">{strategy.status}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {strategy.status === "active" && (
              <>
                <button type="button" className="cm-btn cm-btn--secondary" onClick={() => setEditing((value) => !value)}>
                  Edit
                </button>
                <button type="button" className="cm-btn cm-btn--ghost" onClick={() => void stop()}>
                  Stop
                </button>
              </>
            )}
            {strategy.status === "stopped" && (
              <button type="button" className="cm-btn cm-btn--ghost" onClick={() => void remove()}>
                Delete
              </button>
            )}
          </div>
        </div>
      </header>

      {error && <div className="card p-4 mb-6 text-sm text-rose-300">{error}</div>}

      {editing && strategy.status === "active" && (
        <div className="card p-5 mb-6">
          <label className="block text-sm text-ui-muted mb-2">Name</label>
          <input
            className="w-full mb-4 rounded-xl bg-[#0d1117] border border-[#30363d] px-3 py-2 text-white"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="grid sm:grid-cols-2 gap-2 mb-4">
            {availableCoins.map((coin) => {
              const checked = selected.includes(coin.slug);
              return (
                <label key={coin.slug} className="flex items-center gap-2 text-sm text-ui-muted">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelected((current) => {
                        if (current.includes(coin.slug)) return current.filter((item) => item !== coin.slug);
                        if (current.length >= 10) return current;
                        return [...current, coin.slug];
                      })
                    }
                  />
                  {coin.name ?? coin.slug}
                </label>
              );
            })}
          </div>
          <button type="button" className="cm-btn cm-btn--primary" onClick={() => void saveEdits()}>
            Save
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {strategy.coins.map((coin) => {
          const statusLabel = coinStatusLabel(coin.status);
          return (
            <span
              key={coin.slug}
              className="px-2.5 py-1 rounded-full text-xs bg-white/[0.05] text-ui-muted border border-white/10"
            >
              {coin.slug}
              {statusLabel ? ` · ${statusLabel}` : ""}
            </span>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
        <Stat label="Trades" value={String(strategy.totals.trades)} />
        <Stat label="Wins / losses / flat" value={`${strategy.totals.wins} / ${strategy.totals.losses} / ${strategy.totals.flat}`} />
        <Stat label="Win rate" value={formatWinRate(strategy.totals.winRate)} />
        <Stat
          label="Total P&L"
          value={`${formatUsdPnl(strategy.totals.totalNet)} ${formatPctPnl(strategy.totals.totalNet)}`}
          className={pnlClass(strategy.totals.totalNet)}
        />
        <Stat label="Avg hold" value={formatHoldMinutes(strategy.totals.avgHoldMinutes)} />
        <Stat label="Open trades" value={String(strategy.totals.openTrades)} />
      </div>

      <section className="mb-8">
        <h2 className="text-lg font-semibold text-white mb-4">Open trades</h2>
        {openTrades.length === 0 ? (
          <div className="card p-5 text-sm text-ui-muted">No open trades.</div>
        ) : (
          <TradeTable trades={openTrades} closed={false} />
        )}
      </section>

      <section className="mb-6">
        <h2 className="text-lg font-semibold text-white mb-4">Closed trades</h2>
        {closedTrades.length === 0 ? (
          <div className="card p-5 text-sm text-ui-muted">No closed trades yet.</div>
        ) : (
          <TradeTable trades={closedTrades} closed />
        )}
      </section>

      <p className="text-xs text-ui-muted">
        {formatFeeRate(feeRate)}. Simulated results, not financial advice. Totals use a pretend $1,000
        per trade.
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ui-muted mb-1">{label}</div>
      <div className={`text-sm font-medium ${className ?? "text-white"}`}>{value}</div>
    </div>
  );
}

function TradeTable({ trades, closed }: { trades: Trade[]; closed: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ui-muted">
            <th className="px-4 py-3 font-medium">Coin</th>
            <th className="px-4 py-3 font-medium">Side</th>
            <th className="px-4 py-3 font-medium">Entry</th>
            {closed && <th className="px-4 py-3 font-medium">Exit</th>}
            <th className="px-4 py-3 font-medium">Hold</th>
            {closed && <th className="px-4 py-3 font-medium">P&amp;L</th>}
            {closed && <th className="px-4 py-3 font-medium">Why</th>}
          </tr>
        </thead>
        <tbody>
          {trades.map((trade) => (
            <tr key={trade.tradeId} className="border-t border-white/5">
              <td className="px-4 py-3">
                <Link href={`/coin/${trade.slug}`} className="text-ui-accent hover:text-white">
                  {trade.slug}
                </Link>
              </td>
              <td className="px-4 py-3 capitalize text-white">{trade.side}</td>
              <td className="px-4 py-3 text-ui-muted">
                <LocalTime iso={trade.entryTime} />
                {trade.entryPrice !== null ? ` · ${trade.entryPrice}` : ""}
              </td>
              {closed && (
                <td className="px-4 py-3 text-ui-muted">
                  <LocalTime iso={trade.exitTime} />
                  {trade.exitPrice !== null ? ` · ${trade.exitPrice}` : ""}
                </td>
              )}
              <td className="px-4 py-3 text-ui-muted">{formatHoldMinutes(trade.holdMinutes)}</td>
              {closed && (
                <td className={`px-4 py-3 font-medium ${pnlClass(trade.net)}`}>
                  {formatUsdPnl(trade.net)} {formatPctPnl(trade.net)}
                </td>
              )}
              {closed && (
                <td className="px-4 py-3 text-ui-muted">{formatExitReason(trade.exitReason)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
