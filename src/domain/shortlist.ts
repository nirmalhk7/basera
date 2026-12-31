import type { compareBuyerEvidence, LookupStatus } from './buyerEvidence';
import { compareOccupancyWings, wingStatuses } from './occupancyWing';

export type TransitState = 'unknown' | 'operating' | 'planned';
export type TransitEvidence = {
  claim: TransitState;
  observed: TransitState;
  checked: string;
  published: string;
  source: string;
};

export const blankTransit: TransitEvidence = {
  claim: 'unknown', observed: 'unknown', checked: '', published: '', source: '',
};

export const puneTransitSources = {
  service: 'https://www.punemetrorail.org/time-table',
  line3: 'https://www.pmrda.gov.in/en/pune-metro-line-3/maan-hinjawadi-shivajinagar-metro-line/',
};

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

const puneCalendar = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  calendar: 'iso8601',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function puneToday(): string {
  const { year, month, day } = Object.fromEntries(puneCalendar.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

export function isCheckedDate(value: string): boolean {
  return isDate(value) && value <= puneToday();
}

export function isTransitStale(value: Readonly<TransitEvidence>): boolean {
  return isDate(value.published) && Date.now() - Date.parse(value.published) > 180 * 86400000;
}

function transitSource(input: string): string {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    return url.origin.replace('https://www.', 'https://') + url.pathname.replace(/\/$/, '');
  } catch {
    return '';
  }
}

const transitSourceByStatus = {
  operating: transitSource(puneTransitSources.service),
  planned: transitSource(puneTransitSources.line3),
};

export type TransitAssessment = 'unknown' | 'conflict' | 'reported-match' | 'stale' | 'undated';

export function assessTransit(value: Readonly<TransitEvidence>): TransitAssessment {
  const comparable = value.claim !== 'unknown' && value.observed !== 'unknown';
  const sourceMatches = value.observed !== 'unknown' && transitSource(value.source) === transitSourceByStatus[value.observed];
  if (!comparable || !sourceMatches || !isCheckedDate(value.checked)) return 'unknown';
  if (value.published && (!isDate(value.published) || value.published > value.checked)) return 'unknown';
  if (value.claim !== value.observed) return 'conflict';
  if (!value.published) return 'undated';
  return isTransitStale(value) ? 'stale' : 'reported-match';
}

export const stages = {
  unknown: 'Unknown',
  building: 'Under construction',
  ready: 'Advertised as ready to move',
} as const;
export type Stage = keyof typeof stages;

export const phaseMatches = {
  unknown: 'Not checked',
  same: 'Covers the offered phase',
  different: 'Different or unclear phase',
} as const;
export type PhaseMatch = keyof typeof phaseMatches;

export type PhaseEvidence = { stage: Stage; match: PhaseMatch; reference: string; checked: string; documentWing?: string };
export const blankPhaseEvidence: PhaseEvidence = { stage: 'unknown', match: 'unknown', reference: '', checked: '' };

type Action = { status: string; next: string };

const registryActions = {
  'not-checked': { status: 'Lookup not done', next: 'Open MahaRERA and search for the offered phase by registration number.' },
  'not-found': { status: 'No record found in your search', next: 'Ask for the exact phase and registration number, then search again.' },
  'portal-unavailable': { status: 'Portal unavailable during lookup', next: 'Retry MahaRERA and leave phase identity open until you can compare it.' },
} satisfies Record<Exclude<LookupStatus, 'record-found'>, Action>;

export function registryAction(
  lookup: LookupStatus,
  result: ReturnType<typeof compareBuyerEvidence>,
  reference: string,
  checked: string,
): Action {
  if (lookup !== 'record-found') return registryActions[lookup];
  if (result.outcome === 'discrepancy') {
    const fields = result.comparison.filter(({ status }) => status === 'mismatch').map(({ label }) => label.toLowerCase());
    return { status: 'Reported details differ', next: `Ask which record covers the offered flat and reconcile: ${fields.join(', ')}.` };
  }
  if (result.outcome === 'unverified') return { status: 'Comparison incomplete', next: 'Record the registration, project or phase name and promoter from the same record.' };
  if (!reference.trim() || !isCheckedDate(checked)) return { status: 'Entries match; source details missing', next: 'Record the page or filing reference and date you checked it.' };
  return { status: 'Entered details match', next: 'Confirm that the offered flat belongs to this registered phase.' };
}

const phaseDocuments = {
  building: 'latest progress filing',
  ready: 'occupancy certificate for the offered building or phase',
} as const;

function occupancyWingAction(offeredWing?: string, documentWing?: string): Action | undefined {
  const comparison = compareOccupancyWings(offeredWing, documentWing);
  if (comparison === 'mismatch') return { status: wingStatuses.mismatch, next: 'Ask for the certificate that names the offered building or wing.' };
  if (comparison === 'unresolved') return { status: wingStatuses.unresolved, next: 'Confirm the exact building or wing in the offer and on the certificate.' };
}

export function phaseAction({ stage, match, reference, checked, documentWing }: Readonly<PhaseEvidence>, offeredWing?: string): Action {
  if (stage === 'unknown') return { status: 'Stage unknown', next: 'Ask if the offered flat is under construction or advertised as ready to move.' };
  const wing = stage === 'ready' ? occupancyWingAction(offeredWing, documentWing) : undefined;
  if (wing) return wing;
  const document = phaseDocuments[stage];
  if (match === 'different') return { status: 'Document scope unresolved', next: `Ask for the ${document} and confirm it covers the offered flat.` };
  if (match === 'unknown' || !reference.trim() || !isCheckedDate(checked)) {
    return { status: 'Phase evidence incomplete', next: `Check the ${document} and record its reference and check date.` };
  }
  return { status: 'Phase document reported', next: `Ask the relevant authority whether the ${document} is current and covers this flat.` };
}

export const transitActions: Record<TransitAssessment, Action> = {
  unknown: { status: 'Evidence incomplete', next: 'Check the linked timetable or Line 3 project page for the exact station. A route map alone cannot establish service.' },
  conflict: { status: 'Reported statuses differ', next: 'Ask the operator for current service at the exact station before relying on the listing.' },
  stale: { status: 'Source more than 180 days old', next: 'Look for a more recent operator or project authority notice for that station.' },
  undated: { status: 'Publication date unknown', next: 'Find a dated notice or ask the operator when the reported status was current.' },
  'reported-match': { status: 'Entered statuses match', next: 'Check the walking route and current service for your visit.' },
};
