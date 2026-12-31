#!/usr/bin/env node
// Connects MDM's browser extension (engine/mdm/extension) to PowerFast's own engine.
//   node scripts/mdm-extension.mjs            register for this user
//   node scripts/mdm-extension.mjs --remove   undo it
// The browser starts a small helper (misterdownloadmanager-nmhost) for the extension. This script
// tells each installed browser where that helper is, through a launcher that points it at
// PowerFast's engine data, so captured downloads land in PowerFast.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = 'com.misterdownloadmanager.host';
// engine/mdm/crates/ipc/src/extension.rs: the unpacked extension's ID and the Firefox add-on's.
const CHROMIUM_ORIGIN = 'chrome-extension://oogbclbbninliongijffeeggalppliok/';
const FIREFOX_ID = 'integration@misterdownloadmanager.com';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const remove = process.argv.includes('--remove');
const win = process.platform === 'win32';
const exe = win ? '.exe' : '';
const dataDir = path.resolve(process.env.MDM_DATA_DIR || path.join(root, '.powerfast', 'mdm-data'));
const hostDir = path.join(root, '.powerfast', 'mdm-host');

function findHelper() {
  const name = `misterdownloadmanager-nmhost${exe}`;
  const dirs = [
    process.env.MDM_BIN_DIR,
    path.join(root, 'engine', 'mdm', 'target', 'release'),
    path.join(root, 'engine', 'mdm', 'target', 'debug'),
    path.join(root, '.powerfast', 'mdm-bin'),
  ].filter(Boolean);
  for (const dir of dirs) {
    const file = path.join(dir, name);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** Folders (Linux, macOS) or registry keys (Windows) where each browser looks the helper up. */
function places() {
  const home = os.homedir();
  if (win) {
    return [
      ['chromium', 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts'],
      ['chromium', 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts'],
      ['chromium', 'HKCU\\Software\\Chromium\\NativeMessagingHosts'],
      ['chromium', 'HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts'],
      ['chromium', 'HKCU\\Software\\Vivaldi\\NativeMessagingHosts'],
      ['firefox', 'HKCU\\Software\\Mozilla\\NativeMessagingHosts'],
    ];
  }
  const mac = process.platform === 'darwin';
  const base = mac ? path.join(home, 'Library', 'Application Support') : path.join(home, '.config');
  const chromium = mac
    ? ['Google/Chrome', 'Chromium', 'Microsoft Edge', 'BraveSoftware/Brave-Browser', 'Vivaldi']
    : ['google-chrome', 'chromium', 'microsoft-edge', 'BraveSoftware/Brave-Browser', 'vivaldi'];
  const firefoxHome = mac ? path.join(base, 'Mozilla') : path.join(home, '.mozilla');
  return [
    ...chromium.map((b) => ['chromium', path.join(base, b, 'NativeMessagingHosts'), path.join(base, b)]),
    ['firefox', path.join(firefoxHome, mac ? 'NativeMessagingHosts' : 'native-messaging-hosts'), firefoxHome],
  ];
}

function manifest(family, launcher) {
  const common = { name: HOST, description: 'PowerFast: Mister Download Manager engine', path: launcher, type: 'stdio' };
  return JSON.stringify(
    family === 'firefox' ? { ...common, allowed_extensions: [FIREFOX_ID] } : { ...common, allowed_origins: [CHROMIUM_ORIGIN] },
    null,
    2,
  );
}

function writeLauncher(helper) {
  fs.mkdirSync(hostDir, { recursive: true });
  if (win) {
    const file = path.join(hostDir, 'powerfast-mdm-host.bat');
    fs.writeFileSync(file, `@echo off\r\nset "MDM_DATA_DIR=${dataDir}"\r\n"${helper}" %*\r\n`);
    return file;
  }
  const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;
  const file = path.join(hostDir, 'powerfast-mdm-host');
  fs.writeFileSync(file, `#!/bin/sh\nMDM_DATA_DIR=${quote(dataDir)} exec ${quote(helper)} "$@"\n`, { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  return file;
}

const reg = (...args) => execFileSync('reg', args, { stdio: 'ignore' });
let done = 0;

if (remove) {
  for (const [family, place] of places()) {
    try {
      if (win) reg('delete', `${place}\\${HOST}`, '/f');
      else {
        const file = path.join(place, `${HOST}.json`);
        // Only ours: a manifest of a separately installed MDM is left alone.
        if (!fs.readFileSync(file, 'utf8').includes(hostDir)) continue;
        fs.rmSync(file);
      }
      done += 1;
      console.log(`Removed (${family}): ${place}`);
    } catch {
      // Not registered there.
    }
  }
  fs.rmSync(hostDir, { recursive: true, force: true });
  console.log(done ? 'The extension no longer reaches PowerFast.' : 'Nothing was registered.');
} else {
  const helper = findHelper();
  if (!helper) {
    console.error('The helper program is not built yet. Run: npm run mdm:build');
    process.exit(1);
  }
  const launcher = writeLauncher(helper);
  for (const [family, place, browserHome] of places()) {
    try {
      if (win) {
        const file = path.join(hostDir, `${HOST}.${family}.json`);
        fs.writeFileSync(file, manifest(family, launcher));
        reg('add', `${place}\\${HOST}`, '/ve', '/t', 'REG_SZ', '/d', file, '/f');
      } else {
        if (!fs.existsSync(browserHome)) continue; // that browser is not installed
        fs.mkdirSync(place, { recursive: true });
        fs.writeFileSync(path.join(place, `${HOST}.json`), manifest(family, launcher));
      }
      done += 1;
      console.log(`Registered (${family}): ${place}`);
    } catch (err) {
      console.error(`Could not register at ${place}: ${err.message}`);
    }
  }
  if (!done) {
    console.error('No supported browser was found for this user.');
    process.exit(1);
  }
  console.log(`\nNow load the extension in the browser:`);
  console.log(`  Chrome, Edge, Brave: open chrome://extensions, turn on Developer mode, "Load unpacked", choose`);
  console.log(`    ${path.join(root, 'engine', 'mdm', 'extension')}`);
  console.log(`  Firefox: open about:debugging, "This Firefox", "Load Temporary Add-on", choose manifest.firefox.json there.`);
  console.log(`Keep PowerFast running: the extension hands downloads to its engine.`);
}
