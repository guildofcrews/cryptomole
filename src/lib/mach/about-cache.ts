import { unstable_cache } from "next/cache";
import {
  METHOD_ABOUT_REVALIDATE_SECONDS,
  loadMethodAbouts,
  type MethodAbout,
} from "./about";

const loadCached = unstable_cache(
  async () => loadMethodAbouts(),
  ["method-abouts-v1"],
  { revalidate: METHOD_ABOUT_REVALIDATE_SECONDS },
);

export async function loadCachedMethodAbouts(): Promise<Record<string, MethodAbout>> {
  try {
    return await loadCached();
  } catch (error) {
    console.error(
      "[method-about] cache load failed",
      error instanceof Error ? error.message : error,
    );
    return loadMethodAbouts();
  }
}
