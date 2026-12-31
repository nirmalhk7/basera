import { normalizeWing } from './occupancyWing';
import { blankProject, type LookupStatus, type ProjectDetails } from './buyerEvidence';
import { blankPhaseEvidence, blankTransit, type PhaseEvidence, type TransitEvidence } from './shortlist';

export type Registry = {
  claim: ProjectDetails;
  record: ProjectDetails;
  lookup: LookupStatus;
  reference: string;
  checked: string;
};

export type Transit = { station: string; proximity: string; operatorStation: string; operator: string; evidence: TransitEvidence };
export type Parcel = { reference: string; source: string; checked: string };
export type Flat = { registry: Registry; phase: PhaseEvidence; transit: Transit; parcel: Parcel; question: string; offeredWing?: string };

export const lookupLabels: Record<LookupStatus, string> = {
  'not-checked': 'Not checked',
  'record-found': 'Record opened',
  'not-found': 'Not found',
  'portal-unavailable': 'Portal unavailable',
};

function blankRegistry(): Registry {
  return { claim: { ...blankProject }, record: { ...blankProject }, lookup: 'not-checked', reference: '', checked: '' };
}

export function blankFlat(): Flat {
  return {
    registry: blankRegistry(),
    phase: { ...blankPhaseEvidence },
    transit: { station: '', proximity: '', operatorStation: '', operator: '', evidence: { ...blankTransit } },
    parcel: { reference: '', source: '', checked: '' },
    question: '',
  };
}

type Subject = 'phase' | 'parcel' | 'station';
export type ScopeChange = 'same' | 'changed' | 'unclear';

const ambiguous = /^(?:[-–—]+|n\/?a|unknown|tbd|unsure|not sure|not checked|not confirmed)$/u;

function normalize(text: string) {
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function isClear(text: string) {
  return Boolean(text) && !ambiguous.test(text) && !/\?|\bor\b/u.test(text);
}

export function offerSubjects(flat: Flat): Record<Subject, readonly string[]> {
  const { registration, project, promoter } = flat.registry.claim;
  return { phase: [project, registration, promoter], parcel: [flat.parcel.reference], station: [flat.transit.station] };
}

function normalizedSubjects(flat: Flat) {
  const { phase, parcel, station } = offerSubjects(flat);
  return { phase: phase.map(normalize), parcel: parcel.map(normalize), station: station.map(normalize) };
}

function sameParts(previous: readonly string[], next: readonly string[]) {
  return previous.every((part, index) => part === next[index]);
}

function scopeChange(previous: readonly string[], next: readonly string[]): ScopeChange {
  if (![...previous, ...next].every(isClear)) return 'unclear';
  return sameParts(previous, next) ? 'same' : 'changed';
}

export function compareOfferSubjects(previous: Flat, next: Flat): Record<Subject, ScopeChange> {
  const before = normalizedSubjects(previous);
  const after = normalizedSubjects(next);
  return {
    phase: scopeChange(before.phase, after.phase),
    parcel: scopeChange(before.parcel, after.parcel),
    station: scopeChange(before.station, after.station),
  };
}

function clearPhaseEvidence(flat: Flat) {
  return {
    registry: { ...blankRegistry(), claim: flat.registry.claim },
    phase: { ...blankPhaseEvidence, stage: flat.phase.stage },
  };
}

function clearStationEvidence({ station, proximity, evidence }: Transit): Transit {
  return { station, proximity, operator: '', operatorStation: '', evidence: { ...blankTransit, claim: evidence.claim } };
}

function clearParcelEvidence(parcel: Parcel): Parcel {
  return { reference: parcel.reference, source: '', checked: '' };
}

function retainScopedEvidence(flat: Flat, retain: Record<Subject, boolean>): Flat {
  return {
    ...flat,
    ...(retain.phase ? {} : clearPhaseEvidence(flat)),
    parcel: retain.parcel ? flat.parcel : clearParcelEvidence(flat.parcel),
    transit: retain.station ? flat.transit : clearStationEvidence(flat.transit),
  };
}

export function startOfferRevision(flat: Flat): Flat {
  const scopes = normalizedSubjects(flat);
  return retainScopedEvidence(flat, {
    phase: scopes.phase.every(isClear),
    parcel: scopes.parcel.every(isClear),
    station: scopes.station.every(isClear),
  });
}

export function recheckOccupancyWing(previous: Flat, next: Flat): Flat {
  if (next.phase.stage !== 'ready' || normalizeWing(previous.offeredWing) === normalizeWing(next.offeredWing)) return next;
  return { ...next, phase: { ...blankPhaseEvidence, stage: next.phase.stage } };
}

export function updateRevisedOffer(previous: Flat, next: Flat): Flat {
  const before = normalizedSubjects(previous);
  const after = normalizedSubjects(next);
  return retainScopedEvidence(recheckOccupancyWing(previous, next), {
    phase: sameParts(before.phase, after.phase),
    parcel: sameParts(before.parcel, after.parcel),
    station: sameParts(before.station, after.station),
  });
}
