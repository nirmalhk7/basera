'use client';

import { useState } from 'react';
import { blankProject, compareBuyerEvidence, fields, MAHARERA_PORTAL, type LookupStatus, type ProjectDetails } from '@/domain/buyerEvidence';
import {
  assessTransit, blankPhaseEvidence, blankTransit, isTransitStale, phaseAction, phaseMatches,
  puneTransitSources, registryAction, stages, transitActions, type PhaseEvidence, type TransitEvidence,
} from '@/domain/shortlist';
import { PreVisitSummary } from './PreVisitSummary';
import { ShortlistField, ShortlistNotes, ShortlistSelect } from './ShortlistField';

type Registry = {
  claim: ProjectDetails;
  record: ProjectDetails;
  lookup: LookupStatus;
  reference: string;
  checked: string;
};
type Transit = { station: string; proximity: string; operatorStation: string; operator: string; evidence: TransitEvidence };
type Flat = { registry: Registry; phase: PhaseEvidence; transit: Transit; question: string };

const blank = (): Flat => ({
  registry: { claim: { ...blankProject }, record: { ...blankProject }, lookup: 'not-checked', reference: '', checked: '' },
  phase: { ...blankPhaseEvidence },
  transit: { station: '', proximity: '', operatorStation: '', operator: '', evidence: { ...blankTransit } },
  question: '',
});

const lookupLabels: Record<LookupStatus, string> = {
  'not-checked': 'Not checked',
  'record-found': 'Record opened',
  'not-found': 'Not found',
  'portal-unavailable': 'Portal unavailable',
};
const transitStates = { unknown: 'Unknown', operating: 'Operating', planned: 'Planned' } as const;
const stationFields = [
  ['station', 'Station claimed in listing'],
  ['proximity', 'Listing proximity claim (not verified)'],
  ['operatorStation', 'Station named by operator or authority'],
  ['operator', 'Operator name or project authority'],
] as const;

function registryComparison({ claim, record, lookup }: Registry) {
  return compareBuyerEvidence(claim, record, lookup);
}

function RegistryFields({ value, update }: { value: Registry; update: (value: Registry) => void }) {
  const comparison = registryComparison(value);
  const changeLookup = (lookup: LookupStatus) => update(lookup === 'record-found'
    ? { ...value, lookup }
    : { ...value, lookup, record: { ...blankProject }, reference: '', checked: '' });

  return <fieldset className="mt-4 print:mt-2">
    <legend className="font-semibold">Registered phase</legend>
    <p className="mt-2 text-sm text-slate-300">Open the <a href={MAHARERA_PORTAL} target="_blank" rel="noreferrer" className="text-cyan-300 underline">official MahaRERA portal</a> and check the registration, phase and promoter for the offered flat.</p>
    {(['claim', 'record'] as const).map((kind) => <fieldset key={kind} className="mt-4 print:mt-2">
      <legend className="text-sm font-semibold">{kind === 'claim' ? 'Listing says' : 'Official record you found'}</legend>
      {fields.map(({ key, label }) => <ShortlistField key={key} label={label} value={value[kind][key]}
        update={(entry) => update({ ...value, [kind]: { ...value[kind], [key]: entry } })} />)}
    </fieldset>)}
    <ShortlistSelect label="Registry lookup" value={value.lookup} options={lookupLabels} update={changeLookup} />
    <ShortlistField label="Registry page or filing reference" value={value.reference} update={(reference) => update({ ...value, reference })} />
    <ShortlistField label="Registry date checked" type="date" value={value.checked} update={(checked) => update({ ...value, checked })} />
    <p role="status" className="mt-3 text-sm text-amber-200">Registry: {comparison.outcome}. {comparison.comparison.map((item) => `${item.label}: ${item.status}`).join(' · ')}</p>
  </fieldset>;
}

function PhaseFields({ value, update }: { value: PhaseEvidence; update: (value: PhaseEvidence) => void }) {
  return <fieldset className="mt-5 print:mt-3">
    <legend className="font-semibold">Progress or occupancy evidence</legend>
    <ShortlistSelect label="Offered flat stage" value={value.stage} options={stages} update={(stage) => update({ ...blankPhaseEvidence, stage })} />
    <p className="mt-2 text-xs leading-5 text-slate-400">For an under-construction flat, look for the latest progress filing. For a flat advertised as ready to move, ask for the occupancy certificate that covers the offered building or phase.</p>
    <ShortlistSelect label="Document coverage" value={value.match} options={phaseMatches} update={(match) => update({ ...value, match })} />
    <ShortlistField label="Phase document reference" value={value.reference} maxLength={500} update={(reference) => update({ ...value, reference })} />
    <ShortlistField label="Phase document date checked" type="date" value={value.checked} update={(checked) => update({ ...value, checked })} />
  </fieldset>;
}

