import lockstepCoinsJson from "./lockstep-coins.json";
import {
  LOCKSTEP_GROUP_COUNT,
  LOCKSTEP_METHOD_ID,
  LOCKSTEP_VENUE,
} from "./constants";

export type LockstepCoin = {
  pair: string;
  ticker: string;
  slug: string;
  liquidity: "liquid" | "thin";
  group: number;
};

export type LockstepGroup = {
  groupNo: number;
  label: string;
  externalRef: string;
  coins: string[];
};

export const LOCKSTEP_COINS = lockstepCoinsJson as LockstepCoin[];

export function lockstepGroups(coins: LockstepCoin[] = LOCKSTEP_COINS): LockstepGroup[] {
  const groups: LockstepGroup[] = [];
  for (let groupNo = 1; groupNo <= LOCKSTEP_GROUP_COUNT; groupNo += 1) {
    const members = coins.filter((coin) => coin.group === groupNo);
    groups.push({
      groupNo,
      label: `Group ${groupNo}`,
      externalRef: `${LOCKSTEP_METHOD_ID}/group-${groupNo}`,
      coins: members.map((coin) => coin.pair),
    });
  }
  return groups;
}

export function lockstepCoinRows(coins: LockstepCoin[] = LOCKSTEP_COINS) {
  return coins.map((coin) => ({
    methodId: LOCKSTEP_METHOD_ID,
    slug: coin.slug,
    symbol: coin.pair,
    venue: LOCKSTEP_VENUE,
    groupNo: coin.group,
    visible: coin.liquidity === "liquid",
    liquidity: coin.liquidity,
  }));
}
