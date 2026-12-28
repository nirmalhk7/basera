import type { MetadataRoute } from 'next';
import { planCities } from '@/domain/planArea.mjs';
import { siteOrigin } from './seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    '/',
    '/city-plans',
    '/city-plans/pune',
    ...Object.keys(planCities).map((city) => `/city-plans/${city}`),
    '/buyer-check',
    '/buyer-check/plot',
  ];
  return paths.map((path) => ({ url: new URL(path, siteOrigin).href }));
}
