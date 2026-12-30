import { MACH_API_BASE } from "./constants";

export type MachFetch = typeof fetch;

export type MachClientOptions = {
  apiKey: string;
  fetchImpl?: MachFetch;
  baseUrl?: string;
  now?: () => number;
};

type TokenState = {
  accessToken: string;
  expiresAtMs: number;
};

const TOKEN_REFRESH_SKEW_MS = 60_000;

/**
 * Server-side Mach API client. Exchanges MACH_API_KEY for a short-lived
 * access token and sends that token on every other call. Never logs secrets.
 */
export class MachClient {
  private readonly apiKey: string;
  private readonly fetchImpl: MachFetch;
  private readonly baseUrl: string;
  private readonly now: () => number;
  private token: TokenState | null = null;

  constructor(options: MachClientOptions) {
    if (!options.apiKey.trim()) {
      throw new Error("MACH_API_KEY is not set");
    }
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = (options.baseUrl ?? MACH_API_BASE).replace(/\/$/, "");
    this.now = options.now ?? Date.now;
  }

  async getJson(path: string, search?: Record<string, string>): Promise<unknown> {
    const response = await this.request("GET", path, { search });
    return readJson(response);
  }

  async getJsonAllowingErrors(
    path: string,
    search?: Record<string, string>,
  ): Promise<{ status: number; body: unknown }> {
    const response = await this.request("GET", path, { search, allowError: true });
    return { status: response.status, body: await readJson(response) };
  }

  async postJson(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
    const response = await this.request("POST", path, { body });
    return { status: response.status, body: await readJson(response) };
  }

  async request(
    method: string,
    path: string,
    opts: {
      search?: Record<string, string>;
      body?: unknown;
      retried?: boolean;
      allowError?: boolean;
    } = {},
  ): Promise<Response> {
    const token = await this.accessToken();
    const url = this.url(path, opts.search);
    const headers = new Headers({
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    });
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(opts.body);
    }

    const response = await this.fetchImpl(url, { method, headers, body });
    if (response.status === 401 && !opts.retried) {
      this.token = null;
      return this.request(method, path, { ...opts, retried: true });
    }
    if (!response.ok && !opts.allowError) {
      throw new Error(`Mach ${method} ${path} failed with ${response.status}`);
    }
    return response;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAtMs - TOKEN_REFRESH_SKEW_MS > this.now()) {
      return this.token.accessToken;
    }

    const response = await this.fetchImpl(`${this.baseUrl}/v1/auth/token`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) {
      throw new Error(`Mach token exchange failed with ${response.status}`);
    }

    const payload = asRecord(await readJson(response));
    const accessToken = typeof payload?.accessToken === "string" ? payload.accessToken : "";
    if (!accessToken) {
      throw new Error("Mach token exchange returned no accessToken");
    }

    const expiresAt =
      typeof payload?.expiresAt === "string" ? Date.parse(payload.expiresAt) : Number.NaN;
    this.token = {
      accessToken,
      expiresAtMs: Number.isFinite(expiresAt) ? expiresAt : this.now() + 30 * 60 * 1000,
    };
    return accessToken;
  }

  private url(path: string, search?: Record<string, string>): string {
    const url = new URL(path.startsWith("http") ? path : `${this.baseUrl}${path}`);
    if (search) {
      for (const [key, value] of Object.entries(search)) {
        url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Mach returned a non-JSON body");
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
