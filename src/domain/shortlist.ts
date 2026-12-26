export type TransitState = 'unknown' | 'operating' | 'planned';
export type TransitEvidence = { claim: TransitState; observed: TransitState; checked: string; published: string; source: string };
export const blankTransit: TransitEvidence = { claim: 'unknown', observed: 'unknown', checked: '', published: '', source: '' };
function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}
export function isTransitStale(value: Readonly<TransitEvidence>): boolean {
  return isDate(value.published) && Date.now() - Date.parse(value.published) > 180 * 86400000;
}
export function assessTransit(value: Readonly<TransitEvidence>): 'unknown' | 'conflict' | 'reported-match' | 'stale' {
  let validUrl = false;
  try { const url = new URL(value.source); validUrl = ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; } catch { /* Incomplete source */ }
  const date = isDate(value.checked) && value.checked <= new Date().toISOString().slice(0, 10);
  const published = isDate(value.published) && value.published <= value.checked;
  const hasUsableSource = validUrl && date && published;
  const hasComparableStatuses = value.claim !== 'unknown' && value.observed !== 'unknown';
  if (!hasUsableSource || !hasComparableStatuses) return 'unknown';
  if (value.claim !== value.observed) return 'conflict';
  return isTransitStale(value) ? 'stale' : 'reported-match';
}
