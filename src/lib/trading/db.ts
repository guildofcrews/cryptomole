import { getMachDb, type MachDatabase } from "@/lib/mach/db";

export type TradingDatabase = MachDatabase;

export function getTradingDb(): TradingDatabase {
  return getMachDb();
}

export function tryGetTradingDb(): TradingDatabase | null {
  if (!process.env.DATABASE_URL) return null;
  try {
    return getTradingDb();
  } catch (error) {
    console.error("[trading] database unavailable", error instanceof Error ? error.message : error);
    return null;
  }
}
