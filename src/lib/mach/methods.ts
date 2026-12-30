import { LOCKSTEP_COINS, type LockstepCoin } from "./coins";
import {
  LOCKSTEP_FLOW_ID,
  LOCKSTEP_GROUP_COUNT,
  LOCKSTEP_METHOD_ID,
  LOCKSTEP_METHOD_NAME,
  LOCKSTEP_SUBSCRIPTION_MODEL,
  LOCKSTEP_VENUE,
} from "./constants";

export type MethodCatalogueEntry = {
  id: string;
  flowId: string;
  name: string;
  description: string;
  subscriptionModel: string;
  agree?: number;
};

export const LOCKSTEP_DESCRIPTION =
  "Compares each coin with a basket of BTC, ETH, BNB and XRP on 1-minute candles and opens a mock trade when they diverge.";

/** Ten new methods: nine TA rules plus Agreement. Lockstep stays first. */
export const TA_METHODS: MethodCatalogueEntry[] = [
  {
    id: "ema-trend",
    flowId: "flow-e3d2e317-4589-4433-ac85-6e8391871484",
    name: "EMA trend",
    description:
      "On 1-hour candles, opens a mock long when the 20-period average crosses above the 50-period average, and a mock short on the opposite cross. It stays in a trade until that reverse cross.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "rsi",
    flowId: "flow-1e08c126-40ff-41f2-8db0-0802f41cff45",
    name: "RSI",
    description:
      "On 1-hour candles, opens a mock long when RSI(14) turns back up through 30. Closes at RSI 50, a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "bollinger",
    flowId: "flow-798baa97-8164-4b9d-8fde-a15effda907b",
    name: "Bollinger",
    description:
      "On 1-hour candles, after a squeeze, opens a mock long on a close above the upper band. Closes back across the middle band, at a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "vwap",
    flowId: "flow-07ce9937-84f5-4ed9-a914-4d42ffe480ed",
    name: "VWAP",
    description:
      "On 15-minute candles, opens a mock long when price closes back above the day's VWAP after four or more closes below it, on above-average volume. Closes back across VWAP, at a stop, a target, or after 12 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "volume-breakout",
    flowId: "flow-f7442937-cfd9-4c7d-8c51-b0802b63e70f",
    name: "Volume breakout",
    description:
      "On 1-hour candles, opens a mock long on a close above the 20-hour high with twice average volume. Closes back across that level, at a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "support-resistance",
    flowId: "flow-7cf461b4-bdaf-40a4-9ebc-8a8d122ff332",
    name: "Support/resistance",
    description:
      "On 1-hour candles, opens a mock long on the first close above a level touched two or more times. Closes back across the level, at a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "market-structure",
    flowId: "flow-cc44b3a7-fdf4-4ac7-9cc4-3031d01b5cae",
    name: "Market structure",
    description:
      "On 1-hour candles, after three or more falling swing highs, opens a mock long on a close above the last one. Closes through the latest opposite swing, at a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "liquidity-sweep",
    flowId: "flow-3e055894-90b7-4b36-a9cc-81bc23079fad",
    name: "Liquidity sweep",
    description:
      "On 1-hour candles, opens a mock long when price wicks below the 50-hour swing low and closes back above it. Closes at a stop beyond the wick, a target on the far side of the range, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "cvd-divergence",
    flowId: "flow-f34cd878-bafd-4f27-8f15-cad17be8af5d",
    name: "CVD divergence",
    description:
      "On 1-hour candles, opens a mock long when price makes a lower low while buying and selling pressure makes a higher low. Closes at a stop, a target, the opposite divergence, or after 48 hours.",
    subscriptionModel: "per_strategy",
  },
  {
    id: "agreement",
    flowId: "flow-5cc4b911-0537-48bb-a729-380c6ead9c27",
    name: "Agreement",
    description:
      "On 1-hour candles, opens a mock long when at least three of the six families (trend, momentum, volatility, value, volume, structure) agree. Closes when fewer than two agree, at a stop, a target, or after 48 hours.",
    subscriptionModel: "per_strategy",
    agree: 3,
  },
];

export const METHOD_CATALOGUE: MethodCatalogueEntry[] = [
  {
    id: LOCKSTEP_METHOD_ID,
    flowId: LOCKSTEP_FLOW_ID,
    name: LOCKSTEP_METHOD_NAME,
    description: LOCKSTEP_DESCRIPTION,
    subscriptionModel: LOCKSTEP_SUBSCRIPTION_MODEL,
  },
  ...TA_METHODS,
];

export const TA_STAKE = 1000;
export const TA_SIDES = "both";
export const AGREEMENT_AGREE = 3;

export function methodCoinRows(
  methodId: string,
  coins: LockstepCoin[] = LOCKSTEP_COINS,
) {
  return coins.map((coin) => ({
    methodId,
    slug: coin.slug,
    symbol: coin.pair,
    venue: LOCKSTEP_VENUE,
    groupNo: coin.group,
    visible: coin.liquidity === "liquid",
    liquidity: coin.liquidity,
  }));
}

export function methodGroups(methodId: string, coins: LockstepCoin[] = LOCKSTEP_COINS) {
  const groups: Array<{
    groupNo: number;
    label: string;
    externalRef: string;
    coins: string[];
  }> = [];
  for (let groupNo = 1; groupNo <= LOCKSTEP_GROUP_COUNT; groupNo += 1) {
    const members = coins.filter((coin) => coin.group === groupNo);
    groups.push({
      groupNo,
      label: `Group ${groupNo}`,
      externalRef: `${methodId}/group-${groupNo}`,
      coins: members.map((coin) => coin.pair),
    });
  }
  return groups;
}

export function taSubscriptionSettings(
  method: MethodCatalogueEntry,
  coins: string[],
): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    coins,
    stake: TA_STAKE,
    sides: TA_SIDES,
  };
  if (method.agree !== undefined) settings.agree = method.agree;
  return settings;
}

export function catalogueSortIndex(methodId: string): number {
  const index = METHOD_CATALOGUE.findIndex((method) => method.id === methodId);
  return index === -1 ? METHOD_CATALOGUE.length : index;
}
