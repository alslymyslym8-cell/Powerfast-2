# R1b Universal Resource Intelligence — Repository Audit & Reconciliation

Date: 2026-12-23  
Runtime audited: **PowerFast Downloader Web Platform** (`React 19 + Vite 6 + Tailwind v4 + Express server.ts`, Node 22).

## 1. Repository Reality Check (Anti-Fabrication Baseline)
- Earlier R1a specifications in `/docs/` reference an Android Kotlin/Gradle multi-module workspace (`:discovery`, `:core`, `:downloads`).
- **This container does NOT contain an Android/Gradle/Kotlin project or physical Android device.**
- Therefore, all Android-native requirements (`AndroidWebViewAdapter`, `GeckoViewAdapter`, `CustomChromiumAdapter`, Android background notifications, Wi-Fi/unmetered enforcement, TalkBack physical device audit) are honestly recorded as **`BLOCKED`** in `/src/data/intelligenceRtm.ts` — never falsely claimed as `VERIFIED`.

## 2. Implemented & Verified Web+Server Intelligence Modules
| Module | Responsibility | Server / Client | Unit Tests |
| --- | --- | --- | --- |
| `src/logic/formatRegistry.ts` | 14+ category extensible format registry, binary magic-byte detector, multi-evidence MIME/extension/content conflict detection | Shared | `src/logic/intelligence.test.ts` |
| `src/logic/documentIntelligence.ts` | UDDRE web analyzer: viewer fingerprinting, page sequence & missing-index detection, declared/observed/restricted coverage, authorized TXT/MD/HTML/JSON exports, Directive §8 reference | Shared | `src/logic/intelligence.test.ts` |
| `src/logic/resourceGraph.ts` | Universal Resource Graph (`nodes`, `edges`, `logicalGroups`), 18 lifecycle states, segment rollup, deduplication, Discovery Levels (`instant`/`smart`/`deep`/`expert`), §16 synthetic fixtures | Shared | `src/logic/intelligence.test.ts` |
| `src/data/intelligenceRtm.ts` | Machine-readable Requirements Traceability Matrix with honest status computation | Shared | `src/logic/intelligence.test.ts` |
| `POST /api/probe/magic` | SSRF-protected, rate-limited, bounded 8 KB Range header binary magic-byte probe | Server (`server.ts`) | Live verified |
| `POST /api/intelligence/analyze` | Reuses compressed `fetchFollowedPageWithDedup` to build live `UniversalResourceGraph` + `DocumentIntelligenceReport` + DRM signaling flags | Server (`server.ts`) | Live verified |
| `src/components/ResourceExplorerModal.tsx` | Integrated browser Explorer: 4 discovery levels, category chips, UDDRE document hero card + 1-click exports, 8 KB magic verification, graph diagnostics JSON export, §8/§16 reference lab, live RTM tab | Client (`BrowserView.tsx`) | Playwright Chromium |

## 3. Security & Privacy Safeguards
- **SSRF & DNS rebinding protection**: `parsePublicHttpUrl` + `resolveSafeTarget` enforce public `http:`/`https:` targets on `/api/probe/magic`, `/api/intelligence/analyze`, `/api/page-reader`, and `/api/inspect`.
- **Bounded parsing & decompression**: `/api/probe/magic` caps header reads at `8192` bytes (`5s` timeout); compressed HTML fetches cap decompressed output at `MAX_HTML_BYTES`.
- **No DRM/paywall circumvention**: Protected/preview-only pages are classified honestly (`PREVIEW_ONLY` / `protected`), never bypassed.
- **XSS-safe rendering**: React escaped output only; all HTML exports escape entities.
- **No leaked secrets**: Optional search provider keys stay strictly in server `process.env`.

## 4. Honest Remaining / Blocked Scope
- Native Android browser engines (`WebView` / `GeckoView` / `CustomChromium`), OS background policies, and physical device benchmarks (`BLOCKED` — require Android repository & device lab).
- On-device OCR / searchable PDF (`UNSUPPORTED` in web bundle — requires Tesseract / ML Kit worker).
- WebRTC / RTSP / RTMP / SRT real-time capture (`UNSUPPORTED` in browser HTTP proxy).
- Full ZIP64 central directory parsing and deep-zoom image tile pyramid stitching (future R1b milestones).
