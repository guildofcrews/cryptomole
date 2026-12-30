import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

function readSrc(relativePath: string) {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

describe("public page caching", () => {
  const listingPages: Array<[string, number]> = [
    ["src/app/page.tsx", 300],
    ["src/app/coins/page.tsx", 300],
    ["src/app/sources/page.tsx", 300],
    ["src/app/coin/[slug]/page.tsx", 300],
    ["src/app/category/[slug]/page.tsx", 300],
    ["src/app/advertise/page.tsx", 300],
    ["src/app/feed.xml/route.ts", 300],
    ["src/app/atom.xml/route.ts", 300],
  ];

  for (const [file, seconds] of listingPages) {
    it(`${file} uses ISR revalidate=${seconds} and is not force-dynamic`, () => {
      const source = readSrc(file);
      assert.match(source, new RegExp(`export const revalidate = ${seconds}`));
      assert.doesNotMatch(source, /force-dynamic/);
      assert.doesNotMatch(source, /cache:\s*["']no-store["']/);
    });
  }

  it("post pages revalidate hourly and are not force-dynamic", () => {
    const source = readSrc("src/app/post/[id]/page.tsx");
    assert.match(source, /export const revalidate = 3600/);
    assert.doesNotMatch(source, /force-dynamic/);
  });

  it("dynamic public segments opt into runtime ISR", () => {
    for (const file of [
      "src/app/coin/[slug]/page.tsx",
      "src/app/post/[id]/page.tsx",
      "src/app/category/[slug]/page.tsx",
    ]) {
      assert.match(readSrc(file), /export async function generateStaticParams/);
    }
  });

  it("listing pages do not opt into request-time searchParams", () => {
    assert.doesNotMatch(readSrc("src/app/coins/page.tsx"), /searchParams/);
    assert.doesNotMatch(readSrc("src/app/category/[slug]/page.tsx"), /searchParams/);
  });

  it("post mutations revalidate public paths", () => {
    assert.match(readSrc("src/app/api/posts/route.ts"), /revalidatePublicContent/);
    assert.match(readSrc("src/app/api/admin/approve/route.ts"), /revalidatePublicContent/);
  });

  it("keeps the root layout free of request-time auth so public pages stay cacheable", () => {
    const layout = readSrc("src/app/layout.tsx");
    assert.doesNotMatch(layout, /cookies\(/);
    assert.doesNotMatch(layout, /headers\(/);
    assert.doesNotMatch(layout, /from ["']next\/headers["']/);
    assert.doesNotMatch(layout, /getCurrentUser/);
    assert.match(layout, /HeaderAuth/);

    const headerAuth = readSrc("src/components/HeaderAuth.tsx");
    assert.match(headerAuth, /["']use client["']/);
    assert.match(headerAuth, /\/api\/me/);
    assert.match(headerAuth, /cache:\s*["']no-store["']/);
    assert.match(headerAuth, /credentials:\s*["']same-origin["']/);
  });

  it("keeps ingest, webhook, cron, and price routes dynamic", () => {
    assert.match(readSrc("src/app/api/cron/reconcile/route.ts"), /force-dynamic/);
    assert.match(readSrc("src/app/api/prices/route.ts"), /force-dynamic/);
    assert.match(readSrc("src/app/api/market/route.ts"), /force-dynamic/);
    assert.match(readSrc("src/app/api/posts/route.ts"), /validateApiKey/);
    assert.match(readSrc("src/app/api/webhooks/mach/route.ts"), /handleMachWebhook/);
    assert.match(readSrc("src/app/api/admin/revalidate-abouts/route.ts"), /force-dynamic/);
  });

  it("keeps method abouts on a five-minute cache that matches coin ISR", () => {
    assert.match(readSrc("src/lib/mach/about.ts"), /METHOD_ABOUT_REVALIDATE_SECONDS = 300/);
    assert.match(readSrc("src/app/coin/[slug]/page.tsx"), /export const revalidate = 300/);
    assert.match(readSrc("src/app/mock-trading/page.tsx"), /force-dynamic/);
    assert.match(readSrc("src/components/mock-trading/CoinMethodPanel.tsx"), /loadCachedMethodAbouts/);
  });
});
