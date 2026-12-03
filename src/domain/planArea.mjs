export const planCities = {
  bengaluru: {
    name: 'Bengaluru', aliases: ['bengaluru', 'bangalore', 'bengaluru urban', 'bangalore urban', 'ಬೆಂಗಳೂರು'],
    contexts: ['karnataka', 'ಕರ್ನಾಟಕ'], viewport: [[12.92, 77.50], [13.05, 77.80]],
    collection: 'BMRCL Phase 3 documents',
  },
  delhi: {
    name: 'Delhi', aliases: ['delhi', 'new delhi', 'nct of delhi', 'दिल्ली', 'नई दिल्ली'],
    contexts: ['delhi', 'nct', 'nct of delhi', 'दिल्ली'], viewport: [[28.46, 76.94], [28.88, 77.35]],
    collection: 'Delhi Planning Department infrastructure reports',
  },
  mumbai: {
    name: 'Mumbai', aliases: ['mumbai', 'bombay', 'greater mumbai', 'मुंबई', 'मुम्बई'],
    contexts: ['maharashtra', 'महाराष्ट्र'], viewport: [[18.91, 72.77], [19.29, 73.00]],
    collection: 'Mumbai Port Authority infrastructure documents',
  },
  hyderabad: {
    name: 'Hyderabad', aliases: ['hyderabad', 'greater hyderabad', 'hyderabad metropolitan region', 'హైదరాబాద్', 'हैदराबाद'],
    contexts: ['telangana', 'తెలంగాణ', 'तेलंगाना'], viewport: [[17.25, 78.26], [17.63, 78.66]],
    collection: 'HMDA revised development plan documents',
  },
};

export function resolvePlanArea(input) {
  const [name, ...context] = input.normalize('NFKC').trim().toLowerCase().split(/\s*,\s*/);
  return Object.entries(planCities).find(([, city]) =>
    city.aliases.includes(name) && context.every((part) => part === 'india' || city.contexts.includes(part)),
  )?.[0] ?? null;
}

const competingCities = ['pune', 'thane', 'chennai', 'madras', 'kolkata', 'calcutta', 'mysuru', 'mysore',
  'ahmedabad', 'lucknow', 'kochi', 'kozhikode', 'nagpur', 'jaipur', 'surat', 'patna', 'noida', 'gurugram',
  'hubballi', 'mangaluru', 'कराची', 'karachi', 'london', 'sylhet'];

export function getPlanDocumentScope(key) {
  return {
    aliases: planCities[key].aliases,
    otherCities: [...competingCities, ...Object.entries(planCities)
      .filter(([city]) => city !== key).flatMap(([, city]) => city.aliases)],
  };
}
