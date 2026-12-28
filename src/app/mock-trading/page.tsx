import type { Metadata } from "next";
import { MockTradingHome } from "@/components/mock-trading/MockTradingHome";
import { pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Mock trading | cryptomole",
  description:
    "Follow simulated Lockstep mock trades on the coins you pick. Simulated results, not financial advice.",
  path: "/mock-trading",
});

export default async function MockTradingPage({
  searchParams,
}: {
  searchParams: Promise<{ signin?: string }>;
}) {
  const { signin } = await searchParams;
  return <MockTradingHome signin={signin ?? null} />;
}
