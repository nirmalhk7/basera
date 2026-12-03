import type { DocumentKind, PlanPageEvidence } from '../src/domain/planDocuments';

export function inspectPlanningPdf(
  bytes: Uint8Array,
  options: { scope: { aliases: readonly string[]; otherCities: readonly string[] }; citySpecific: boolean; keepSnippets: boolean; pageLimit: number },
  signal: AbortSignal,
): Promise<{
  totalPages: number;
  inspectedPages: number;
  hasText: boolean;
  evidence: PlanPageEvidence[];
  publishedOn?: string;
  ambiguous: boolean;
  hasRegionalScript: boolean;
  detectedKind: DocumentKind;
  textCapped: boolean;
}>;
