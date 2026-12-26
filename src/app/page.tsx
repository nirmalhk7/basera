import { ResearchWorkspace } from '@/components/research/ResearchWorkspace';
import { publicPage, siteName, siteOrigin } from './seo';

export const metadata = publicPage(
  '/',
  'Basera | India Infrastructure and Planning Map',
  'Research present and future infrastructure, planning, civic and environmental evidence for a selected area in India. Follow sources and check their coverage.',
);

export default function HomePage() {
  const website = { '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: `${siteOrigin}/` };

  return (
    <>
      <script type="application/ld+json">{JSON.stringify(website)}</script>
      <ResearchWorkspace />
    </>
  );
}
