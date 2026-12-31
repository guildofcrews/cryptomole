export function MethodIcon({
  methodId,
  size = 18,
}: {
  methodId: string;
  size?: number;
}) {
  const common = {
    "aria-hidden": true as const,
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (methodId === "rsi" || methodId === "cvd-divergence") {
    return (
      <svg {...common}>
        <path d="M3 7h18M3 17h18" strokeDasharray="2 3" />
        <path d="M3 14l4 4 4-9 4 3 3-7 3 4" />
      </svg>
    );
  }
  if (
    methodId === "bollinger" ||
    methodId === "support-resistance" ||
    methodId === "liquidity-sweep"
  ) {
    return (
      <svg {...common}>
        <path d="M3 6c5 0 6 4 9 4s4-4 9-4M3 18c5 0 6-4 9-4s4 4 9 4" />
        <path d="M3 12h4l2-1 3 2 3-2 2 1h4" />
      </svg>
    );
  }
  if (
    methodId === "ema-trend" ||
    methodId === "volume-breakout" ||
    methodId === "market-structure" ||
    methodId === "vwap" ||
    methodId === "agreement"
  ) {
    return (
      <svg {...common}>
        <path d="M3 17l6-6 4 4 8-8" />
        <path d="M15 7h6v6" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M3 16c4 0 4-8 8-8s4 8 10 8" />
      <path d="M3 8c4 0 4 8 8 8" />
    </svg>
  );
}
