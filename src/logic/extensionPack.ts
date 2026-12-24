// Generates a downloadable Manifest V3 "Send to PowerFast" companion browser extension ZIP.
// Adds right-click context menu ("Send link/page to PowerFast") and toolbar popup pointing to this app origin.

import { strToU8, zipSync } from 'fflate';
import { saveBlobToTarget } from './saveTarget';

export async function downloadCompanionExtensionZip(appOrigin: string): Promise<{ method: 'folder' | 'browser'; fileName: string }> {
  const origin = appOrigin.replace(/\/+$/, '');
  const manifest = {
    manifest_version: 3,
    name: 'Send to PowerFast Downloader',
    version: '1.0.0',
    description: 'Send links, media, and pages directly to PowerFast Downloader (add download or deep X-Ray scan).',
    permissions: ['contextMenus', 'activeTab'],
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: 'Send to PowerFast',
      default_popup: 'popup.html',
    },
  };

  const backgroundJs = `const APP_ORIGIN = ${JSON.stringify(origin)};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'powerfast-send-link',
    title: 'Send link to PowerFast',
    contexts: ['link'],
  });
  chrome.contextMenus.create({
    id: 'powerfast-scan-page',
    title: 'Deep scan page in PowerFast',
    contexts: ['page'],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'powerfast-send-link' && info.linkUrl) {
    const target = APP_ORIGIN + '/?url=' + encodeURIComponent(info.linkUrl) + (tab && tab.url ? '&text=' + encodeURIComponent(tab.url) : '');
    chrome.tabs.create({ url: target });
  } else if (info.menuItemId === 'powerfast-scan-page' && tab && tab.url) {
    const target = APP_ORIGIN + '/?scan=' + encodeURIComponent(tab.url);
    chrome.tabs.create({ url: target });
  }
});
`;

  const popupHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: system-ui, sans-serif; width: 220px; margin: 0; padding: 12px; }
      h3 { margin: 0 0 8px; font-size: 13px; }
      button { width: 100%; padding: 8px; margin-bottom: 6px; border: 1px solid #cbd5e1; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 12px; background: #fff; }
      button.primary { background: #0B57D0; color: #fff; border-color: #0B57D0; }
    </style>
  </head>
  <body>
    <h3>PowerFast Downloader</h3>
    <button class="primary" id="dl">Add active tab URL</button>
    <button id="scan">Deep scan active page</button>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupJs = `const APP_ORIGIN = ${JSON.stringify(origin)};
document.getElementById('dl').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url) chrome.tabs.create({ url: APP_ORIGIN + '/?url=' + encodeURIComponent(tab.url) });
});
document.getElementById('scan').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url) chrome.tabs.create({ url: APP_ORIGIN + '/?scan=' + encodeURIComponent(tab.url) });
});
`;

  const readme = `PowerFast Downloader Companion Extension
========================================
1. Unzip this folder.
2. Open chrome://extensions (or edge://extensions).
3. Enable "Developer mode".
4. Click "Load unpacked" and choose the unzipped folder.
5. Right-click any link -> "Send link to PowerFast", or click the toolbar icon.

Configured PowerFast URL: ${origin}
`;

  const zipped = zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'background.js': strToU8(backgroundJs),
    'popup.html': strToU8(popupHtml),
    'popup.js': strToU8(popupJs),
    'README.txt': strToU8(readme),
  });

  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const blob = new Blob([copy], { type: 'application/zip' });
  const fileName = 'powerfast-browser-extension.zip';
  const saved = await saveBlobToTarget(blob, fileName);
  return { method: saved.method, fileName };
}
