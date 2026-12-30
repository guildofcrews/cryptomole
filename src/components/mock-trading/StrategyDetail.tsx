"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  coinStatusLabel,
  formatEntryReasons,
  formatExitReason,
  formatFeeRate,
  formatTradeSide,
  formatHoldMinutes,
  formatPctPnl,
  formatUsdPnl,
  formatWinRate,
  pnlTone,
} from "@/lib/trading/format";
import { AUTH_CHANGED_EVENT } from "@/lib/auth/header";
import { CoinLogo } from "@/components/CoinLogo";
import { LocalTime } from "./LocalTime";
import { MethodAboutExtras } from "./MethodAboutExtras";
import { methodSummary, type MethodAbout } from "@/lib/mach/about-view";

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
  reasons: string[] | null;
};

type MethodCoin = { slug: string; name: string | null };
type Method = {
  id: string;
  description: string | null;
  about?: MethodAbout;
  coins: MethodCoin[];
};

function pnlClass(net: number | null | undefined): string {
  const tone = pnlTone(net);
  if (tone === "win") return "cm-up";
  if (tone === "loss") return "cm-down";
  return "cm-sub";
}

export function StrategyDetail({ id }: { id: string }) {
  const router = useRouter();
  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [openTrades, setOpenTrades] = useState<Trade[]>([]);
  const [closedTrades, setClosedTrades] = useState<Trade[]>([]);
  const [availableCoins, setAvailableCoins] = useState<MethodCoin[]>([]);
  const [method, setMethod] = useState<Method | null>(null);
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
      const json = (await methodsRes.json()) as { methods: Method[] };
      const nextMethod = json.methods.find((item) => item.id === strategyJson.strategy.methodId) ?? null;
      setMethod(nextMethod);
      setAvailableCoins(nextMethod?.coins ?? []);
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
      <div className="cm-main cm-main--tight">
        <p className="cm-banner cm-banner--error">{error}</p>
        <Link href="/mock-trading">Back to mock trading</Link>
      </div>
    );
  }

  if (!strategy) {
    return (
      <div className="cm-main cm-main--tight">
        <div className="cm-card" style={{ textAlign: "center" }}>
          <div className="spinner mx-auto mb-3" />
          <p className="cm-sub">Loading strategy...</p>
        </div>
      </div>
    );
  }

  const feeRate = closedTrades.find((trade) => trade.feeRate !== null)?.feeRate ?? 0.001;

  return (
    <div className="cm-main cm-main--tight">
      <Link href="/mock-trading" className="cm-sub">
        Back to mock trading
      </Link>

      <header className="cm-pagehead">
        <div className="cm-pagehead__text">
          <div className="cm-eyebrow">{strategy.methodName}</div>
          <h1 className="cm-h1 cm-h1--page">{strategy.name}</h1>
          <p className="cm-lede" style={{ textTransform: "capitalize" }}>
            {strategy.status}
          </p>
          {method?.about?.live ? (
            <p className="cm-sub" style={{ marginTop: 8 }}>
              {methodSummary(method.about, method.description)}
            </p>
          ) : null}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {strategy.status === "active" && (
            <>
              <button type="button" className="cm-btn" onClick={() => setEditing((value) => !value)}>
                Edit
              </button>
              <button type="button" className="cm-btn" onClick={() => void stop()}>
                Stop
              </button>
            </>
          )}
          {strategy.status === "stopped" && (
            <button type="button" className="cm-btn" onClick={() => void remove()}>
              Delete
            </button>
          )}
        </div>
      </header>

      {error && <div className="cm-banner cm-banner--error">{error}</div>}

      <MethodAboutExtras about={method?.about} />

      {editing && strategy.status === "active" && (
        <div className="cm-card">
          <div className="cm-form">
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="cm-choice-grid">
              {availableCoins.map((coin) => {
                const checked = selected.includes(coin.slug);
                return (
                  <label key={coin.slug} className={`cm-choice${checked ? " is-checked" : ""}`}>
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
        </div>
      )}

      <div className="cm-strategy__meta">
        {strategy.coins.map((coin) => {
          const statusLabel = coinStatusLabel(coin.status);
          return (
            <span key={coin.slug} className="cm-coinpill">
              <CoinLogo slug={coin.slug} ticker={coin.slug} size="xs" />
              {coin.slug}
              {statusLabel ? ` · ${statusLabel}` : ""}
            </span>
          );
        })}
      </div>

      <div className="cm-kpis">
        <Stat label="Trades" value={String(strategy.totals.trades)} />
        <Stat
          label="Wins / losses / flat"
          value={`${strategy.totals.wins} / ${strategy.totals.losses} / ${strategy.totals.flat}`}
        />
        <Stat label="Win rate" value={formatWinRate(strategy.totals.winRate)} />
        <Stat
          label="Total P&L"
          value={`${formatUsdPnl(strategy.totals.totalNet)} ${formatPctPnl(strategy.totals.totalNet)}`}
          className={pnlClass(strategy.totals.totalNet)}
        />
        <Stat label="Avg hold" value={formatHoldMinutes(strategy.totals.avgHoldMinutes)} />
        <Stat label="Open trades" value={String(strategy.totals.openTrades)} />
      </div>

      <section className="cm-section">
        <h2 className="cm-h2">Open trades</h2>
        {openTrades.length === 0 ? (
          <div className="cm-empty">No open trades.</div>
        ) : (
          <TradeTable trades={openTrades} closed={false} />
        )}
      </section>

      <section className="cm-section">
        <h2 className="cm-h2">Closed trades</h2>
        {closedTrades.length === 0 ? (
          <div className="cm-empty">No closed trades yet.</div>
        ) : (
          <TradeTable trades={closedTrades} closed />
        )}
      </section>

      <p className="cm-note">
        {formatFeeRate(feeRate)}. Simulated results, not financial advice. These are standard rules,
        not tuned for profit. Totals use a pretend $1,000 per trade. Shorts are mock shorts.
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
    <div className="cm-kpi">
      <div className="cm-kpi__label">{label}</div>
      <div className={`cm-kpi__value ${className ?? ""}`}>{value}</div>
    </div>
  );
}

function TradeTable({ trades, closed }: { trades: Trade[]; closed: boolean }) {
  return (
    <div className="cm-card" style={{ padding: 0, overflowX: "auto" }}>
      <table className="cm-table">
        <thead>
          <tr>
            <th>Coin</th>
            <th>Side</th>
            <th>Entry</th>
            <th>Why entered</th>
            {closed && <th>Exit</th>}
            <th>Hold</th>
            {closed && <th>P&amp;L</th>}
            {closed && <th>Why closed</th>}
          </tr>
        </thead>
        <tbody>
          {trades.map((trade) => (
            <tr key={trade.tradeId}>
              <td>
                <Link href={`/coin/${trade.slug}`}>{trade.slug}</Link>
              </td>
              <td>{formatTradeSide(trade.side)}</td>
              <td className="cm-sub">
                <LocalTime iso={trade.entryTime} />
                {trade.entryPrice !== null ? ` · ${trade.entryPrice}` : ""}
              </td>
              <td className="cm-sub">{formatEntryReasons(trade.reasons)}</td>
              {closed && (
                <td className="cm-sub">
                  <LocalTime iso={trade.exitTime} />
                  {trade.exitPrice !== null ? ` · ${trade.exitPrice}` : ""}
                </td>
              )}
              <td className="cm-sub">{formatHoldMinutes(trade.holdMinutes)}</td>
              {closed && (
                <td className={pnlClass(trade.net)}>
                  {formatUsdPnl(trade.net)} {formatPctPnl(trade.net)}
                </td>
              )}
              {closed && <td className="cm-sub">{formatExitReason(trade.exitReason)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
