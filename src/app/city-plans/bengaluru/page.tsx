import { publicPage } from '@/app/seo';
import Link from 'next/link';
import { BengaluruPilot } from '@/components/city-plans/BengaluruPilot';
import '@/components/city-plans/bengaluruPilot.css';

export const metadata = publicPage(
  '/city-plans/bengaluru',
  'Bengaluru Metro and Planning Documents | Basera',
  'Explore Bengaluru metro milestones and official planning documents, with approximate reference locations and published source links.',
);

export default function BengaluruCityPlansPage() {
  return (
    <main className="h-dvh overflow-y-auto bg-slate-950 text-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9">
        <nav aria-label="Map navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-cyan-300 underline underline-offset-4">
          <Link href="/" prefetch={false}>Area research map</Link>
          <Link href="/city-plans">All-India coverage</Link>
        </nav>
        <header className="mt-6 sm:mt-8">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bengaluru infrastructure pilot</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Explore metro milestones on the map and compile official planning PDFs for Bengaluru. Map pins mark approximate reference locations.
          </p>
        </header>
        <BengaluruPilot />
        <p className="mt-4 max-w-3xl pb-3 text-sm leading-relaxed text-slate-400">
          Coverage is limited to the records shown. Parcel impacts and purchase suitability are unverified.
        </p>
      </div>
    </main>
  );
}
