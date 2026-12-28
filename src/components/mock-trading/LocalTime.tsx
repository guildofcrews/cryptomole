"use client";

import { formatLocalTime } from "./format-local";

export function LocalTime({ iso }: { iso: string | null | undefined }) {
  return <span>{formatLocalTime(iso)}</span>;
}
