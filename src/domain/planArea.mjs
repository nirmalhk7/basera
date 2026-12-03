const bengaluruAliases = ['bengaluru', 'bangalore', 'bengaluru urban', 'bangalore urban', 'ಬೆಂಗಳೂರು'];

export function resolvePlanArea(input) {
  const [name, ...context] = input.normalize('NFKC').trim().toLowerCase().split(/\s*,\s*/);
  return bengaluruAliases.includes(name) && context.every((part) => part === 'karnataka' || part === 'india')
    ? 'bengaluru'
    : null;
}

export const bengaluruDocumentScope = {
  aliases: bengaluruAliases,
  // Known competing city headings are exclusion signals, never positive jurisdiction matches.
  otherCities: ['mumbai', 'bombay', 'pune', 'thane', 'chennai', 'madras', 'hyderabad', 'delhi',
    'kolkata', 'calcutta', 'mysuru', 'mysore', 'ahmedabad', 'lucknow', 'kochi', 'kozhikode',
    'nagpur', 'jaipur', 'surat', 'patna', 'noida', 'gurugram', 'hubballi', 'mangaluru'],
};
