import { parseSafeMarkdown, type SafeMarkdownBlock } from "@/lib/safe-markdown";
import type { MethodAbout } from "./about-view";

export type GlanceTile = {
  label: string;
  value: string;
  tone?: "up" | "down";
};

export type AboutTabId = "run" | "calc" | "dec" | "set";

export type AboutTab = {
  id: AboutTabId;
  label: string;
  blocks: SafeMarkdownBlock[];
};

const TAB_LABELS: Record<AboutTabId, string> = {
  run: "How it runs",
  calc: "Calculations",
  dec: "Decisions",
  set: "Settings",
};

function headingTab(heading: string): AboutTabId | null {
  const text = heading.trim().toLowerCase();
  if (text === "how it works" || text === "how it runs") return "run";
  if (text.includes("calculation") || text.includes("families")) return "calc";
  if (text.includes("decision")) return "dec";
  if (text.includes("setting")) return "set";
  return null;
}

export function aboutTabs(about: MethodAbout | undefined): AboutTab[] {
  if (!about?.details?.trim()) return [];
  const buckets: Record<AboutTabId, SafeMarkdownBlock[]> = {
    run: [],
    calc: [],
    dec: [],
    set: [],
  };
  let current: AboutTabId = "run";
  for (const block of parseSafeMarkdown(about.details)) {
    if (block.type === "heading") {
      const mapped = headingTab(block.text);
      if (mapped) {
        current = mapped;
        continue;
      }
      current = "run";
      buckets.run.push(block);
      continue;
    }
    buckets[current].push(block);
  }
  return (["run", "calc", "dec", "set"] as AboutTabId[])
    .filter((id) => buckets[id].length > 0)
    .map((id) => ({ id, label: TAB_LABELS[id], blocks: buckets[id] }));
}

export function parseDefItem(
  item: string,
): { term: string; tag: string | null; text: string } | null {
  const match = /^\*\*([^*]+)\*\*(?:\s*\(([^)]+)\))?\s*:\s*(.+)$/.exec(item.trim());
  if (!match) return null;
  return { term: match[1], tag: match[2] ?? null, text: match[3] };
}

function aboutText(about: MethodAbout | undefined): string {
  if (!about) return "";
  return [about.summary, ...about.steps.flatMap((step) => [step.title, step.text]), about.details ?? ""]
    .filter(Boolean)
    .join("\n");
}

function firstMatch(text: string, pattern: RegExp): RegExpExecArray | null {
  return pattern.exec(text);
}

/** Key numbers already present in the Mach about. Empty when none can be read. */
export function aboutGlance(
  about: MethodAbout | undefined,
  methodId?: string,
): GlanceTile[] {
  const text = aboutText(about);
  if (!text.trim()) return [];
  const tiles: GlanceTile[] = [];

  const everyMinutes = firstMatch(text, /every\s+(\d+)\s+minutes?/i);
  if (everyMinutes) {
    tiles.push({ label: "Checks every", value: `${everyMinutes[1]} min` });
  } else if (/every minute/i.test(text)) {
    tiles.push({ label: "Checks every", value: "1 min" });
  }

  const rsiMethod =
    methodId === "rsi" ||
    /relative strength index|hourly RSI|RSI\(14\)/i.test(text);
  if (rsiMethod) {
    const window = firstMatch(text, /(?:last|over the last)\s+(\d+)\s+hours/i);
    if (window) tiles.push({ label: "RSI window", value: `${window[1]} hours` });
    const long = firstMatch(text, /(?:up through|below)\s+(\d+)/i);
    const short = firstMatch(text, /(?:down through|above)\s+(\d+)/i);
    if (long) tiles.push({ label: "Go long", value: `RSI ↑ ${long[1]}`, tone: "up" });
    if (short) tiles.push({ label: "Go short", value: `RSI ↓ ${short[1]}`, tone: "down" });
    const exit = firstMatch(text, /RSI reaches\s+(\d+)/i);
    if (exit) tiles.push({ label: "Exit", value: `RSI at ${exit[1]}` });
  } else if (
    methodId === "ema-trend" ||
    (/\bEMA\s*20\b/i.test(text) && /\bEMA\s*50\b/i.test(text) && !/families/i.test(text))
  ) {
    tiles.push({ label: "Averages", value: "EMA 20 / 50" });
  }

  const stopAtr = firstMatch(text, /stop is\s+([\d.]+)\s+ATR/i);
  const stopQuarter = /stop is a quarter ATR/i.test(text);
  const stopPct = firstMatch(text, /(?:stop|0\.25% against|closes at)\s*(?:at\s*)?(0\.25%)/i);
  if (stopAtr) tiles.push({ label: "Stop", value: `${stopAtr[1]} ATR` });
  else if (stopQuarter) tiles.push({ label: "Stop", value: "0.25 ATR" });
  else if (stopPct || /0\.25%/.test(text)) {
    if (/0\.25%/.test(text) && /either way|against|target or stop/i.test(text)) {
      tiles.push({ label: "Stop", value: "0.25%" });
    }
  }

  const targetAtr =
    firstMatch(text, /target(?:\s+is)?\s+([\d.]+)\s+ATR/i) ||
    firstMatch(text, /target[^.]*?([\d.]+)\s+ATR/i);
  if (targetAtr) tiles.push({ label: "Target", value: `${targetAtr[1]} ATR` });
  else if (/0\.25%/.test(text) && /target or stop|moves 0\.25%/i.test(text)) {
    tiles.push({ label: "Target", value: "0.25%" });
  }

  const hours = firstMatch(text, /after\s+(\d+)\s+hours/i);
  if (hours) tiles.push({ label: "Time limit", value: `${hours[1]} hours` });
  else if (/end of the UTC day|23:59 UTC/i.test(text)) {
    tiles.push({ label: "Time limit", value: "UTC day" });
  }

  if (/0\.1%\s+fee/i.test(text)) {
    tiles.push({ label: "Fee", value: "0.1% a side" });
  }

  return tiles;
}

export function waitingForTradeCopy(methodId: string): string {
  if (methodId === "lockstep") {
    return "Waiting for the first divergence. Trades will appear here as they open.";
  }
  return "Waiting for the first signal. Trades will appear here as they open.";
}
