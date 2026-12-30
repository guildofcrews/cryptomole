/** Standard Webhooks tolerance. Timestamps further than this from now are rejected. */
export const MACH_WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

/**
 * How long a CloudEvent id stays in webhook_events.
 * Mach replays up to 30 days; 45 days leaves room for a late replay to still dedupe.
 */
export const WEBHOOK_EVENT_RETENTION_DAYS = 45;

export const MACH_API_BASE = "https://api.mach.ai";

export const LOCKSTEP_METHOD_ID = "lockstep";
export const LOCKSTEP_FLOW_ID = "flow-9e4763ed-64ab-4e1d-8731-deeb269af553";
export const LOCKSTEP_METHOD_NAME = "Lockstep";
export const LOCKSTEP_SUBSCRIPTION_MODEL = "shared";
export const LOCKSTEP_VENUE = "binance";
export const LOCKSTEP_GROUP_COUNT = 5;

/** Catch-up overlap so a late webhook and the next cron still see the same records. */
export const RECONCILE_OVERLAP_MS = 15 * 60 * 1000;

export const LOCKSTEP_RECORD_COLLECTIONS = ["trades", "coin_status"] as const;
export const TA_RECORD_COLLECTIONS = ["trades", "views"] as const;

/** Re-read a week of trades so a later stored row cannot hide an earlier gap. */
export const TRADE_CATCHUP_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

export type TradeSource = "webhook" | "reconcile";
