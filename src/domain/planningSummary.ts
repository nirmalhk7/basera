import type { PlanCompilation } from '@/domain/planDocuments';

export type PlanningSummary = {
  status: 'unchecked' | 'checking' | 'failed' | PlanCompilation['coverage'];
  compiledAt?: string;
  batch?: number;
  hasMore?: boolean;
  lastAttempt?: { batch: number; status: 'checking' | 'failed' };
  citations: readonly { url: string; publisher: string; page: number; status: string; dateMention?: string; publishedOn?: string }[];
};

export function planningSummary(result: PlanCompilation): PlanningSummary {
  return {
    status: result.coverage, compiledAt: result.compiledAt, batch: result.batch, hasMore: result.hasMore,
    citations: result.documents.flatMap((document) => document.evidence.map((page) => ({ url: document.url, publisher: document.publisher, page: page.page, status: page.status, dateMention: page.dateMention, publishedOn: document.publishedOn }))),
  };
}
