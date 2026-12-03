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
}

interface PlanningAuthority {
  readonly area: 'Bengaluru';
  readonly indexes: readonly DocumentIndex[];
}

export const planAuthorities: Record<'bengaluru', PlanningAuthority> = {
  bengaluru: {
    area: 'Bengaluru',
    indexes: [{
      url: 'https://phase3laq.bmrc.co.in/',
      selector: '#downloads a[href]',
      publisher: 'Bangalore Metro Rail Corporation Limited',
      // The publisher serves downloads as root-level static files. Reject routers, queries and redirects.
      allowedPath: /^\/[\p{L}\p{N} ()_.–-]{1,180}\.(?:pdf|jpe?g|png)$/iu,
      citySpecific: true,
    }],
  },
};
