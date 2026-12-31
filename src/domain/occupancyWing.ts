export function normalizeWing(value = ''): string {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase();
}

// Accept a single label, optionally prefixed with its building type. Lists and ranges need a manual check.
const singleIdentifier = /^(?:(?:building|block|tower|wing) )?[\p{L}\p{N}]+$/u;
const unspecified = /^(?:(?:building|block|tower|wing) )?(?:unknown|unclear|unsure|unconfirmed|unverified|tbc|unspecified|unavailable|pending|tbd|na|nil|none|all|both|various|several|multiple|buildings?|blocks?|towers?|wings?)$/u;

function isSingleWing(value: string): boolean {
  return singleIdentifier.test(value) && !unspecified.test(value);
}

export function compareOccupancyWings(offeredWing?: string, documentWing?: string) {
  const offered = normalizeWing(offeredWing);
  const named = normalizeWing(documentWing);
  if (!offered && !named) return 'not-entered';
  if (!isSingleWing(offered) || !isSingleWing(named)) return 'unresolved';
  return offered === named ? 'match' : 'mismatch';
}

export const wingStatuses = {
  'not-entered': 'Occupancy wing unresolved',
  unresolved: 'Occupancy wing unresolved',
  match: 'Entered wing identifiers match',
  mismatch: 'Occupancy wing mismatch',
} as const;
