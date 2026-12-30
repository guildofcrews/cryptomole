import { MachClient, type MachFetch } from "./client";
import { METHOD_CATALOGUE } from "./methods";
import {
  LOCKSTEP_FALLBACK_STEPS,
  type MethodAbout,
  type MethodAboutStep,
} from "./about-view";

export const METHOD_ABOUT_REVALIDATE_SECONDS = 300;
export const METHOD_ABOUT_NEGATIVE_CACHE_SECONDS = 60;
export const METHOD_ABOUT_CACHE_KEY = "method-abouts-v2";
export const METHOD_ABOUT_CACHE_TAG = "method-abouts";

export type { MethodAbout, MethodAboutStep };
export { LOCKSTEP_FALLBACK_STEPS };

export function fallbackMethodAbout(methodId: string): MethodAbout {
  const method = METHOD_CATALOGUE.find((entry) => entry.id === methodId);
  return {
    summary: method?.description ?? "",
    steps: LOCKSTEP_FALLBACK_STEPS,
    details: null,
    limits: [],
    live: false,
  };
}

export function fallbackMethodAbouts(): Record<string, MethodAbout> {
  return Object.fromEntries(
    METHOD_CATALOGUE.map((method) => [method.id, fallbackMethodAbout(method.id)]),
  );
}

export function parseFlowAbout(payload: unknown): MethodAbout | null {
  const root = asRecord(payload);
  if (!root) return null;
  if (root.about === null || root.about === undefined) return null;
  const about = asRecord(root.about);
  if (!about) return null;

  const summary = asTrimmed(about.summary);
  if (!summary) return null;

  const steps = Array.isArray(about.steps)
    ? about.steps
        .map((step) => {
          const row = asRecord(step);
          const title = asTrimmed(row?.title);
          const text = asTrimmed(row?.text);
          if (!title || !text) return null;
          return { title, text };
        })
        .filter((step): step is MethodAboutStep => step !== null)
        .slice(0, 4)
    : [];

  const limits = Array.isArray(about.limits)
    ? about.limits
        .map((item) => asTrimmed(item))
        .filter((item): item is string => item !== null)
        .slice(0, 6)
    : [];

  const details = typeof about.details === "string" && about.details.trim() ? about.details : null;

  return {
    summary,
    steps: steps.length >= 2 ? steps : LOCKSTEP_FALLBACK_STEPS,
    details,
    limits,
    live: true,
  };
}

export async function fetchFlowAbout(
  client: MachClient,
  flowId: string,
): Promise<MethodAbout | null> {
  try {
    const { status, body } = await client.getJsonAllowingErrors(`/v1/flows/${flowId}/about`);
    if (status === 404 || status < 200 || status >= 300) return null;
    return parseFlowAbout(body);
  } catch {
    return null;
  }
}

export async function loadMethodAbouts(options: {
  apiKey?: string;
  fetchImpl?: MachFetch;
} = {}): Promise<Record<string, MethodAbout>> {
  const abouts = fallbackMethodAbouts();
  const apiKey = options.apiKey ?? process.env.MACH_API_KEY ?? "";
  if (!apiKey.trim()) return abouts;

  let client: MachClient;
  try {
    client = new MachClient({ apiKey, fetchImpl: options.fetchImpl });
  } catch {
    return abouts;
  }

  const results = await Promise.all(
    METHOD_CATALOGUE.map(async (method) => {
      const about = await fetchFlowAbout(client, method.flowId);
      return [method.id, about ?? fallbackMethodAbout(method.id)] as const;
    }),
  );

  for (const [id, about] of results) abouts[id] = about;
  return abouts;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}