function transitAssessment({ station, operatorStation, operator, evidence }: Transit) {
  const listing = station.trim().toLowerCase();
  if (!listing || listing !== operatorStation.trim().toLowerCase() || !operator.trim()) return 'unknown';
  return assessTransit(evidence);
}

function transitSummary(value: Transit) {
  const assessment = transitAssessment(value);
  const action = transitActions[assessment];
  if (assessment !== 'conflict') return action;
  if (isTransitStale(value.evidence)) return { ...action, status: 'Reported statuses differ · source over 180 days old' };
  if (!value.evidence.published) return { ...action, status: 'Reported statuses differ · publication date unknown' };
  return action;
}

function TransitFields({ value, update }: { value: Transit; update: (value: Transit) => void }) {
  const assessment = transitAssessment(value);
  const summary = transitSummary(value);
  const changeEvidence = (patch: Partial<TransitEvidence>) => update({ ...value, evidence: { ...value.evidence, ...patch } });
  return <fieldset className="mt-5 print:mt-3">
    <legend className="font-semibold">Specific transit claim</legend>
    <p className="mt-2 text-xs leading-5 text-slate-400">Check the exact station in the <a className="text-cyan-300 underline" href={puneTransitSources.service} target="_blank" rel="noreferrer">Pune Metro timetable</a> for service or the <a className="text-cyan-300 underline" href={puneTransitSources.line3} target="_blank" rel="noreferrer">PMRDA Line 3 project page</a> for plans. Other links can be kept for reference. Route maps do not establish service, distance or access.</p>
    {stationFields.map(([key, label]) => <ShortlistField key={key} label={label} value={value[key]}
      update={(entry) => update({ ...value, [key]: entry })} />)}
    <ShortlistSelect label="Listing status" options={transitStates} value={value.evidence.claim} update={(claim) => changeEvidence({ claim })} />
    <ShortlistSelect label="Operator evidence status" options={transitStates} value={value.evidence.observed} update={(observed) => changeEvidence({ observed })} />
    <ShortlistField label="Operator source URL" type="url" maxLength={1000} value={value.evidence.source} update={(source) => changeEvidence({ source })} />
    <ShortlistField label="Operator source date" type="date" value={value.evidence.published} update={(published) => changeEvidence({ published })} />
    <p className="mt-1 text-xs text-slate-400">Leave the source date blank if none appears on the page.</p>
    <ShortlistField label="Date checked" type="date" value={value.evidence.checked} update={(checked) => changeEvidence({ checked })} />
    <p role="status" className="mt-3 text-sm text-amber-200">Transit: {assessment}. {summary.status}.</p>
  </fieldset>;
}

function Card({ label, value, change }: { label: string; value: Flat; change: (next: Flat) => void }) {
  return <section aria-label={label} className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-4 print:p-2">
    <h2 className="text-xl font-semibold">{label}</h2>
    <p className="mt-1 text-xs text-slate-400">Coverage: the details you enter for this flat. Basera makes no registry, transit, parcel or distance lookup.</p>
    <RegistryFields value={value.registry} update={(registry) => change({ ...value, registry })} />
    <PhaseFields value={value.phase} update={(phase) => change({ ...value, phase })} />
    <TransitFields value={value.transit} update={(transit) => change({ ...value, transit })} />
    <ShortlistNotes label="Unresolved questions" value={value.question} update={(question) => change({ ...value, question })} />
    <button type="button" onClick={() => change(blank())} className="print:hidden mt-3 text-sm text-cyan-300 underline">Clear {label}</button>
  </section>;
}

export function Shortlist() {
  const [flats, setFlats] = useState<[Flat, Flat]>(() => [blank(), blank()]);
  const summary = flats.map(({ registry, phase, transit }, index) => ({
    label: `Flat ${index + 1}`,
    registry: registryAction(registry.lookup, registryComparison(registry), registry.reference, registry.checked),
    phase: phaseAction(phase),
    transit: transitSummary(transit),
  }));
  return <>
    <p className="mt-4 text-sm text-amber-200">No title, permit, payee, distance or purchase clearance. Ask the authority and an independent professional about unresolved issues.</p>
    <PreVisitSummary flats={summary} />
    <div className="mt-5 grid gap-4 lg:grid-cols-2 print:mt-3 print:gap-2">{flats.map((value, index) => <Card
      key={index}
      label={summary[index].label}
      value={value}
      change={(next) => setFlats((previous) => index === 0 ? [next, previous[1]] : [previous[0], next])}
    />)}</div>
    <button type="button" className="print:hidden my-5 rounded bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950" onClick={() => window.print()}>Print handoff</button>
  </>;
}
