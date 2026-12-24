// Generates a downloadable Manifest V3 "Send to PowerFast" companion browser extension ZIP.
// Adds right-click context menu ("Send link/page to PowerFast"), toolbar popup, and optional live Share Bridge push.

import { strToU8, zipSync } from 'fflate';
import { saveBlobToTarget } from './saveTarget';

export async function downloadCompanionExtensionZip(
  appOrigin: string,
  initialBridgeToken?: string | null,
): Promise<{ method: 'folder' | 'browser'; fileName: string }> {
  const origin = appOrigin.replace(/\/+$/, '');
  const manifest = {
    manifest_version: 3,
    name: 'Send to PowerFast Downloader',
    version: '1.1.0',
    description: 'Send links, media, and pages directly to PowerFast Downloader via Share Bridge or web tab.',
    permissions: ['contextMenus', 'activeTab', 'storage'],
    options_ui: {
      page: 'options.html',
      open_in_tab: true,
    },
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: 'Send to PowerFast',
      default_popup: 'popup.html',
    },
  };

  const backgroundJs = `const DEFAULT_ORIGIN = ${JSON.stringify(origin)};

async function getConfig() {
  const stored = await chrome.storage.sync.get(['appOrigin', 'bridgeToken']);
  return {
    appOrigin: (stored.appOrigin || DEFAULT_ORIGIN).replace(/\\/+$/, ''),
    bridgeToken: (stored.bridgeToken || '').trim(),
  };
}

async function sendToPowerFast(url, title, pageUrl) {
  const { appOrigin, bridgeToken } = await getConfig();
  if (bridgeToken) {
    try {
      const res = await fetch(appOrigin + '/api/bridge/enqueue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + bridgeToken,
        },
        body: JSON.stringify({ url, title, pageUrl, source: 'chrome-extension' }),
      });
      if (res.ok) return { ok: true, mode: 'bridge' };
    } catch (_) {
      // fallback to tab below
    }
  }
  const target = appOrigin + '/?url=' + encodeURIComponent(url) + (pageUrl ? '&text=' + encodeURIComponent(pageUrl) : '');
  chrome.tabs.create({ url: target });
  return { ok: true, mode: 'tab' };
}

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

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const { appOrigin } = await getConfig();
  if (info.menuItemId === 'powerfast-send-link' && info.linkUrl) {
    await sendToPowerFast(info.linkUrl, info.selectionText || '', tab && tab.url ? tab.url : '');
  } else if (info.menuItemId === 'powerfast-scan-page' && tab && tab.url) {
    const target = appOrigin + '/?scan=' + encodeURIComponent(tab.url);
    chrome.tabs.create({ url: target });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'SEND_LINK' && msg.url) {
    sendToPowerFast(msg.url, msg.title || '', msg.pageUrl || '').then(sendResponse);
    return true;
  }
  return false;
});
`;

  const popupHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: system-ui, sans-serif; width: 240px; margin: 0; padding: 12px; }
      h3 { margin: 0 0 8px; font-size: 13px; }
      button { width: 100%; padding: 8px; margin-bottom: 6px; border: 1px solid #cbd5e1; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 12px; background: #fff; }
      button.primary { background: #0B57D0; color: #fff; border-color: #0B57D0; }
      small { display: block; color: #64748b; font-size: 11px; margin-top: 4px; }
    </style>
  </head>
  <body>
    <h3>PowerFast Downloader</h3>
    <button class="primary" id="dl">Send active tab to queue</button>
    <button id="scan">Deep scan active page</button>
    <button id="opts">Bridge settings</button>
    <small id="status"></small>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupJs = `const DEFAULT_ORIGIN = ${JSON.stringify(origin)};
const statusEl = document.getElementById('status');

document.getElementById('dl').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;
  const res = await chrome.runtime.sendMessage({ type: 'SEND_LINK', url: tab.url, title: tab.title || '', pageUrl: tab.url });
  if (res && res.mode === 'bridge') {
    statusEl.textContent = 'Sent directly via Share Bridge!';
  } else {
    statusEl.textContent = 'Opened in PowerFast tab.';
  }
});

document.getElementById('scan').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const stored = await chrome.storage.sync.get(['appOrigin']);
  const appOrigin = (stored.appOrigin || DEFAULT_ORIGIN).replace(/\\/+$/, '');
  if (tab && tab.url) chrome.tabs.create({ url: appOrigin + '/?scan=' + encodeURIComponent(tab.url) });
});

document.getElementById('opts').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});
`;

  const optionsHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>PowerFast Bridge Settings</title>
    <style>
      body { font-family: system-ui, sans-serif; max-width: 520px; margin: 28px auto; padding: 0 16px; color: #0f172a; }
      label { display: block; font-size: 12px; font-weight: 600; margin: 12px 0 4px; }
      input { width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; box-sizing: border-box; font-family: monospace; font-size: 12px; }
      button { margin-top: 14px; padding: 8px 16px; border-radius: 8px; border: 0; background: #0B57D0; color: #fff; font-weight: 600; cursor: pointer; }
      small { display: block; color: #64748b; margin-top: 6px; font-size: 12px; }
    </style>
  </head>
  <body>
    <h2>PowerFast Share Bridge Settings</h2>
    <label for="origin">PowerFast App URL</label>
    <input id="origin" type="url" placeholder="https://..." />
    <label for="token">Bearer Bridge Token (optional — enables silent queue push)</label>
    <input id="token" type="password" placeholder="Paste token from Settings → Companion App" />
    <button id="save">Save Settings</button>
    <small id="saved"></small>
    <script src="options.js"></script>
  </body>
</html>
`;

  const optionsJs = `const DEFAULT_ORIGIN = ${JSON.stringify(origin)};
const originInput = document.getElementById('origin');
const tokenInput = document.getElementById('token');
const savedEl = document.getElementById('saved');

chrome.storage.sync.get(['appOrigin', 'bridgeToken'], (res) => {
  originInput.value = res.appOrigin || DEFAULT_ORIGIN;
  tokenInput.value = res.bridgeToken || '';
});

document.getElementById('save').addEventListener('click', () => {
  chrome.storage.sync.set({
    appOrigin: originInput.value.trim().replace(/\\/+$/, ''),
    bridgeToken: tokenInput.value.trim(),
  }, () => {
    savedEl.textContent = 'Saved! Right-click links will now push directly to PowerFast.';
  });
});
`;

  const readme = `PowerFast Downloader Companion Extension v1.1.0
===============================================
1. Unzip this folder.
2. Open chrome://extensions (or edge://extensions).
3. Enable "Developer mode".
4. Click "Load unpacked" and choose the unzipped folder.
5. (Optional) Open Extension Options and paste your Bearer Bridge Token from
   PowerFast Settings -> Companion App to push links silently via POST /api/bridge/enqueue.
   Without a token, links open in a PowerFast browser tab as a fallback.

Configured PowerFast URL: ${origin}
${initialBridgeToken ? 'Note: Paste the token into Extension Options manually (it is never embedded in the ZIP for safety).' : ''}
`;

  const zipped = zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'background.js': strToU8(backgroundJs),
    'popup.html': strToU8(popupHtml),
    'popup.js': strToU8(popupJs),
    'options.html': strToU8(optionsHtml),
    'options.js': strToU8(optionsJs),
    'README.txt': strToU8(readme),
  });

  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const blob = new Blob([copy], { type: 'application/zip' });
  const fileName = 'powerfast-browser-extension.zip';
  const saved = await saveBlobToTarget(blob, fileName);
  return { method: saved.method, fileName };
}
