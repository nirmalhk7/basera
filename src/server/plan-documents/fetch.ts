import { load } from 'cheerio';
import { EnvHttpProxyAgent, type Dispatcher } from 'undici';
import { classifyDocument } from './evidence.mjs';
import type { DocumentIndex, DocumentSource } from './registry';

const proxyConfigured = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
const dispatcher = proxyConfigured ? new EnvHttpProxyAgent() : undefined;

export const INDEX_LIMIT = 512_000;
export const PDF_LIMIT = 4 * 1024 * 1024;

export class DocumentTooLarge extends Error {}
export class UnexpectedDocument extends Error {}

export async function fetchDocumentBytes(url: string, limit: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  // Callers supply only registry URLs or index links matched to a registry rule.
  const response = await fetch(url, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
    headers: { 'User-Agent': 'BaseraPlanning/0.1 (+https://github.com/nirmalhk7/basera)' },
    dispatcher,
  } as RequestInit & { dispatcher?: Dispatcher });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Planning source unavailable');
  }
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body.cancel().catch(() => undefined);
    throw new DocumentTooLarge();
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        throw new DocumentTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

const genericLabel = /^(?:download|view|click to view|pdf|image)$/i;

export function discoverDocuments(html: string, index: DocumentIndex): DocumentSource[] {
  const $ = load(html);
  const origin = new URL(index.url).origin;
  const links = new Map<string, DocumentSource>();
  for (const element of $(index.selector)) {
    const anchor = $(element);
    // The download section itself may be collapsed. Skip explicitly unpublished list entries.
    if (/display\s*:\s*none/i.test(anchor.closest('li, tr').attr('style') ?? '')) continue;
    const href = anchor.attr('href');
    if (!href || href.length > 250) continue;
    let url: URL;
    let decodedPath: string;
    try {
      url = new URL(href, index.url);
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      continue;
    }
    if (url.origin !== origin || url.username || url.password || url.search || !index.allowedPath.test(decodedPath)) continue;
    url.hash = '';
    if (links.has(url.href)) continue;
    const label = anchor.text().replace(/\s+/g, ' ').trim();
    const rowLabel = anchor.closest('tr').text().replace(/\s+/g, ' ').trim();
    const basename = decodedPath.split('/').at(-1) ?? '';
    const title = (label && !genericLabel.test(label) ? label : rowLabel || basename).slice(0, 150);
    const format = /\.pdf$/i.test(basename) ? 'pdf' : 'image';
    links.set(url.href, {
      url: url.href, title, publisher: index.publisher, indexUrl: index.url, citySpecific: index.citySpecific,
      kind: classifyDocument(`${title} ${basename}`), format,
    });
    if (links.size >= 60) break;
  }

  // Give each kind one slot before processing duplicate categories. Notices and changes take precedence.
  const order = ['amendment', 'gazette', 'regulation', 'consultation', 'map-sheet', 'project-report', 'policy', 'government-brief', 'other'];
  const ranked = [...links.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const kinds = new Set<string>();
  const firstOfKind: DocumentSource[] = [];
  const rest: DocumentSource[] = [];
  for (const link of ranked) {
    (kinds.has(link.kind) ? rest : firstOfKind).push(link);
    kinds.add(link.kind);
  }
  return [...firstOfKind, ...rest];
}
