import { useState, type FormEvent } from 'react';
import { planCities, resolvePlanArea, type PlanCityKey } from '@/domain/planArea.mjs';
import type { PlanCompilation } from '@/domain/planDocuments';
import { isCompilation } from './planCompilationValidation';

function coverageSummary(coverage: PlanCompilation['coverage']): string {
  if (coverage === 'partial') return 'PDF evidence · unmapped';
  return {unsupported:'Coverage unknown', failed:'Source check failed', unknown:'Evidence unknown'}[coverage];
}

async function requestCompilation(area: string, batch: number, preserveBatch: boolean): Promise<PlanCompilation> {
  const params = new URLSearchParams({ area, batch: String(batch) });
  const response = await fetch(`/api/plans/documents?${params}`, { signal: AbortSignal.timeout(28_000) });
  if (!response.ok) throw new Error('Compilation unavailable');
  const compilation: unknown = await response.json();
  if (!isCompilation(compilation)) throw new Error('Invalid compilation');
  if (preserveBatch && compilation.coverage === 'failed') {
    if (compilation.documents.length === 0) throw new Error('Requested batch unavailable');
  }
  return compilation;
}

export function usePlanCompilation(city: PlanCityKey, onCoverage: (coverage: string | null) => void) {
  const [area, setArea] = useState<string>(planCities[city].name);
  const resolvedCity = resolvePlanArea(area);
  const otherCity = resolvedCity && resolvedCity !== city ? resolvedCity : null;
  const [submittedArea, setSubmittedArea] = useState('');
  const [result, setResult] = useState<PlanCompilation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otherCity) void compile(1);
  }

  async function compile(batch: number, preserveBatch = false) {
    if (loading || !area.trim()) return;
    setLoading(true);
    setSubmittedArea(area.trim());
    setError(false);
    const keepPrevious = !!result && (preserveBatch || area.trim() === submittedArea);
    if (!keepPrevious) setResult(null);
    onCoverage('Checking planning documents');
    try {
      const compilation = await requestCompilation(area.trim(), batch, preserveBatch);
      setResult(compilation);
      onCoverage(coverageSummary(compilation.coverage));
    } catch {
      setError(true);
      onCoverage(keepPrevious && result ? coverageSummary(result.coverage) : 'Source check failed');
    } finally {
      setLoading(false);
    }
  }

  return {area, setArea, otherCity, submittedArea, result, loading, error, submit, compile};
}
