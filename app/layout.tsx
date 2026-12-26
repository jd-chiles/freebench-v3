import type { Metadata } from 'next';
import localFont from 'next/font/local';
import Script from 'next/script';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { JourneyObserver } from '@/components/JourneyObserver';
import { PortfolioTheme } from '@/components/PortfolioTheme';
import { getLeaderboardData } from '@/lib/data/queries';
import { getSiteUrl } from '@/lib/site';
import './globals.css';

const inter = localFont({
  src: '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: '../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  weight: '100 800',
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FreeBench',
    template: '%s | FreeBench',
  },
  description: 'Compare free-tier AI model APIs, provider limits, and benchmark evidence.',
  alternates: {
    types: {
      'application/rss+xml': `${SITE_URL}/feed.xml`,
    },
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cfBeaconToken = process.env.NEXT_PUBLIC_CF_BEACON_TOKEN?.trim();
  const { latestSync, isDemoData } = await getLeaderboardData();

  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-zinc-950 font-sans text-zinc-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <PortfolioTheme />
        <div className="flex min-h-screen flex-col">
          <Navbar
            isDemoData={isDemoData}
            latestSyncAt={latestSync?.completed_at ?? latestSync?.started_at ?? null}
            latestStatus={latestSync?.status ?? null}
          />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
          <Footer />
        </div>
        {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_JOURNEYS === '1' && <JourneyObserver />}
        <Analytics />
        <SpeedInsights />
        {cfBeaconToken ? (
          <Script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: cfBeaconToken })}
          />
        ) : null}
      </body>
    </html>
  );
}
