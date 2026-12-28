export type AttributionTrade = {
  status: string;
  slug: string;
  methodId: string;
  entryTime: Date;
};

export type AttributionStrategy = {
  methodId: string;
  stoppedAt: Date | null;
};

export type AttributionWindow = {
  slug: string;
  addedAt: Date;
  removedAt: Date | null;
};

/**
 * A trade counts for a strategy when it is not voided, opened on a coin while
 * that coin was in the strategy, and opened before the strategy stopped.
 * Open trades that started inside a window still count after the coin is
 * removed or the strategy is stopped.
 */
export function tradeBelongsToStrategy(
  trade: AttributionTrade,
  strategy: AttributionStrategy,
  windows: AttributionWindow[],
): boolean {
  if (trade.status === "voided") return false;
  if (trade.methodId !== strategy.methodId) return false;
  if (strategy.stoppedAt && !(trade.entryTime < strategy.stoppedAt)) return false;

  return windows.some((window) => {
    if (window.slug !== trade.slug) return false;
    if (trade.entryTime < window.addedAt) return false;
    if (window.removedAt && !(trade.entryTime < window.removedAt)) return false;
    return true;
  });
}
