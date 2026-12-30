import Link from "next/link";
import { LocalTime } from "./LocalTime";
import { tryGetTradingDb } from "@/lib/trading/db";
import { coinMethodResults } from "@/lib/trading/queries";
import { fallbackMethodAbout, fallbackMethodAbouts } from "@/lib/mach/about";
import { loadCachedMethodAbouts } from "@/lib/mach/about-cache";
import { methodSummary } from "@/lib/mach/about-view";
import { MethodAboutExtras } from "./MethodAboutExtras";
import {
  coinStatusLabel,
  formatEntryReasons,
  formatExitReason,
  formatFeeRate,
  formatTradeSide,
  formatPctPnl,
  formatUsdPnl,
  formatWinRate,
  pnlClass,
} from "@/lib/trading/format";

export async function CoinMethodPanel({ slug }: { slug: string }) {
  const db = tryGetTradingDb();
  if (!db) return null;

  let methods: Awaited<ReturnType<typeof coinMethodResults>> = [];
  let abouts: Awaited<ReturnType<typeof loadCachedMethodAbouts>> = fallbackMethodAbouts();
  try {
    const [loadedMethods, loadedAbouts] = await Promise.all([
      coinMethodResults(db, slug),
      loadCachedMethodAbouts().catch((error) => {
        console.error(
          "[coin-panel] failed to load method about",
          error instanceof Error ? error.message : error,
        );
        return fallbackMethodAbouts();
      }),
    ]);
    methods = loadedMethods;
    abouts = loadedAbouts;
  } catch (error) {
    console.error("[coin-panel] failed to load mock trading", error instanceof Error ? error.message : error);
    return null;
  }

  if (methods.length === 0) return null;

  return (
    <section className="mb-8">
      {methods.map((method) => {
        const statusLabel = coinStatusLabel(method.status);
        const feeRate = method.recentTrades.find((trade) => trade.feeRate !== null)?.feeRate ?? 0.001;
        const about = abouts[method.id] ?? fallbackMethodAbout(method.id);
        const summary = about.live ? methodSummary(about, method.description) : method.description;
        return (
          <div key={method.id} className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-ui-accent mb-1">
                  {method.name} mock trading
                </p>
                <h2 className="text-lg font-semibold text-white">Simulated results on this coin</h2>
                {summary ? (
                  <p className="text-sm text-ui-muted mt-1">{summary}</p>
                ) : null}
                {about.live && about.limits.length > 0 ? (
                  <div className="mt-3">
                    <MethodAboutExtras about={{ ...about, details: null }} />
                  </div>
                ) : null}
              </div>
              {statusLabel && (
                <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-200 border border-amber-500/20">
                  {statusLabel}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
              <div>
                <div className="text-xs text-ui-muted mb-1">Status</div>
                <div className="text-sm font-medium text-white capitalize">{method.status ?? "unknown"}</div>
              </div>
              <div>
                <div className="text-xs text-ui-muted mb-1">Win rate</div>
                <div className="text-sm font-medium text-white">{formatWinRate(method.winRate)}</div>
              </div>
              <div>
                <div className="text-xs text-ui-muted mb-1">Total P&amp;L</div>
                <div className={`text-sm font-medium ${pnlClass(method.totalNet)}`}>
                  {formatUsdPnl(method.totalNet)}{" "}
                  <span className="text-ui-muted">{formatPctPnl(method.totalNet)}</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-ui-muted mb-1">Closed trades</div>
                <div className="text-sm font-medium text-white">{method.tradeCount}</div>
              </div>
            </div>

            {method.recentTrades.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ui-muted">
                      <th className="pb-2 font-medium">Side</th>
                      <th className="pb-2 font-medium">P&amp;L</th>
                      <th className="pb-2 font-medium">Closed</th>
                      <th className="pb-2 font-medium">Why entered</th>
                      <th className="pb-2 font-medium">Why closed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {method.recentTrades.map((trade) => (
                      <tr key={trade.tradeId} className="border-t border-white/5">
                        <td className="py-2 text-white">{formatTradeSide(trade.side)}</td>
                        <td className={`py-2 font-medium ${pnlClass(trade.net)}`}>
                          {formatUsdPnl(trade.net)}{" "}
                          <span className="text-ui-muted font-normal">{formatPctPnl(trade.net)}</span>
                        </td>
                        <td className="py-2 text-ui-muted">
                          <LocalTime iso={trade.exitTime} />
                        </td>
                        <td className="py-2 text-ui-muted">{formatEntryReasons(trade.reasons)}</td>
                        <td className="py-2 text-ui-muted">{formatExitReason(trade.exitReason)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-ui-muted">No closed mock trades on this coin yet.</p>
            )}

            <p className="text-xs text-ui-muted mt-4">
              {formatFeeRate(feeRate)}. Simulated results, not financial advice. These are standard
              rules, not tuned for profit. Shorts are mock shorts.{" "}
              <Link href="/mock-trading" className="text-ui-accent hover:text-white">
                Follow {method.name} in Mock trading
              </Link>
            </p>
          </div>
        );
      })}
    </section>
  );
}
