import { NextResponse } from "next/server";

/**
 * Retired first-party tracker. Cached clients may still POST here;
 * return 204 without reading the body or touching Neon.
 * Pageviews are collected by Vercel Web Analytics instead.
 */
function noContent() {
  return new NextResponse(null, { status: 204 });
}

export async function POST() {
  return noContent();
}

export async function GET() {
  return noContent();
}
