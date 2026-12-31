// Downloads the official Mister Download Manager release for this computer into
// .powerfast/mdm-bin, checked against the release's own SHA256SUMS.txt.
// Usage: npm run mdm:install   (MDM_VERSION=0.6.1 picks a version)
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = process.env.MDM_VERSION || '0.6.1';
const PLATFORMS = {
  'linux-x64': 'linux-x86_64.tar.gz',
  'linux-arm64': 'linux-arm64.tar.gz',
  'win32-x64': 'x64.zip',
  'win32-arm64': 'arm64.zip',
  'win32-ia32': 'x86.zip',
};

if (!/^\d+\.\d+\.\d+$/.test(VERSION)) throw new Error(`Not a version: ${VERSION}`);
const suffix = PLATFORMS[`${process.platform}-${process.arch}`];
if (!suffix) {
  console.error(
    process.platform === 'darwin'
      ? 'On macOS, install the .dmg from https://github.com/anefzaoui/misterdownloadmanager/releases/latest into Applications; Powerfast finds it there.'
      : `No ready-made build for ${process.platform}-${process.arch}. Build it from source and set MDM_BIN_DIR (docs/MDM.md).`,
  );
  process.exit(1);
}

const base =
  process.env.MDM_RELEASE_URL || `https://github.com/anefzaoui/misterdownloadmanager/releases/download/v${VERSION}`;
const name = `MisterDownloadManager-${VERSION}-${suffix}`;
const target = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), '.powerfast', 'mdm-bin');

async function get(file) {
  const res = await fetch(`${base}/${file}`);
  if (!res.ok) throw new Error(`${file}: the server answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

console.log(`Downloading ${name} ...`);
const [sums, archive] = await Promise.all([get('SHA256SUMS.txt'), get(name)]);
const expected = sums
  .toString('utf8')
  .split(/\r?\n/)
  .map((line) => line.trim().split(/\s+/))
  .find((parts) => parts[1] === name)?.[0];
const actual = crypto.createHash('sha256').update(archive).digest('hex');
if (!expected || expected.toLowerCase() !== actual) {
  throw new Error(`${name} does not match SHA256SUMS.txt (${expected ?? 'not listed'}); nothing was installed.`);
}

const staging = `${target}.new`;
await fs.rm(staging, { recursive: true, force: true });
await fs.mkdir(staging, { recursive: true });
const file = path.join(staging, name);
await fs.writeFile(file, archive);
// Windows 10+ ships bsdtar as tar.exe, which reads .zip too.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const out = spawnSync(tar, ['-xf', file, '-C', staging], { stdio: 'inherit' });
if (out.status !== 0) throw new Error('The archive could not be unpacked.');
await fs.rm(file);

// The programs are at the archive's top or in one folder.
const app = `misterdownloadmanager${process.platform === 'win32' ? '.exe' : ''}`;
let from = staging;
const entries = await fs.readdir(staging);
if (!entries.includes(app)) {
  if (entries.length !== 1) throw new Error('The archive does not hold the programs where expected.');
  from = path.join(staging, entries[0]);
  await fs.access(path.join(from, app));
}
await fs.rm(target, { recursive: true, force: true });
await fs.rename(from, target);
await fs.rm(staging, { recursive: true, force: true });
console.log(`Installed Mister Download Manager ${VERSION} (GPL-3.0-or-later) in ${target}`);
