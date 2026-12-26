import type { Metadata } from 'next';
import Link from 'next/link';
import { publicPage } from '@/app/seo';
import { notFound } from 'next/navigation';
import { CityPlanningWorkspace } from '@/components/city-plans/CityPlanningWorkspace';
import { planCities, type PlanCityKey } from '@/domain/planArea.mjs';

const cityKeys = ['delhi', 'mumbai', 'hyderabad'] as const satisfies readonly PlanCityKey[];
type City = (typeof cityKeys)[number];
type Props = { params: Promise<{ city: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return cityKeys.map((city) => ({ city }));
}

async function getCity({ params }: Props): Promise<City> {
  const { city } = await params;
  return cityKeys.find((key) => key === city) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const city = await getCity(props);
  const { name, collection } = planCities[city];
  return publicPage(
    `/city-plans/${city}`,
    `${name} Planning Documents | Basera`,
    `Explore ${collection} for ${name}, follow the official sources and check the scope of the published evidence.`,
  );
}

export default async function CityPlanningPage(props: Props) {
  const city = await getCity(props);
  const { name, collection } = planCities[city];

  return (
    <main className="h-dvh overflow-y-auto bg-slate-950 text-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9">
        <nav aria-label="Map navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-cyan-300 underline underline-offset-4">
          <Link href="/" prefetch={false}>Area research map</Link>
          <Link href="/city-plans">City plans</Link>
        </nav>
        <header className="mt-6 sm:mt-8">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{name} planning documents</h1>
          <p className="mt-2 text-sm text-slate-300 sm:text-base">{collection}</p>
        </header>
        <CityPlanningWorkspace key={city} city={city} />
      </div>
    </main>
  );
}
