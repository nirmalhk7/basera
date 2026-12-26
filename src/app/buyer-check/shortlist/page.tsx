import type { Metadata } from 'next';
import Link from 'next/link';
import { Shortlist } from '@/components/buyer/Shortlist';

export const metadata: Metadata = {
  title: 'Two-flat evidence handoff | Basera',
  robots: { index: false },
};

export default function Page() {
  return <main className="shortlist-page min-h-screen bg-slate-950 px-5 py-8 text-slate-100"><div className="mx-auto max-w-7xl"><Link href="/city-plans/pune" className="text-cyan-300 underline">Pune planning guide</Link><h1 className="mt-5 text-3xl font-semibold">Two-flat evidence handoff</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">Compare two Pune new-build claims using details you manually find. Entries stay in this page until it is closed or cleared. Do not enter personal documents, contact details or payment information.</p><Shortlist /></div></main>;
}
