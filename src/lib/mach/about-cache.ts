import { unstable_cache } from "next/cache";
import {
  METHOD_ABOUT_CACHE_KEY,
  METHOD_ABOUT_CACHE_TAG,
  METHOD_ABOUT_NEGATIVE_CACHE_SECONDS,
  METHOD_ABOUT_REVALIDATE_SECONDS,
  fallbackMethodAbout,
  fallbackMethodAbouts,
  fetchFlowAbout,
  type MethodAbout,
} from "./about";
import { MachClient } from "./client";
import { METHOD_CATALOGUE, type MethodCatalogueEntry } from "./methods";

export type LiveAboutStore = {
  read(methodId: string, now: number): Promise<MethodAbout | null>;
  write(methodId: string, about: MethodAbout, now: number): Promise<void>;
};

export type AboutCacheDeps = {
  now?: () => number;
  store: LiveAboutStore;
  negativeUntil?: Map<string, number>;
  fetchLive: (method: MethodCatalogueEntry) => Promise<MethodAbout | null>;
};

const negativeUntilDefault = new Map<string, number>();
let sharedClient: MachClient | null = null;
let sharedClientKey = "";

export function createMemoryAboutStore(
  ttlSeconds = METHOD_ABOUT_REVALIDATE_SECONDS,
): LiveAboutStore & { snapshot(): Record<string, MethodAbout> } {
  const live = new Map<string, { about: MethodAbout; expiresAt: number }>();
  return {
    async read(methodId, now) {
      const entry = live.get(methodId);
      if (!entry || entry.expiresAt <= now) {
        live.delete(methodId);
        return null;
      }
      return entry.about;
    },
    async write(methodId, about, now) {
      if (!about.live) return;
      live.set(methodId, { about, expiresAt: now + ttlSeconds * 1000 });
    },
    snapshot() {
      return Object.fromEntries([...live.entries()].map(([id, entry]) => [id, entry.about]));
    },
  };
}

export async function loadMethodAboutsWithCache(
  deps: AboutCacheDeps,
): Promise<Record<string, MethodAbout>> {
  const now = deps.now ?? Date.now;
  const negativeUntil = deps.negativeUntil ?? new Map<string, number>();
  const abouts = fallbackMethodAbouts();
  const startedAt = now();

  await Promise.all(
    METHOD_CATALOGUE.map(async (method) => {
      const cached = await deps.store.read(method.id, startedAt);
      if (cached?.live) {
        abouts[method.id] = cached;
        return;
      }

      if ((negativeUntil.get(method.id) ?? 0) > startedAt) {
        abouts[method.id] = fallbackMethodAbout(method.id);
        return;
      }

      try {
        const live = await deps.fetchLive(method);
        if (live?.live) {
          await deps.store.write(method.id, live, startedAt);
          abouts[method.id] = live;
          negativeUntil.delete(method.id);
          return;
        }
      } catch {
        // Fall through to the uncached fallback.
      }

      negativeUntil.set(
        method.id,
        startedAt + METHOD_ABOUT_NEGATIVE_CACHE_SECONDS * 1000,
      );
      abouts[method.id] = fallbackMethodAbout(method.id);
    }),
  );

  return abouts;
}

export async function loadCachedMethodAbouts(): Promise<Record<string, MethodAbout>> {
  try {
    return await loadProductionMethodAbouts();
  } catch (error) {
    console.error(
      "[method-about] cache load failed",
      error instanceof Error ? error.message : error,
    );
    return fallbackMethodAbouts();
  }
}

async function loadProductionMethodAbouts(): Promise<Record<string, MethodAbout>> {
  const abouts = fallbackMethodAbouts();
  const startedAt = Date.now();

  await Promise.all(
    METHOD_CATALOGUE.map(async (method) => {
      if ((negativeUntilDefault.get(method.id) ?? 0) > startedAt) {
        abouts[method.id] = fallbackMethodAbout(method.id);
        return;
      }

      try {
        const live = await readLiveAboutFromNextCache(method);
        if (live?.live) {
          abouts[method.id] = live;
          negativeUntilDefault.delete(method.id);
          return;
        }
      } catch {
        // Fall through to the uncached fallback.
      }

      negativeUntilDefault.set(
        method.id,
        startedAt + METHOD_ABOUT_NEGATIVE_CACHE_SECONDS * 1000,
      );
      abouts[method.id] = fallbackMethodAbout(method.id);
    }),
  );

  return abouts;
}

async function readLiveAboutFromNextCache(
  method: MethodCatalogueEntry,
): Promise<MethodAbout | null> {
  try {
    return await unstable_cache(
      async () => {
        const about = await fetchLiveAbout(method);
        if (!about?.live) {
          throw new Error("about not live");
        }
        return about;
      },
      [METHOD_ABOUT_CACHE_KEY, method.id],
      {
        revalidate: METHOD_ABOUT_REVALIDATE_SECONDS,
        tags: [METHOD_ABOUT_CACHE_TAG],
      },
    )();
  } catch {
    return null;
  }
}

async function fetchLiveAbout(method: MethodCatalogueEntry): Promise<MethodAbout | null> {
  const apiKey = process.env.MACH_API_KEY ?? "";
  if (!apiKey.trim()) return null;
  try {
    return await fetchFlowAbout(clientFor(apiKey), method.flowId);
  } catch {
    return null;
  }
}

function clientFor(apiKey: string): MachClient {
  if (!sharedClient || sharedClientKey !== apiKey) {
    sharedClient = new MachClient({ apiKey });
    sharedClientKey = apiKey;
  }
  return sharedClient;
}
