# The MDM engine inside PowerFast

PowerFast carries the full source of Mister Download Manager 0.6.1 in `engine/mdm` (GPL-3.0-or-later; its
licence files are kept there). The server runs that engine without a window and the **MDM** tab of the app
drives it.

## Getting the engine

One of:

- `npm run mdm:build` builds it from `engine/mdm` (needs Rust, cmake and clang; a few minutes).
- `npm run mdm:install` fetches the official release and checks it against its SHA-256 list.
- Set `MDM_BIN_DIR` to a folder that already has `misterdownloadmanager` and `misterdownloadmanager-cli`.

The server starts the engine by itself when it finds it.

## What the MDM tab does

| Tab | From MDM |
| --- | --- |
| Downloads | Multi-connection HTTP, HTTPS, FTP and magnet downloads, pause and resume, checksum, per-download connections, speed limit, proxy, headers and cookies, categories, queues, overall speed limit, saving a finished file to this device |
| Video & media | Qualities, subtitles and thumbnails of a video page, playlists, galleries (yt-dlp, ffmpeg, gallery-dl) |
| Torrents | Magnet links, `.torrent` files, choosing files, creating a torrent |
| Tools | Download from several mirrors, installing and updating the helper programs |
| Devices | Pairing code for the phone remote control, sending downloads to another paired MDM |
| Settings | Connections, proxy and DNS, torrents, video, queues and scheduler, categories, site rules, site logins, debrid accounts, RSS feeds and rules |

## Settings on the server

| Variable | Meaning |
| --- | --- |
| `MDM_DOWNLOADS` | Where files are saved. Default: `~/Downloads/PowerFast` |
| `MDM_DATA_DIR` | The engine's own data. Default: `.powerfast/mdm-data` |
| `MDM_BIN_DIR` | Folder of ready engine programs |
| `MDM_ACCESS_KEY` | At least 24 characters. Without it, only a browser on the same computer may use the engine. With it, any caller that sends the key may, and addresses of private networks are refused |
| `MDM_REMOTE` | `1` turns on MDM's remote control (port 8463) |

## Tests

`npx tsx server/mdm.test.ts`. The last group downloads a file through the real engine with a pause and a
resume and compares its SHA-256; it is skipped when the engine is not built.

## The browser extension

MDM's extension (`engine/mdm/extension`, for Chrome, Edge, Brave, Vivaldi and Firefox) hands the browser's
downloads and videos to PowerFast's engine:

1. `npm run mdm:build` (it also builds the extension's helper program).
2. `npm run mdm:extension` tells each installed browser where the helper is. `npm run mdm:extension -- --remove` undoes it.
3. Load the extension from `engine/mdm/extension` as the command explains.

If Mister Download Manager is also installed on its own on the same computer, the two share one registration
and the last one registered wins.

## What the engine contacts

Without a window the engine never checks for new versions of itself (`engine/mdm/crates/app/src/app.rs`, the
`!self.headless` branch). It keeps the helper programs you installed (yt-dlp, ffmpeg, gallery-dl, Node.js) up
to date from their own official release pages. Nothing is sent to MDM's author.

## Not in the web app yet

MDM's own window and its Android app are in `engine/mdm` but are not wired to this web app. The Android merge
is planned separately.
