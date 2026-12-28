import type { Metadata } from "next";
import { StrategyDetail } from "@/components/mock-trading/StrategyDetail";
import { pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Strategy | Mock trading | cryptomole",
  description: "Open and closed mock trades for this strategy. Simulated results, not financial advice.",
  path: "/mock-trading",
});

export default async function StrategyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StrategyDetail id={id} />;
}
