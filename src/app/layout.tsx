import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { HeaderAuth } from "@/components/HeaderAuth";
import { NavLink } from "@/components/NavLink";
import { SearchInput } from "@/components/SearchInput";
import { OG_IMAGE, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space",
  subsets: ["latin"],
  display: "swap",
  weight: ["500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500"],
});

const defaultTitle = "CryptoMole - Crypto News, Dug Up First";
const defaultDescription =
  "Authentic crypto news from official project teams. No rumors, just facts.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: defaultTitle,
  description:
    "Get authentic crypto news for AI projects directly from official team sources. No rumors, no speculation - just verified announcements from Render, Akash, Bittensor, NEAR, and more.",
  keywords: [
    "crypto news",
    "AI crypto",
    "RENDER",
    "AKT",
    "TAO",
    "NEAR",
    "FET",
    "blockchain news",
  ],
  alternates: {
    canonical: SITE_URL,
    types: {
      "application/rss+xml": "/feed.xml",
      "application/atom+xml": "/atom.xml",
    },
  },
  openGraph: {
    title: defaultTitle,
    description: defaultDescription,
    url: SITE_URL,
    siteName: SITE_NAME,
    type: "website",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary",
    title: defaultTitle,
    description: defaultDescription,
    images: [OG_IMAGE.url],
  },
};

function Header() {
  return (
    <nav className="cm-nav" aria-label="Primary">
      <Link href="/" className="cm-brand" aria-label="Crypto Mole home">
        <span className="cm-brand__mark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/cryptomole-mark.svg" alt="" width={40} height={40} />
        </span>
        <span className="cm-brand__word">
          crypto<span>mole</span>
        </span>
      </Link>

      <div className="cm-nav__links">
        <NavLink href="/">Feed</NavLink>
        <NavLink href="/coins">Coins</NavLink>
        <NavLink href="/mock-trading">Mock trading</NavLink>
        <NavLink href="/sources">Sources</NavLink>
        <NavLink href="/contact">Contact</NavLink>
      </div>

      <div className="cm-nav__tools">
        <SearchInput />
        <Link href="/about" className="cm-iconbtn" aria-label="Alerts">
          <svg
            aria-hidden="true"
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
        </Link>
        <HeaderAuth />
      </div>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="cm-footer">
      <span>© Crypto Mole · cryptomole.ai</span>
      <nav aria-label="Footer">
        <Link href="/contact">Contact</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/feed.xml">RSS</Link>
      </nav>
      <span>Prices are indicative. News links go to the original source.</span>
    </footer>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="cm-page min-h-screen flex flex-col">
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
