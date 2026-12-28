<div align="center">
  <h1>🗺️ Basera</h1>
  <p><strong>Area intelligence for India</strong></p>
</div>

## Overview

**Basera** is an anonymous, map-first research tool for understanding one selected Indian area through source-attributed Current and Future evidence. Select a boundary, choose a layer, and inspect what a connected source actually returned inside that boundary.

Basera does not estimate prices or rent, recommend purchases, rank areas, produce livability scores, or present modelled measurements as official observations.

## City plans and remote buyer checks

Open `/buyer-check?jurisdiction=maharashtra` to compare a Maharashtra new-build apartment listing with public project details you manually find on the [official MahaRERA portal](https://maharera.maharashtra.gov.in/). Basera reports which entered fields match, differ, or cannot be compared; it does not run a live registry lookup or make purchase, title, payment, or fraud-clearance decisions. The comparison is browser-local and is not saved. This flat check does not cover resale, plots, or other states. Visit `/city-plans` from the map to choose any state or union territory, see reviewed official planning sources or find an authority manually, and choose a flat or plot workflow. The map can show returned existing conditions, but has no live city-plan, filed-proposal, building-permit or rules-potential feed. Its evidence filters separate those stages and leave unverified geometry or parcel matches off the map. The Pune guide remains at `/city-plans/pune`. Neither workflow independently verifies the parcel, title, or payee.

## Evidence model

- **Current** and **Future** evidence stay separate.
- Each feature exposes its source, fetched time, source type, geographic confidence, and coverage state.
- `available` means a source returned usable evidence; `partial` means capped, sparse, or incomplete coverage; `unavailable` means no permitted adapter or local coverage exists; `failed` means the configured source was attempted and failed.
- A successful empty result is shown as “nothing found”; it is not relabelled as a source failure.
- Facts and bounded interpretations are visibly separate. Prose without defensible geometry remains panel evidence, not a map marker.

## Sources and retention

Current production adapters use Nominatim/OpenStreetMap for area discovery and boundaries, Overpass/OpenStreetMap for map features, and CARTO/OSM tiles for basemap rendering. OSM is community-sourced and capped/partial; official planning, transit, environmental, and civic connectors are not live yet.

Official or public-agency sources come first. Formal companies, research institutions, and established news may supplement them. Social media is excluded. Provider terms, attribution, licences, robots rules, rate limits, CAPTCHA restrictions, and permitted cache TTLs apply.

Basera uses expiring technical caches for provider reliability. It does not retain profiles, saved areas, saved reports, durable query history, permanent third-party datasets, or scheduled national crawls.

## Boundary policy

Boundary precedence is official planning or administrative geometry first, verified OpenStreetMap community geometry second, and a user-drawn boundary only when neither is usable. Basera shows the boundary source and confidence and lets the user correct or replace it without creating a user profile.

Points must be inside the selected boundary. Lines and polygons that cross it are retained with an explicit `intersects` label; features wholly outside are excluded. Relation centres are approximate points and never exact footprints.

## ✨ Current capabilities

- Search and confirm Indian area boundaries with Nominatim attribution.
- Query 13 capped Current OpenStreetMap layers using a compact area identity.
- Keep source failures, unavailable layers, partial coverage, and successful empty results distinct.
- Browse and filter returned layer features by name, layer, or source, then inspect their provenance without storing a permanent area profile. Coverage can be incomplete; consult each layer’s status.
- Point-only search results can be located and used to draw a temporary in-tab boundary. It expires after 15 minutes and does not query sources; layers are unavailable for that temporary boundary.
- Download a browser-created JSON source and coverage summary. It distinguishes successful-empty, capped, failed and unavailable results, labels observation freshness, and includes checked BMRCL citation metadata when applicable. It excludes feature text, attributes, and geometry.
- For layers already returned for a parent boundary, draw a strictly contained temporary refinement. Basera filters mappable returned features locally using the same point and intersection policy; it makes no new query and parent coverage and caps continue to apply. Non-spatial and unverified-geometry records are excluded. The refinement expires after 15 minutes.
- In Future mode, an explicitly confirmed Bengaluru city area can request BMRCL Phase 3 document context. Records stay off map and do not establish parcel fit; coverage remains partial. Bounded document batches can be navigated in the panel.
- Locate selected mappable evidence without another request, inspect the layer and geometry legend, recenter the map and use the metric scale, or draw temporary approximate distance and area measurements. Measurements use a spherical Earth approximation and are not surveys or confirmed boundaries.

## 🛠️ Tech Stack

- **Framework:** [Next.js](https://nextjs.org) (App Router)
- **UI Library:** [React 19](https://react.dev)
- **Mapping Engine:** [Leaflet](https://leafletjs.com/)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/)
- **Icons:** [Lucide React](https://lucide.dev/)
- **Testing:** Vitest & React Testing Library

## 🚀 Getting Started

### Prerequisites

Ensure you have Node.js (v20+) installed on your machine.

### Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd basera
   ```

2. Install dependencies:
   ```bash
   npm install
   # or yarn / pnpm / bun
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your browser to view the application.

## 📂 Project Structure

```text
src/
├── app/          # Next.js App Router pages and layouts
├── components/   # Reusable UI and map components (e.g., MapContainerWrapper)
├── services/     # External service integrations
├── data/         # Static datasets, GeoJSON files
├── types/        # TypeScript type definitions
└── utils/        # Helper functions
```

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! Feel free to check the issues page.

## 📝 License

This project is open-source and available under the standard MIT License.

## City planning PDF compiler

Open `/city-plans`, choose a pilot city and select **Compile PDFs**. Each map shows coverage alongside document cards with the authority, PDF page, reported milestone, location mentions and file provenance. PDF findings with unverified geometry stay off the map. These are selected collections, with historical documents included.

- Bengaluru — [BMRCL Phase 3 documents](https://phase3laq.bmrc.co.in/)
- Delhi — [Delhi Planning Department infrastructure reports](https://delhiplanning.delhi.gov.in/planning/write-volume-i)
- Mumbai — [Mumbai Port Authority Future Port documents](https://www.mumbaiport.gov.in/show_content.php?lang=1&level=1&ls_id=157&lid=138)
- Hyderabad — [HMDA revised development plan documents](https://www.hmda.gov.in/revised-development-plan/)

The index registry restricts fetches to approved HTTPS paths and follows zero redirects. On-demand compilation limits index size, document batches, PDF bytes, parser time, and pages. Scans requiring OCR, oversized PDFs, and image-sheet links get explicit review states. Layout-based table detection is provisional. Regional-script place names can help establish city context. Milestone extraction still relies chiefly on English text and can require manual review. The online compiler caches derived records briefly and keeps bounded, process-local hash history for revision detection. It does not archive or republish PDFs or page snippets.

For local PDFs, use the same extractor from the repository root. The local manifest includes bounded original text snippets from supplied files and can carry forward prior version hashes. Keep manifests with sensitive source material on the local machine.

```bash
node scripts/compile-planning-pdfs.mjs Bengaluru plan.pdf > manifest.json
node scripts/compile-planning-pdfs.mjs Bengaluru --previous manifest.json plan.pdf > revised-manifest.json
```

To exercise the production entry point in Chromium, run `npm run build` and then the smoke script. Set `PLAN_SMOKE_CHROMIUM` to the browser executable when needed. Fixture mode uses a synthetic index and mixed-city PDF. Outage mode checks the failed-source state. Live mode makes bounded requests to the official index and its public PDFs.

```bash
node scripts/smoke-planning-documents.mjs fixture
node scripts/smoke-planning-documents.mjs live 3195 delhi
node scripts/smoke-planning-documents.mjs outage 3195 hyderabad
```

### Two-flat handoff

From the Pune guide, open **Compare two flats**. Enter listing claims and manually transcribed details from the exact MahaRERA record for each phase. Enter the same named station, operator, source URL, source date and check date to compare a transit claim. The page labels incomplete, conflicting and older-than-180-day transit evidence; it does not verify a URL, distance, station access, title, permit or payee. Use each clear button to reset one flat, or print the displayed handoff. Entries remain in page memory and are not sent or saved; printing may retain a copy in the destination chosen by the user.
