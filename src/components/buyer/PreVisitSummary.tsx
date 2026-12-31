type SummaryItem = { status: string; next: string };
export type FlatAssessment = { registry: SummaryItem; phase: SummaryItem; transit: SummaryItem };
type Summary = FlatAssessment & { label: string };

const checks = [
  ['registry', 'Registration and phase'],
  ['phase', 'Progress or occupancy'],
  ['transit', 'Transit claim'],
] as const;

export function PreVisitSummary({ flats }: { flats: readonly Summary[] }) {
  return <section aria-labelledby="pre-visit-checks" className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:p-4">
    <h2 id="pre-visit-checks" className="text-xl font-semibold">What to check before visiting</h2>
    <p className="mt-2 text-sm text-slate-300">Based on the entries below. Add details for each flat to update its next steps.</p>
    <table aria-labelledby="pre-visit-checks" className="mt-3 w-full table-fixed text-left text-xs leading-relaxed sm:text-sm">
      <thead>
        <tr className="border-b border-slate-700">
          <th scope="col" className="w-[25%] pb-2 pr-1">Evidence</th>
          {flats.map(({ label }) => <th key={label} scope="col" className="px-1 pb-2 sm:px-3">{label}</th>)}
        </tr>
      </thead>
      <tbody>
        {checks.map(([key, label]) => <tr key={key} className="border-b border-slate-700 last:border-0 print:break-inside-avoid">
          <th scope="row" className="py-2 pr-1 align-top [overflow-wrap:anywhere]">{label}</th>
          {flats.map((flat) => <td key={flat.label} className="px-1 py-2 align-top sm:px-3">
            <strong className="block font-medium text-amber-200">{flat[key].status}</strong>
            <p className="mt-1 text-slate-300">{flat[key].next}</p>
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </section>;
}
