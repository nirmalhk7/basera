import { resolve as resolvePath } from 'node:path';
import { Worker } from 'node:worker_threads';

export function inspectPlanningPdf(bytes, options, signal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
  deadline.throwIfAborted();
  // Standalone read/transfer keeps an input's backing buffer private to its parsing worker.
  const data = Uint8Array.from(bytes);
  return new Promise((resolve, reject) => {
    // Load an ordinary Node worker so PDF.js can resolve its own adjacent parser module.
    // The Next route's output trace packages the worker file and those runtime dependencies.
    const worker = Reflect.construct(Worker, [resolvePath(process.cwd(), 'scripts/read-planning-pdf.mjs'), {
      workerData: { bytes: data.buffer, ...options },
      transferList: [data.buffer],
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
      env: {},
      execArgv: [],
    }]);
    function onAbort() {
      reject(new Error('PDF inspection exceeded its time budget'));
      void worker.terminate();
    }
    deadline.addEventListener('abort', onAbort, { once: true });
    worker.once('message', (result) => {
      resolve(result);
      void worker.terminate();
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      deadline.removeEventListener('abort', onAbort);
      reject(new Error('PDF inspection ended without a result'));
    });
  });
}
