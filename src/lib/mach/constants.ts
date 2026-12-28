/** Standard Webhooks tolerance. Timestamps further than this from now are rejected. */
export const MACH_WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

/**
 * How long a CloudEvent id stays in webhook_events.
 * Mach replays up to 30 days; 45 days leaves room for a late replay to still dedupe.
 */
export const WEBHOOK_EVENT_RETENTION_DAYS = 45;
