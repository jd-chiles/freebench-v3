import type { Metadata } from 'next';
import { getSiteUrl } from '@/lib/site';

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url = `${getSiteUrl()}${path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'FreeBench', url, title, description },
    twitter: { card: 'summary_large_image', title, description },
  };
}
