export const TRADE_NOTIONAL_USD = 1000;

export function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Dollar P&L on a pretend $1,000 per trade. Truncate toward zero so 0.000525 → +$0.52. */
export function pnlDollars(net: number): number {
  const raw = net * TRADE_NOTIONAL_USD;
  const scaled = raw * 100;
  const nudged = scaled + (scaled >= 0 ? 1e-8 : -1e-8);
  return Math.trunc(nudged) / 100;
}

export function formatUsdPnl(net: number | null | undefined): string {
  if (net === null || net === undefined || !Number.isFinite(net)) return "—";
  const dollars = pnlDollars(net);
  const abs = Math.abs(dollars).toFixed(2);
  if (dollars > 0) return `+$${abs}`;
  if (dollars < 0) return `-$${abs}`;
  return `$${abs}`;
}

export function formatPctPnl(net: number | null | undefined): string {
  if (net === null || net === undefined || !Number.isFinite(net)) return "—";
  const pct = net * 100;
  const abs = Math.abs(pct);
  const digits = abs >= 1 ? 2 : abs >= 0.1 ? 3 : 4;
  const formatted = abs.toFixed(digits);
  if (pct > 0) return `+${formatted}%`;
  if (pct < 0) return `-${formatted}%`;
  return `${formatted}%`;
}

export function pnlTone(net: number | null | undefined): "win" | "loss" | "flat" {
  if (net === null || net === undefined || !Number.isFinite(net) || net === 0) return "flat";
  return net > 0 ? "win" : "loss";
}

export function pnlClass(net: number | null | undefined): string {
  const tone = pnlTone(net);
  if (tone === "win") return "text-emerald-400";
  if (tone === "loss") return "text-rose-400";
  return "text-ui-muted";
}

export function formatFeeRate(feeRate: number | null | undefined): string {
  if (feeRate === null || feeRate === undefined || !Number.isFinite(feeRate)) {
    return "After fees";
  }
  const pct = feeRate * 100;
  const formatted = pct.toFixed(2);
  return `After fees (${formatted}% per side)`;
}

export function formatTradeSide(side: string | null | undefined): string {
  if (side === "short") return "Mock short";
  if (side === "long") return "Long";
  return side?.trim() ? side : "—";
}

export function formatEntryReasons(reasons: string[] | null | undefined): string {
  if (!reasons || reasons.length === 0) return "—";
  return reasons.map(plainEntryReason).join(" ");
}

export function plainEntryReason(reason: string): string {
  const text = reason.trim();
  if (!text) return reason;

  const rsi = text.match(
    /^RSI\(14\) turned (up|down) through (30|70):\s*([\d.]+) to ([\d.]+) on the 1h close$/i,
  );
  if (rsi) {
    return `RSI turned ${rsi[1].toLowerCase()} through ${rsi[2]} (${rsi[3]} to ${rsi[4]}) on the 1-hour close`;
  }

  const ema = text.match(
    /^EMA 20 crossed (above|below) EMA 50 on the 1h close$/i,
  );
  if (ema) {
    return `The 20-period average crossed ${ema[1].toLowerCase()} the 50-period average on the 1-hour close`;
  }

  return text
    .replace(/\b1h\b/g, "1-hour")
    .replace(/\b15m\b/g, "15-minute")
    .replace(/\bEMA 20\b/g, "the 20-period average")
    .replace(/\bEMA 50\b/g, "the 50-period average");
}

export function formatExitReason(reason: string | null | undefined): string {
  switch (reason) {
    case "target":
      return "target";
    case "stop":
      return "stop";
    case "time":
      return "end of day";
    case "rule":
      return "rule";
    case "halt":
      return "trading halted";
    default:
      return reason?.trim() ? reason : "—";
  }
}

export function formatHoldMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "—";
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function formatWinRate(winRate: number | null | undefined): string {
  if (winRate === null || winRate === undefined || !Number.isFinite(winRate)) return "—";
  return `${(winRate * 100).toFixed(1)}%`;
}

export function coinStatusLabel(status: string | null | undefined): string | null {
  if (!status || status === "trading") return null;
  return `No new trades: ${status}`;
}
