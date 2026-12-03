const kinds = [
  ['amendment', /\b(?:amendments?|corrigendum|addendum|rescission|cancellation|revocation|withdrawal|withdrawn|supersed\w*)\b/i],
  ['gazette', /\b(?:gazette|notification|government order)\b|ರಾಜ್ಯ\s*ಪತ್ರ|राजपत्र/i],
  ['regulation', /\b(?:zoning|development (?:control|promotion)|land.?use)\s+(?:and\s+)?regulations?\b|\bbuilding bye.?laws\b/i],
  ['consultation', /\b(?:consultation|stakeholders? meeting|public hearing|minutes of|meeting minutes|objections and suggestions)\b/i],
  ['map-sheet', /\b(?:land.?use|zoning|route|alignment|corridor|index)\s+(?:map|sheet)\b|\bmap sheet\b/i],
  ['project-report', /\b(?:dpr|eia|impact assessment|project report|executive summary|master[ -]?plan|development plan|regional plan)\b/i],
  ['policy', /\bpolicy\b/i],
  ['government-brief', /\b(?:press release|government briefing|cabinet decision)\b/i],
];

export function classifyDocument(value) {
  const words = value.replace(/_/g, ' ');
  return kinds.find(([, pattern]) => pattern.test(words))?.[0] ?? 'other';
}

const statuses = [
  ['cancelled', /\b(?:cancelled|canceled|revoked|rescinded|withdrawn|superseded)\b/i],
  ['approved', /\b(?:approved|sanctioned|adopted|granted approval)\b/i],
  ['construction', /\b(?:under construction|construction (?:has )?(?:begun|commenced)|works? (?:are|is) in progress)\b/i],
  ['consultation', /\b(?:public consultation|stakeholder consultation|public hearing|invited objections)\b/i],
  ['tendered', /\b(?:tenders? (?:invited|issued|awarded)|invitation (?:for|to) (?:bids|tender)|contract (?:was )?awarded)\b/i],
  ['completed', /\b(?:completed|commissioned|opened (?:to|for) the public)\b/i],
  ['proposed', /\b(?:proposed|draft|planned|subject to approval)\b/i],
];

