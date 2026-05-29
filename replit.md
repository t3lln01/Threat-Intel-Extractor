# IOC Extractor & STIX Bundle Generator

A cybersecurity threat intelligence tool that extracts Indicators of Compromise (IOCs) from uploaded documents and generates STIX 2.1 bundles compatible with OpenCTI.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/ioc-extractor run dev` — run the frontend (port varies)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `GEMINI_API_KEY` — Google Gemini API key for IOC extraction

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + shadcn/ui + Tailwind CSS + TanStack Query
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- AI: Google Gemini 2.5 Flash for IOC extraction
- File parsing: pdf-parse (PDF), mammoth (DOCX/DOC), xlsx (XLS/XLSX), native (CSV/TXT)
- STIX: Custom STIX 2.1 bundle builder aligned with OpenCTI data model
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for all API contracts)
- `lib/db/src/schema/jobs.ts` — jobs table schema
- `lib/db/src/schema/iocs.ts` — iocs table schema
- `artifacts/api-server/src/routes/upload.ts` — file upload + async processing
- `artifacts/api-server/src/routes/jobs.ts` — job CRUD + STIX bundle endpoint
- `artifacts/api-server/src/lib/extract-text.ts` — file → text extraction
- `artifacts/api-server/src/lib/ioc-extractor.ts` — OpenAI-powered IOC extraction
- `artifacts/api-server/src/lib/stix.ts` — STIX 2.1 bundle builder
- `artifacts/ioc-extractor/src/` — React frontend

## Architecture decisions

- File processing is fully async: upload returns immediately with job ID, processing happens in background
- OpenAI GPT-4o extracts IOCs via structured JSON prompt; text is truncated at 120k chars (~30k tokens)
- STIX 2.1 bundle maps each IOC type to the correct STIX object (indicator with pattern, or vulnerability for CVEs)
- TLP markings use official STIX TLP marking definition IDs for OpenCTI compatibility
- Jobs poll every 3 seconds on the frontend to show live status transitions
- Uploaded files are deleted from disk after processing (stored only temporarily in os.tmpdir())

## Product

- Upload page: drag-and-drop file upload, live-polling jobs table
- Job detail page: extracted IOC table with type/TLP/confidence, STIX bundle download
- Stats page: aggregated charts by IOC type and job status

## Supported IOC types

ipv4, ipv6, domain, url, email, md5, sha1, sha256, sha512, cve, registry_key, file_path, mac_address, asn

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- After codegen, always run `pnpm run typecheck:libs` before typechecking leaf packages
- `pdf-parse` v2 is a completely different API from v1 — no default function export. Use `const { PDFParse } = await import("pdf-parse")` then `new PDFParse({ data: buffer }).getText()`, then call `.destroy()`
- `pdf-parse` (and `pdfjs-dist`) must be in esbuild's `external` array — bundling it causes worker path resolution failures at runtime (`Cannot find module .../pdf.worker.mjs`)
- `pdfjs-dist` v4 requires `DOMMatrix` (browser-only global) — stub `globalThis.DOMMatrix` before the dynamic import in `extract-text.ts`
- The `/api/upload` endpoint is multipart/form-data and NOT codegen'd — use raw fetch with FormData
- STIX bundle endpoint requires job status = "complete", returns 400 otherwise

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
