/**
 * Seed Lockstep and create the five shared Mach subscriptions.
 * Re-running is safe: existing subscriptions are found by externalRef.
 * Does not register PUT /v1/webhook, so MACH_WEBHOOK_SECRET is left alone.
 *
 *   npx tsx scripts/setup-mach.ts
 */

import * as dotenv from "dotenv";
import { getMachDb } from "../src/lib/mach/db";
import { setupMach } from "../src/lib/mach/setup";

dotenv.config();

async function main() {
  const apiKey = process.env.MACH_API_KEY;
  if (!apiKey) {
    console.error("MACH_API_KEY environment variable is not set");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  await setupMach({
    db: getMachDb(),
    apiKey,
  });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "setup failed";
  console.error(message);
  process.exit(1);
});
