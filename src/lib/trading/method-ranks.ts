export const METHOD_PICKER_VIEW_SIZE = 6;
export const METHOD_RESULTS_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export type MethodPickerStats = {
  followerCount: number;
  return30d: number | null;
};

export type RankedMethod = {
  id: string;
  name?: string;
  followerCount?: number;
  return30d?: number | null;
};

function catalogueIndex(ids: string[], id: string): number {
  const index = ids.indexOf(id);
  return index === -1 ? ids.length : index;
}

/** Most popular: most active strategies, then catalogue order. */
export function rankPopularMethods(methods: RankedMethod[]): string[] {
  const ids = methods.map((method) => method.id);
  const anyFollowers = methods.some((method) => (method.followerCount ?? 0) > 0);
  return [...methods]
    .sort((a, b) => {
      if (anyFollowers) {
        const delta = (b.followerCount ?? 0) - (a.followerCount ?? 0);
        if (delta !== 0) return delta;
      }
      return catalogueIndex(ids, a.id) - catalogueIndex(ids, b.id);
    })
    .map((method) => method.id);
}

/**
 * Top results: best mock return after fees over the last 30 days.
 * Methods with no closed trades in that window follow, in catalogue order.
 */
export function rankResultMethods(methods: RankedMethod[]): string[] {
  const ids = methods.map((method) => method.id);
  const withData = methods.filter((method) => method.return30d != null);
  const withoutData = methods.filter((method) => method.return30d == null);
  withData.sort((a, b) => {
    const delta = (b.return30d ?? 0) - (a.return30d ?? 0);
    if (delta !== 0) return delta;
    return catalogueIndex(ids, a.id) - catalogueIndex(ids, b.id);
  });
  withoutData.sort((a, b) => catalogueIndex(ids, a.id) - catalogueIndex(ids, b.id));
  return [...withData, ...withoutData].map((method) => method.id);
}

export function visibleMethodIds(options: {
  methods: RankedMethod[];
  view: "popular" | "results" | "all";
  query: string;
  selectedId: string | null;
  expanded: boolean;
}): string[] {
  const query = options.query.trim().toLowerCase();
  const byId = new Map(options.methods.map((method) => [method.id, method]));
  const ranked =
    options.view === "results"
      ? rankResultMethods(options.methods)
      : options.view === "all" || options.expanded
        ? options.methods.map((method) => method.id)
        : rankPopularMethods(options.methods);

  const matched = ranked.filter((id) => {
    if (!query) return true;
    const name = byId.get(id)?.name ?? id;
    return name.toLowerCase().includes(query);
  });

  const limited =
    query || options.view === "all" || options.expanded
      ? matched
      : matched.slice(0, METHOD_PICKER_VIEW_SIZE);

  if (
    options.selectedId &&
    byId.has(options.selectedId) &&
    !limited.includes(options.selectedId) &&
    (!query ||
      (byId.get(options.selectedId)?.name ?? options.selectedId).toLowerCase().includes(query))
  ) {
    return [options.selectedId, ...limited];
  }
  return limited;
}