// A publisher, consultant or author credit can name another city without locating the work there.
const attributionLine = /^(?:(?:consultants?|authors?|prepared by|technical partners?)\b|(?:m\/s\.?\s+)?(?:iit|iim)\s+)/i;
const workType = /\b(?:corridors?|bridges?|flyovers?|rail(?:way)?s?|metro|highways?|roads?|stations?|depots?|jett(?:y|ies)|terminals?|ports?|docks?|marinas?|parks?|reservoirs?|drains?|pipelines?|zones?|zoning|land[- ]use|schemes?|developments?|projects?|works?|regulations?)\b/i;
const referencePattern = /\b(?:notification|order|gazette|resolution|reference|ref\.?|no\.)\s*(?:no\.?\s*)?([A-Z0-9][A-Z0-9./()-]{2,39})/giu;
const months = 'january february march april may june july august september october november december'.split(' ');
const monthPattern = months.join('|');
const numericDate = /\b(?:(\d{4})[-/](\d{1,2})[-/](\d{1,2})|(\d{1,2})[./-](\d{1,2})[./-](\d{4}))\b/;
const namedDate = new RegExp(`\\b(?:(\\d{1,2})\\s+(${monthPattern})\\s+(\\d{4})|(${monthPattern})\\s+(\\d{1,2}),?\\s+(\\d{4}))\\b`, 'i');
const sheetHeading = /(?:\b(?:map|sheet)\s*(?:no\.?\s*)?[:#-]\s*\w|\b(?:route|alignment|zoning|land[- ]use|corridor)\s+(?:sheet|map)\b|\b(?:figure|fig\.)\s*[\d.]+\s*[:–-]\s*(?:proposed\s+)?(?:[^\n.]{0,45}\s)?corridors?\b)/i;

function isoDate(value) {
  const digits = value.match(numericDate);
  const named = value.match(namedDate);
  let parts;
  if (digits) parts = digits[1] ? digits.slice(1, 4) : [digits[6], digits[5], digits[4]];
  else if (named) {
    const [day, month, year] = named[1] ? named.slice(1, 4) : [named[5], named[4], named[6]];
    parts = [year, months.indexOf(month.toLowerCase()) + 1, day];
  } else return undefined;
  const date = parts.map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
  const result = new Date(date);
  return Number.isFinite(result.getTime()) && result.toISOString().slice(0, 10) === date ? date : undefined;
}

function cityPattern(cities) {
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${cities.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
}

function evidenceWindows(text) {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const chunks = [];
  for (const line of lines) {
    const previous = chunks.at(-1);
    if (previous && previous.length <= 260 && !/[.!?:;]$/.test(previous) && /^[a-z0-9+]/.test(line)) {
      chunks[chunks.length - 1] += '\n' + line;
    } else {
      chunks.push(line);
    }
  }
  return chunks.flatMap((chunk) => chunk.split(/(?<=[.!?])\s+(?=[A-Z])/u));
}

function stageOf(value) {
  if (/\b(?:not|never|yet to be|may be|will be|if)\s+(?:\w+\s+){0,2}(?:approv\w*|sanction\w*|complet\w*|cancel\w*|adopt\w*)\b/i.test(value)) return 'unknown';
  const matching = statuses.filter(([, pattern]) => pattern.test(value));
  return matching.length === 1 ? matching[0][0] : 'unknown';
}

function firstWork(value) {
  return value.match(/(?:^|[.;])\s*(?:project|work|scheme|plan|proposal|title)\s*(?:name|title)?\s*:\s*([^;.!]{4,100})/i)?.[1]?.trim()
    ?? value.match(/\b((?:[A-Z][\p{L}\d'-]*[ -]){1,7}(?:Corridor|Bridge|Flyover|Road|Station|Depot|Jetty|Terminal|Port|Dock|Marina|Park|Reservoir|Scheme|Project|Pipeline|Plan|Extension))\b/u)?.[1];
}

function locationsFrom(value) {
  const named = Array.from(value.matchAll(/\b(?:location|locality|ward|village|taluk|planning district|zone)\s*(?:name|no\.?)?\s*:\s*([^;.!]{2,76})/gi), (match) => match[1].trim());
  const endpoints = value.match(/\bfrom\s+([\p{L}][\p{L}\d .'’-]{1,55}?)\s+to\s+([\p{L}][\p{L}\d .'’-]{1,65}?)(?=\s+(?:via|along|for|with|covering|measuring)\b|[;,\n]|$)/iu);
  return [...new Set([...named, ...(endpoints?.slice(1).map((part) => part.trim().replace(/\.$/, '')) ?? [])])].slice(0, 4);
}

export function extractEvidence(pages, { scope, citySpecific, keepSnippets }) {
  const city = cityPattern(scope.aliases);
  const other = cityPattern(scope.otherCities);
  const mixed = pages.some(({ text }) => text.split('\n').some((line) => !attributionLine.test(line.trim()) && other.test(line)));
  const publication = pages.slice(0, 2)
    .flatMap(({ text }) => text.split('\n'))
    .find((line) => /^\s*(?:published(?:\s+on)?|publication date|press release dated)\s*[:–-]?\s+/i.test(line));
  const evidence = [];
  const seen = new Set();
  let ambiguous = false;
  for (const { number, text, table } of pages) {
    let section = 'unverified';
    const pageEvidence = [];
    for (const snippet of evidenceWindows(text)) {
      const value = snippet.normalize('NFKC').replace(/\s+/g, ' ').trim();
      if (attributionLine.test(value)) continue;
      const inCity = city.test(value);
      const elsewhere = other.test(value);
      const heading = value.length <= 100 && !/[.!?]$/.test(value) && !statuses.some(([, pattern]) => pattern.test(value));
      if (heading && (inCity || elsewhere)) section = inCity && !elsewhere ? 'explicit-city' : 'elsewhere';
      const sheet = sheetHeading.test(value);
      const status = stageOf(value);
      const kind = classifyDocument(value);
      const work = firstWork(value);
      const titledHeading = status !== 'unknown' && workType.test(value) && /^[\p{Lu}\p{N}\s&/-]{5,75}$/u.test(value)
        ? value : undefined;
      const locations = locationsFrom(value);
      const extent = Array.from(value.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:kilometres?|kilometers?|km|hectares?|ha|acres?|sq\.?\s*(?:km|m)|stations?)\b/gi), ([match]) => match).slice(0, 4);
      const references = Array.from(value.matchAll(referencePattern), ([, identifier]) => identifier)
        .filter((identifier) => /\d/.test(identifier)).slice(0, 4);
      if (!sheet && !work && !locations.length && !references.length && !(workType.test(value) && status !== 'unknown')
        && !['gazette', 'amendment', 'regulation', 'consultation'].includes(kind)) continue;
      if (elsewhere || (!inCity && section === 'elsewhere')) {
        ambiguous = true;
        continue;
      }
      const geography = inCity || section === 'explicit-city' ? 'explicit-city'
        : citySpecific && !mixed ? 'city-specific-index' : 'unverified';
      if (geography === 'unverified') {
        ambiguous = true;
        continue;
      }
      // Text in different table columns may describe different rows or milestones.
      const safeStatus = table || (sheet && status !== 'proposed') ? 'unknown' : status;
      const title = sheet ? 'Planning map sheet' : work ?? titledHeading ?? ({
        amendment: 'Amendment reference', gazette: 'Gazette or notice reference',
        regulation: 'Planning regulations', consultation: 'Consultation record',
      }[kind] ?? (safeStatus === 'unknown' ? 'Planning evidence' : 'Reported milestone'));
      const uniqueKey = value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);
      pageEvidence.push({
        page: number, title, work, status: safeStatus, locations, extent, references, dateMention: isoDate(value),
        scope: geography, ...(sheet ? { sheetFormat: 'pdf-sheet-unclassified' } : {}), table,
        ...(keepSnippets ? { snippet: snippet.slice(0, 360) } : {}),
      });
    }
    pageEvidence.sort((a, b) => Number(Boolean(b.sheetFormat)) - Number(Boolean(a.sheetFormat))
      || Number(b.status !== 'unknown') - Number(a.status !== 'unknown'));
    evidence.push(...pageEvidence.slice(0, 3));
  }
  return { evidence, ambiguous, publishedOn: publication ? isoDate(publication) : undefined };
}
