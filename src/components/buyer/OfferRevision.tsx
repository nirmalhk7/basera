import { useEffect, useRef } from 'react';
import { OfferWingRow } from './OfferWingRow';
import type { FlatAssessment } from './PreVisitSummary';
import { phaseMatches, stages } from '@/domain/shortlist';
import { compareOfferSubjects, lookupLabels, offerSubjects, type Flat, type ScopeChange } from '@/domain/shortlistOffer';

const checkNames = {
  phase: 'Registered phase',
  parcel: 'Parcel applicability',
  station: 'Transit claim',
} as const;

const scopeLabels: Record<ScopeChange, string> = {
  same: 'Same subject reported',
  changed: 'Subject changed',
  unclear: 'Subject unclear',
};

const scopeActions = {
  phase: 'Check the registration and phase documents for the revised offer.',
  parcel: 'Ask the relevant authority whether the source applies to the revised parcel.',
  station: 'Check the linked sources for the station named in the revised offer.',
};

function sourceDetails(flat: Flat) {
  const { registry, phase, parcel, transit } = flat;
  return {
    phase: [
      `Registry: ${lookupLabels[registry.lookup]}`,
      registry.record.registration,
      registry.record.project,
      registry.record.promoter,
      registry.reference,
      registry.checked && `Reported registry check date: ${registry.checked}`,
      `Progress or occupancy: ${stages[phase.stage]}, ${phaseMatches[phase.match]}`,
      phase.reference,
      phase.checked && `Reported phase check date: ${phase.checked}`,
    ],
    parcel: [parcel.source, parcel.checked],
    station: [
      transit.operatorStation,
      transit.operator,
      `Reported status: ${transit.evidence.observed}`,
      transit.evidence.source,
      `Publication date: ${transit.evidence.published || 'unknown'}`,
      transit.evidence.checked,
    ],
  };
}

function subjectLabel(parts: readonly string[]) {
  return parts.map((part) => part.trim() || 'Not entered').join(' · ');
}

export function OfferRevision({ label, baseline, savedAssessment, revised, onDiscard }: {
  label: string; baseline: Flat; savedAssessment: FlatAssessment; revised: Flat; onDiscard: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const scopes = compareOfferSubjects(baseline, revised);
  const originalSubjects = offerSubjects(baseline);
  const revisedSubjects = offerSubjects(revised);
  const sources = sourceDetails(baseline);
  const assessments = {
    phase: [`Saved registry assessment: ${savedAssessment.registry.status}`, `Saved phase assessment: ${savedAssessment.phase.status}`],
    parcel: [],
    station: [`Saved transit assessment: ${savedAssessment.transit.status}`],
  };
  return <section aria-labelledby="offer-revision" className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:p-4 print:mt-3 print:p-2">
    <h2 ref={headingRef} id="offer-revision" tabIndex={-1} className="text-lg font-semibold">{label} revised offer</h2>
    <p className="mt-2 text-sm text-slate-300">
      Edit the details below for the same offered flat. A change clears the earlier entries for that subject from the current flat. The saved offer stays in this tab for comparison.
    </p>
    <table aria-labelledby="offer-revision" className="mt-2 w-full table-fixed text-left text-xs leading-relaxed">
      <thead><tr className="border-b border-slate-700">
        <th scope="col" className="w-[25%] py-1 pr-1.5">Evidence</th>
        <th scope="col" className="px-1.5 py-1">Saved offer and sources</th>
        <th scope="col" className="px-1.5 py-1">Revised offer</th>
      </tr></thead>
      <tbody>
        {(Object.keys(checkNames) as (keyof typeof checkNames)[]).map((key) => <tr key={key} className="border-b border-slate-700 last:border-0 print:break-inside-avoid">
          <th scope="row" className="py-2 pr-1.5 align-top [overflow-wrap:anywhere]">{checkNames[key]}</th>
          <td className="px-1.5 py-2 align-top [overflow-wrap:anywhere]">
            <p>{subjectLabel(originalSubjects[key])}</p>
            {assessments[key].map((assessment) => <p key={assessment} className="mt-1 font-medium text-amber-200">{assessment}</p>)}
            <p className="mt-1 text-slate-400">Reported entries: {sources[key].filter(Boolean).join(' · ') || 'None'}</p>
          </td>
          <td className="px-1.5 py-2 align-top [overflow-wrap:anywhere]">
            <p>{subjectLabel(revisedSubjects[key])}</p>
            <p className="mt-1 font-medium text-amber-200">{scopeLabels[scopes[key]]}</p>
            <p className="mt-1 text-slate-300">{scopes[key] === 'same' ? 'Review earlier findings and gaps for this subject.' : scopeActions[key]}</p>
          </td>
        </tr>)}
        <OfferWingRow saved={baseline} current={revised} />
      </tbody>
    </table>
    <button type="button" onClick={onDiscard} className="mt-3 text-sm text-cyan-300 underline print:hidden">Discard saved offer</button>
  </section>;
}
