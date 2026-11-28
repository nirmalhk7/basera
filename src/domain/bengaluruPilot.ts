export const bengaluruStatuses = {
  built: { label: 'Built', color: '#6ee7b7' },
  proposed: { label: 'Proposed', color: '#fcd34d' },
  unknown: { label: 'Unknown', color: '#cbd5e1' },
} as const;

export type BengaluruStatus = keyof typeof bengaluruStatuses;

type ReferencePoint = {
  label: string;
  coordinates: [latitude: number, longitude: number];
  href: string;
};

type OfficialRelease = {
  publisher: string;
  title: string;
  publishedAt: string;
  href: string;
};

export type BengaluruRecord = {
  id: string;
  title: string;
  summary: string;
} & (
  | { status: 'built' | 'proposed'; point: ReferencePoint; release: OfficialRelease }
  | { status: 'unknown'; point: null; release: null }
);

export const bengaluruRecords: readonly BengaluruRecord[] = [
  {
    id: 'whitefield-extension',
    status: 'built',
    title: 'Whitefield (Kadugodi) to Krishnarajapura',
    summary: 'The Prime Minister’s Office reported the inauguration of this 13.71 km Namma Metro extension on 25 March 2023.',
    point: {
      label: 'Whitefield (Kadugodi)',
      coordinates: [12.995, 77.758],
      href: 'https://www.wikidata.org/wiki/Q112683422',
    },
    release: {
      publisher: 'Prime Minister’s Office via Press Information Bureau',
      title: 'Whitefield to Krishnarajapura inauguration',
      publishedAt: '2023-03-25',
      href: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=1910674',
    },
  },
  {
    id: 'phase-three-magadi-road',
    status: 'proposed',
    title: 'Hosahalli to Kadabagere',
    summary: 'The Union Cabinet approved this 12.5 km Phase 3 corridor along Magadi Road on 16 August 2024. The pilot records that approval. Current construction and opening status are unverified here.',
    point: {
      label: 'Existing Hosahalli station area',
      coordinates: [12.974, 77.546],
      href: 'https://www.wikidata.org/wiki/Q23838583',
    },
    release: {
      publisher: 'Union Cabinet via Press Information Bureau',
      title: 'Cabinet approval for Bengaluru Metro Phase 3',
      publishedAt: '2024-08-16',
      href: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2046079',
    },
  },
  {
    id: 'parcel-evidence',
    status: 'unknown',
    title: 'Parcel boundaries and impacts',
    summary: 'This pilot has no official parcel boundaries or parcel-level impact records. Missing evidence leaves the impact on any parcel unknown.',
    point: null,
    release: null,
  },
];
