import type { DocumentKind, PlanPageEvidence } from '../../domain/planDocuments';

export function classifyDocument(value: string): DocumentKind;

export function extractEvidence(
  pages: ReadonlyArray<{ number: number; text: string; table: boolean }>,
  options: { scope: { aliases: readonly string[]; otherCities: readonly string[] }; citySpecific: boolean; keepSnippets: boolean },
): { evidence: PlanPageEvidence[]; ambiguous: boolean; publishedOn?: string };
