"use client";

import { useState } from "react";

interface CoinLogoProps {
  slug: string;
  ticker: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const sizeClass: Record<NonNullable<CoinLogoProps["size"]>, string> = {
  xs: "cm-logo cm-logo--xs",
  sm: "cm-logo cm-logo--sm",
  md: "cm-logo",
  lg: "cm-logo cm-logo--lg",
  xl: "cm-logo cm-logo--lg",
};

export function CoinLogo({ slug, ticker, size = "md", className = "" }: CoinLogoProps) {
  const [hasError, setHasError] = useState(false);
  const classes = `${sizeClass[size]} ${className}`.trim();

  if (hasError) {
    return (
      <span className={classes} aria-hidden="true">
        {ticker.slice(0, 3).toUpperCase()}
      </span>
    );
  }

  return (
    // Coin logos are local static files loaded the same way as the rest of the app.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/coin-logos/${slug}.png`}
      alt=""
      className={classes}
      onError={() => setHasError(true)}
    />
  );
}

export function CoinLogoFallback({ ticker, size = "md", className = "" }: Omit<CoinLogoProps, "slug">) {
  return (
    <span className={`${sizeClass[size]} ${className}`.trim()} aria-hidden="true">
      {ticker.slice(0, 3).toUpperCase()}
    </span>
  );
}
