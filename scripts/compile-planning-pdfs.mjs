import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPlanDocumentScope, planCities, resolvePlanArea } from '../src/domain/planArea.mjs';
import { inspectPlanningPdf } from './planning-pdf-worker.mjs';

const PDF_LIMIT = 4 * 1024 * 1024;
const MAX_FILES = 8;

async function readFileWithinLimit(path, limit) {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error('Input exceeds the regular-file size limit.');
    const bytes = Buffer.alloc(limit + 1);
    let received = 0;
    while (received <= limit) {
      const { bytesRead } = await handle.read(bytes, received, bytes.length - received);
      if (!bytesRead) break;
      received += bytesRead;
    }
    if (received > limit) throw new Error('Input exceeds the byte limit.');
    return bytes.subarray(0, received);
  } finally {
    await handle.close();
  }
}

async function compileLocal(area, args) {
  const city = area ? resolvePlanArea(area) : null;
  if (!city || !args.length) {
    throw new Error('Usage: node scripts/compile-planning-pdfs.mjs <city> [--previous manifest.json] plan.pdf [plan.pdf ...]');
  }
  let previous = { files: [] };
  if (args[0] === '--previous') {
    if (!args[1]) throw new Error('Pass the previous local manifest path.');
    previous = JSON.parse(await readFileWithinLimit(args[1], 2 * 1024 * 1024));
    if (!Array.isArray(previous.files)) throw new Error('The previous manifest does not contain a files list.');
    args = args.slice(2);
  }
  if (args.length < 1 || args.length > MAX_FILES) throw new Error('Pass one to eight local PDF paths.');

  const previousHashes = new Map(previous.files.map((record) => [record.url, record]));
  const signal = AbortSignal.timeout(42_000);
  const files = [];
  const hashes = new Map();
  for (const file of new Set(args)) {
    const url = pathToFileURL(resolve(file)).href;
    let sha256;
    try {
      if (!/\.pdf$/i.test(file)) throw new Error('A local .pdf path is required.');
      const bytes = await readFileWithinLimit(file, PDF_LIMIT);
      if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('Input does not start with a PDF header.');
      sha256 = createHash('sha256').update(bytes).digest('hex');
      const old = previousHashes.get(url);
      const revisions = [...new Set([...(old?.revisions ?? []), old?.sha256]
        .filter((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) && hash !== sha256))].slice(-8);
      const duplicate = hashes.get(sha256);
      const extraction = duplicate ? undefined : await inspectPlanningPdf(bytes, {
        scope: getPlanDocumentScope(city), citySpecific: false, keepSnippets: true, pageLimit: 32,
      }, signal);
      const outcome = duplicate ? 'duplicate' : !extraction.hasText ? 'unsupported' : extraction.evidence.length ? 'extracted' : 'unknown';
      files.push({ url, sha256, revisions, outcome, duplicateOf: duplicate, ...extraction });
      if (!duplicate) hashes.set(sha256, url);
    } catch (error) {
      files.push({ url, sha256, outcome: 'failed', error: error instanceof Error ? error.message : 'Inspection failed.' });
    }
  }
  return { area: planCities[city].name, compiledAt: new Date().toISOString(), files };
}

try {
  const [area, ...files] = process.argv.slice(2);
  const manifest = await compileLocal(area, files);
  process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
  if (manifest.files.some(({ outcome }) => outcome === 'failed')) process.exitCode = 1;
} catch (error) {
  process.stderr.write(String(error) + '\n');
  process.exitCode = 1;
}
