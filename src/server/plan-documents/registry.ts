import type { PlanCityKey } from '@/domain/planArea.mjs';
import type { DocumentKind } from '@/domain/planDocuments';

export interface DocumentSource {
  readonly url: string;
  readonly title: string;
  readonly publisher: string;
  readonly kind: DocumentKind;
  readonly format: 'pdf' | 'image';
  readonly indexUrl?: string;
  readonly citySpecific: boolean;
}

export interface DocumentIndex {
  readonly url: string;
  readonly selector: string;
  readonly publisher: string;
  readonly allowedPath: RegExp;
  readonly citySpecific: boolean;
  readonly allowedTitle?: RegExp;
  readonly mapSheetTitle?: RegExp;
  readonly indexTimeoutMs?: number;
}

interface PlanningAuthority {
  readonly indexes: readonly DocumentIndex[];
}

export const planAuthorities: Record<PlanCityKey, PlanningAuthority> = {
  bengaluru: {
    indexes: [{
      url: 'https://phase3laq.bmrc.co.in/',
      selector: '#downloads a[href]',
      publisher: 'Bangalore Metro Rail Corporation Limited',
      allowedPath: /^\/[\p{L}\p{N} ()_.–-]{1,180}\.(?:pdf|jpe?g|png)$/iu,
      citySpecific: true,
    }],
  },
  delhi: {
    indexes: [{
      url: 'https://delhiplanning.delhi.gov.in/planning/write-volume-i',
      selector: 'a.tab-view[href]',
      publisher: 'Planning Department, Government of NCT of Delhi',
      allowedPath: /^\/sites\/default\/files\/Planning\/generic_multiple_files\/[\p{L}\p{M}\p{N} ()_.–-]{1,180}\.pdf$/iu,
      allowedTitle: /\b(?:transport|roads?|rail|flood control|irrigation|energy|infrastructure|environment)\b/i,
      citySpecific: true,
    }],
  },
  mumbai: {
    indexes: [{
      url: 'https://www.mumbaiport.gov.in/show_content.php?lang=1&level=1&ls_id=157&lid=138',
      selector: '#dvContents2 .cms-content a[href]',
      publisher: 'Mumbai Port Authority',
      allowedPath: /^\/WriteReadData\/RTF1984\/[\p{L}\p{M}\p{N} ()_.–-]{1,180}\.pdf$/iu,
      citySpecific: true,
    }],
  },
  hyderabad: {
    indexes: [{
      url: 'https://www.hmda.gov.in/revised-development-plan/',
      selector: 'table tbody a[href]',
      publisher: 'Hyderabad Metropolitan Development Authority',
      allowedPath: /^\/wp-content\/uploads\/20\d{2}\/(?:0[1-9]|1[0-2])\/[\p{L}\p{M}\p{N} ()_.–-]{1,180}\.pdf$/iu,
      mapSheetTitle: /^GHMC Circle No\b/i,
      indexTimeoutMs: 10_000,
      citySpecific: true,
    }],
  },
};
