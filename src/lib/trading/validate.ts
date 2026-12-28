export const MAX_STRATEGY_COINS = 10;
export const MAX_ACTIVE_STRATEGIES = 3;
export const MAX_STRATEGY_NAME = 80;

export type ValidationError = {
  status: 400 | 409;
  error: string;
};

export function normalizeStrategyName(name: unknown): string | ValidationError {
  if (typeof name !== "string") return { status: 400, error: "Name is required" };
  const trimmed = name.trim();
  if (!trimmed) return { status: 400, error: "Name is required" };
  if (trimmed.length > MAX_STRATEGY_NAME) {
    return { status: 400, error: `Name must be ${MAX_STRATEGY_NAME} characters or fewer` };
  }
  return trimmed;
}

export function normalizeCoinSlugs(coins: unknown): string[] | ValidationError {
  if (!Array.isArray(coins)) return { status: 400, error: "Coins are required" };
  const slugs = coins
    .filter((coin): coin is string => typeof coin === "string")
    .map((coin) => coin.trim())
    .filter(Boolean);
  const unique = [...new Set(slugs)];
  if (unique.length === 0) return { status: 400, error: "Pick at least one coin" };
  if (unique.length > MAX_STRATEGY_COINS) {
    return { status: 400, error: `Pick at most ${MAX_STRATEGY_COINS} coins` };
  }
  if (unique.length !== slugs.length) {
    return { status: 400, error: "Coins must be unique" };
  }
  return unique;
}

export function assertVisibleCoins(
  slugs: string[],
  visibleSlugs: Iterable<string>,
): ValidationError | null {
  const visible = new Set(visibleSlugs);
  const hidden = slugs.filter((slug) => !visible.has(slug));
  if (hidden.length > 0) {
    return { status: 400, error: "Coins must be visible coins of the method" };
  }
  return null;
}

export function assertActiveCap(activeCount: number): ValidationError | null {
  if (activeCount >= MAX_ACTIVE_STRATEGIES) {
    return {
      status: 409,
      error: `You can have at most ${MAX_ACTIVE_STRATEGIES} active strategies`,
    };
  }
  return null;
}

export function assertDeleteStopped(status: string): ValidationError | null {
  if (status !== "stopped") {
    return { status: 409, error: "Stop the strategy before deleting it" };
  }
  return null;
}

export function isValidationError(value: unknown): value is ValidationError {
  return Boolean(
    value &&
      typeof value === "object" &&
      "status" in value &&
      "error" in value &&
      typeof (value as ValidationError).error === "string",
  );
}
