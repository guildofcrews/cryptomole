import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "@/db/schema";

// The HTTP Neon driver cannot interleave a dedupe insert with the apply
// queries. Interactive transactions use the websocket Pool. Node 22+ provides
// WebSocket; older runtimes use the ws package.
if (typeof WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws as unknown as typeof WebSocket;
}

export type MachDatabase = NeonDatabase<typeof schema>;

let pool: Pool | undefined;
let database: MachDatabase | undefined;

export function getMachDb(): MachDatabase {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Please set it in your .env file.",
    );
  }

  if (!database) {
    pool = new Pool({ connectionString });
    database = drizzle(pool, { schema });
  }

  return database;
}
