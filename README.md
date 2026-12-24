# PowerFast Downloader (Web)

PowerFast Downloader — مدير تنزيلات عربي أولاً مع قائمة انتظار مقسّمة، عميل تورنت، بث HLS/DASH، ومتصفح مدمج لالتقاط الوسائط.

Rewritten as a **React + Vite + TypeScript + Tailwind CSS v4** web application from the Android/Kotlin/Jetpack Compose repository `alslymyslym8-cell/powerfast-downloader`.

## What was ported

- **Bilingual Arabic/English UI (RTL/LTR)**: Arabic default (`dir="rtl"`) with instant switching to English (`dir="ltr"`), optional Eastern Arabic numerals (`١٢٣`), and Material 3 light/dark theme tokens.
- **Downloads & Details**: Responsive two-pane workspace (`>= 840px`), segmented progress bars, live speed sparkline, tabs (`Queue` / `Finished` / `All`), status filters, Arabic-normalized search, selection mode, batch edit, error explainer cards, waiting-reason cards, refresh link, mirrors, SHA-256 hash comparison via Web Crypto, and queue reordering.
- **Add, Batch Add & Streams**: Live URL probe card, auto-routing for `magnet:?` links and `.m3u8`/`.mpd` manifests, multi-line batch importer with pattern expansion (`*` and `[01-10]`) and deduplication, and HLS/DASH quality/audio/subtitle picker with DRM refusal.
- **Torrents**: Magnet and `.torrent` file entry, 5-tab inspector (`Info` / `Files` / `Peers` / `Trackers` / `Pieces`), per-file priority control, sequential mode, and torrent settings.
- **Built-in Browser**: Tabs/incognito, address bar (top or bottom), sample media capture lab pages, bookmarks, history, hosts adblock sources, site permissions, and network log.
- **Settings**: Parallel downloads, connections, speed limit, strict proxy validation, daily window, host rules, named proxies, advanced engine options, JSON/TXT/Diagnostics export (Blob download), file import, and About/Licences.

## Browser Preview Constraints (Simulated)

Because web browsers cannot open raw TCP/UDP sockets, run libtorrent, bypass CORS/DRM, or access arbitrary local SAF folders, the download, torrent, stream-fetching, and embedded WebView engines run as a live client-side simulation persisted in `localStorage`.
