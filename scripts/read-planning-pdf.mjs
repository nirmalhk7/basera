import { parentPort, workerData } from 'node:worker_threads';
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { classifyDocument, extractEvidence } from '../src/server/plan-documents/evidence.mjs';

const { bytes, pageLimit, scope, citySpecific, keepSnippets } = workerData;
const task = getDocument({
  data: new Uint8Array(bytes),
  useWorkerFetch: false,
  useWasm: false,
  disableFontFace: true,
  stopAtErrors: true,
  verbosity: VerbosityLevel.ERRORS,
});

async function pageText(page) {
  const reader = page.streamTextContent().getReader();
  const rows = new Map();
  let text = '';
  let previousY;
  try {
    while (text.length < 40_000) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const item of value.items) {
        if (!('str' in item)) continue;
        const y = Math.round(item.transform[5]);
        const x = Math.round(item.transform[4] / 12) * 12;
        if (item.str.trim().length > 1) {
          const row = rows.get(y) ?? new Set();
          row.add(x);
          rows.set(y, row);
        }
        if (text && !text.endsWith('\n') && Math.abs(y - previousY) > 5) text += '\n';
        else if (text && !/[\s-]$/.test(text) && !/^[,.;:%)]/.test(item.str)) text += ' ';
        text += item.str.slice(0, 40_000 - text.length);
        if (item.hasEOL) text += '\n';
        previousY = y;
        if (text.length >= 40_000) break;
      }
    }
    const columns = new Map();
    for (const row of rows.values()) {
      if (row.size < 3) continue;
      for (const x of row) columns.set(x, (columns.get(x) ?? 0) + 1);
    }
    const table = [...columns.values()].filter((count) => count >= 4).length >= 3;
    return { text, table, textCapped: text.length >= 40_000 };
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

async function sheetFormat(page) {
  const operations = (await page.getOperatorList()).fnArray;
  const imageOps = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObject];
  const hasImage = operations.some((op) => imageOps.includes(op));
  const hasVector = operations.includes(OPS.constructPath);
  return hasImage ? (hasVector ? 'mixed-sheet' : 'raster-sheet')
    : hasVector ? 'vector-sheet' : 'pdf-sheet-unclassified';
}

try {
  const pdf = await task.promise;
  const pages = [];
  for (let number = 1; number <= Math.min(pdf.numPages, pageLimit); number += 1) {
    const page = await pdf.getPage(number);
    pages.push({ number, ...await pageText(page) });
    page.cleanup();
  }
  const { evidence, publishedOn, ambiguous } = extractEvidence(pages, { scope, citySpecific, keepSnippets });
  for (const number of [...new Set(evidence.filter((item) => item.sheetFormat).map((item) => item.page))].slice(0, 4)) {
    const page = await pdf.getPage(number);
    const format = await sheetFormat(page).catch(() => 'pdf-sheet-unclassified');
    for (const item of evidence) if (item.page === number && item.sheetFormat) item.sheetFormat = format;
    page.cleanup();
  }
  const firstHeading = pages[0]?.text.split('\n').slice(0, 10).join(' ') ?? '';
  parentPort.postMessage({
    totalPages: pdf.numPages, inspectedPages: pages.length,
    hasText: pages.some(({ text }) => (text.match(/\p{L}/gu)?.length ?? 0) >= 3),
    evidence, publishedOn, ambiguous,
    hasRegionalScript: pages.some(({ text }) => /[\p{Script=Devanagari}\p{Script=Telugu}\p{Script=Kannada}]/u.test(text)),
    detectedKind: classifyDocument(firstHeading),
    textCapped: pages.some((page) => page.textCapped),
  });
} finally {
  await task.destroy();
}
