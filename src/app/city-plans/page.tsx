import { publicPage } from '@/app/seo';
import Link from 'next/link';
import { IndiaCoveragePicker } from '@/components/buyer/IndiaCoveragePicker';
import { planCities } from '@/domain/planArea.mjs';
import { sourceReviewDate } from '@/domain/puneBuyerPilot';

export const metadata = publicPage(
  '/city-plans',
  'City Plans and Property Checks in India | Basera',
  'Find official planning document pilots and choose state-specific starting points for apartment or land checks across India.',
);

export default function CityPlansPage() {
  return <main className="h-dvh overflow-y-auto bg-slate-950 text-slate-50">
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
      <Link href="/" prefetch={false} className="text-sm text-cyan-300 underline underline-offset-4">Back to the area research map</Link>
      <header>
        <p className="text-sm font-medium text-cyan-300">India · All states and union territories</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">City plans and remote property checks</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-slate-300">Start anywhere in India. Basera points you to reviewed official sources where available, and gives you a manual verification path everywhere else. It does not search every city plan or verify any specific property.</p>
        <p className="mt-2 text-sm text-slate-400">Source references reviewed <time dateTime={sourceReviewDate}>{sourceReviewDate}</time>. Links are starting points, not proof that a portal is currently reachable or covers the property.</p>
      </header>
      <nav aria-label="Planning document pilots" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {Object.entries(planCities).map(([key, { name, collection }]) => (
          <Link key={key} href={`/city-plans/${key}`} className="rounded-xl border border-slate-700 bg-slate-900/75 p-4 hover:border-cyan-300">
            <span className="font-semibold text-cyan-300 underline underline-offset-4">{name}</span>
            <span className="mt-1 block text-sm text-slate-300">{collection}</span>
          </Link>
        ))}
        <Link href="/city-plans/pune" className="rounded-xl border border-slate-700 bg-slate-900/75 p-4 hover:border-cyan-300">
          <span className="font-semibold text-cyan-300 underline underline-offset-4">Pune</span>
          <span className="mt-1 block text-sm text-slate-300">Metropolitan planning guide</span>
        </Link>
      </nav>
      <IndiaCoveragePicker />
    </div>
  </main>;
}
