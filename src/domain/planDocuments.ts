import type { PlanCityName } from './planArea.mjs';

export type DocumentKind = 'policy' | 'government-brief' | 'project-report' | 'consultation' | 'gazette' | 'amendment' | 'regulation' | 'map-sheet' | 'other';
export type DocumentFormat = 'text-pdf' | 'pdf-needs-ocr' | 'vector-sheet' | 'raster-sheet' | 'mixed-sheet' | 'pdf-sheet-unclassified' | 'image-sheet' | 'unknown';
export type MilestoneStatus = 'approved' | 'construction' | 'consultation' | 'proposed' | 'tendered' | 'completed' | 'cancelled' | 'unknown';

export interface PlanPageEvidence {
  readonly page: number;
  readonly title: string;
  readonly work?: string;
  readonly locations: readonly string[];
  readonly extent: readonly string[];
  readonly references: readonly string[];
  readonly status: MilestoneStatus;
  readonly dateMention?: string;
  readonly scope: 'explicit-city' | 'city-specific-index' | 'unverified';
  readonly sheetFormat?: DocumentFormat;
  readonly table: boolean;
  readonly snippet?: string;
}

export interface PlanningDocument {
  readonly url: string;
  readonly indexUrl?: string;
  readonly publisher: string;
  readonly title: string;
  readonly kind: DocumentKind;
  readonly format: DocumentFormat;
  readonly outcome: 'extracted' | 'unknown' | 'unsupported' | 'failed';
  readonly note?: string;
  readonly publishedOn?: string;
  readonly totalPages?: number;
  readonly inspectedPages?: number;
  readonly sha256?: string;
  readonly previousSha256?: string;
  readonly alternateUrls?: readonly string[];
  readonly evidence: readonly PlanPageEvidence[];
}

export interface PlanCompilation {
  readonly area: PlanCityName | null;
  readonly coverage: 'partial' | 'unsupported' | 'failed' | 'unknown';
  readonly compiledAt: string;
  readonly indexChecked: boolean;
  readonly batch?: number;
  readonly hasMore?: boolean;
  readonly discoveredCount?: number;
  readonly documents: readonly PlanningDocument[];
  readonly note: string;
}
