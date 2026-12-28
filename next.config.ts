import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Keep Turbopack and output tracing scoped to this app when sibling projects
  // in the parent directory have their own lockfiles.
  turbopack: {
    root: path.join(__dirname),
  },
  async headers() {
    return [
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ];
  },
  outputFileTracingRoot: path.join(__dirname),
  outputFileTracingIncludes: {
    '/api/plans/documents': [
      './scripts/read-planning-pdf.mjs',
      './src/server/plan-documents/evidence.mjs',
      './node_modules/pdfjs-dist/package.json',
      './node_modules/pdfjs-dist/legacy/build/pdf.mjs',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/@napi-rs/canvas*/**/*',
    ],
  },
};

export default nextConfig;
