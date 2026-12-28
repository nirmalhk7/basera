import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSearchIntent, type SearchKind, type SearchLocation } from '@/server/boundaries';
import type { AreaSearchResult } from '@/types/research';
import type { AreaSearchSource } from './AreaSearch';

interface AreaSearchResponse {
  readonly results: AreaSearchResult[];
  readonly source: AreaSearchSource | null;
  readonly locations: SearchLocation[];
}

function normalizedText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function safeSearchSource(value: unknown): AreaSearchSource | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const name = normalizedText(source.name);
  const url = normalizedText(source.url);
  const attribution = normalizedText(source.attribution);
  if (!name || !url || !attribution) return null;

  try {
    const parsedUrl = new URL(url);
    const webProtocol = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
    return webProtocol && !parsedUrl.username && !parsedUrl.password ? { name, url, attribution } : null;
  } catch {
    return null;
  }
}

function searchResponseFrom(payload: unknown): AreaSearchResponse {
  if (Array.isArray(payload)) return { results: payload as AreaSearchResult[], source: null, locations: [] };
  if (payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown }).results)) {
    return {
      results: (payload as { results: AreaSearchResult[] }).results,
      locations: Array.isArray((payload as { locations?: unknown }).locations) ? (payload as { locations: SearchLocation[] }).locations : [],
      source: safeSearchSource((payload as { source?: unknown }).source)
    };
  }
  return { results: [], source: null, locations: [] };
}

async function requestSearch(query: string, kind: SearchKind | undefined, signal: AbortSignal) {
  const params = new URLSearchParams({ q: query });
  if (kind) params.set('kind', kind);
  const response = await fetch(`/api/areas/search?${params}`, { signal });
  if (!response.ok) throw new Error('Area search was unavailable.');
  return searchResponseFrom(await response.json());
}

export function useWorkspaceSearch() {
  const [searchResults, setSearchResults] = useState<AreaSearchResult[]>([]);
  const [locations, setLocations] = useState<SearchLocation[]>([]);
  const [searchSource, setSearchSource] = useState<AreaSearchSource | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => searchAbortRef.current?.abort(), []);

  const searchAreas = useCallback(async (query: string, kind?: SearchKind) => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setIsSearching(true);
    setSearchError(null);
    setHasSearched(true);
    setSearchResults([]);
    setLocations([]);
    setSearchSource(null);
    const intent = parseSearchIntent(query, kind);
    if (!intent.valid) {
      setSearchError(intent.error);
      setIsSearching(false);
      return;
    }
    if (intent.coordinates) {
      setLocations([{ id: 'local:coordinates', displayName: 'Entered coordinates', coordinates: intent.coordinates }]);
      setIsSearching(false);
      return;
    }

    try {
      const searchResponse = await requestSearch(query, kind, controller.signal);
      if (!controller.signal.aborted) {
        setSearchResults(searchResponse.results);
        setLocations(searchResponse.locations);
        setSearchSource(searchResponse.source);
      }
    } catch (error) {
      if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : 'Area search failed.');
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  }, []);

  return { searchResults, locations, searchSource, hasSearched, isSearching, searchError, searchAreas };
}
