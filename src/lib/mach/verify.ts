import { createHmac, timingSafeEqual } from "node:crypto";
import { MACH_WEBHOOK_TOLERANCE_SECONDS } from "./constants";

/**
 * Standard Webhooks signature check over the exact raw body.
 * HMAC-SHA256 of `<webhook-id>.<webhook-timestamp>.<raw body>`, key is the
 * base64 secret after the `whsec_` prefix. Any `v1` signature may match.
 */
export function verifyMachWebhook(
  rawBody: string,
  headers: { get(name: string): string | null },
  secret: string,
  nowMs: number = Date.now(),
): boolean {
  const id = headers.get("webhook-id");
  const timestampHeader = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestampHeader || !signatures || !secret.trim()) return false;

  const timestamp = Number(timestampHeader);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(nowMs / 1000 - timestamp) > MACH_WEBHOOK_TOLERANCE_SECONDS) return false;

  const key = Buffer.from(secret.trim().replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;

  const expected = createHmac("sha256", key)
    .update(`${id}.${timestampHeader}.${rawBody}`)
    .digest();

  return signatures.split(" ").some((part) => {
    if (!part) return false;
    const [version, encoded] = part.split(",");
    if (version !== "v1" || !encoded) return false;
    const got = Buffer.from(encoded, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
