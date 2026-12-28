import type { Metadata } from 'next';

export const siteName = 'Basera';
export const siteOrigin = 'https://basera.nirmalhk7.com';

export function publicPage(path: string, title: string, description: string): Metadata {
  const url = new URL(path, siteOrigin).href;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName, url, title, description },
    twitter: { card: 'summary', title, description },
  };
}
