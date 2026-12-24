// Real FFmpeg remuxing & multi-track muxing engine using system ffmpeg/ffprobe.
// Strictly uses execFile with argv arrays (never shell strings) and isolated temp directories.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

let cachedAvailability: { ffmpeg: boolean; ffprobe: boolean; version: string | null } | null = null;

export async function detectFfmpeg(): Promise<{ ffmpeg: boolean; ffprobe: boolean; version: string | null }> {
  if (cachedAvailability) return cachedAvailability;
  let ffmpeg = false;
  let ffprobe = false;
  let version: string | null = null;
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 4000 });
    ffmpeg = true;
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() ?? '';
    const match = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
    version = match ? match[1] : firstLine.slice(0, 60) || 'installed';
  } catch {
    ffmpeg = false;
  }
  try {
    await execFileAsync('ffprobe', ['-version'], { timeout: 4000 });
    ffprobe = true;
  } catch {
    ffprobe = false;
  }
  cachedAvailability = { ffmpeg, ffprobe, version };
  return cachedAvailability;
}

export function sanitizeMediaExt(rawName: string, fallback: string): string {
  const ext = path.extname(rawName || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
  const allowed = new Set(['.ts', '.m2ts', '.mp4', '.m4v', '.m4s', '.mkv', '.webm', '.mov', '.mp3', '.m4a', '.aac', '.opus', '.ogg', '.vtt', '.srt', '.ass', '.bin']);
  return allowed.has(ext) ? ext : fallback;
}

export function sanitizeOutputBaseName(rawName: string): string {
  const base = path.basename(rawName || 'output', path.extname(rawName || ''));
  const clean = base.replace(/[^\w.\-\u0600-\u06FF ]+/g, '_').trim().slice(0, 120);
  return clean || 'output';
}

export interface MuxInputFile {
  role: 'video' | 'audio' | 'subtitle';
  filePath: string;
  originalName: string;
}

export interface ProbeMediaSummary {
  format: string;
  durationSec: number | null;
  sizeBytes: number;
  streams: Array<{
    index: number;
    codecType: string;
    codecName: string;
    width?: number;
    height?: number;
    sampleRate?: string;
    channels?: number;
    language?: string;
  }>;
}

export async function probeMediaFile(filePath: string): Promise<ProbeMediaSummary | null> {
  const caps = await detectFfmpeg();
  if (!caps.ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout) as {
      format?: { format_name?: string; duration?: string; size?: string };
      streams?: Array<{
        index?: number;
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        sample_rate?: string;
        channels?: number;
        tags?: { language?: string };
      }>;
    };
    const stat = await fs.stat(filePath);
    return {
      format: parsed.format?.format_name || 'unknown',
      durationSec: parsed.format?.duration ? Number(parsed.format.duration) : null,
      sizeBytes: stat.size,
      streams: (parsed.streams ?? []).slice(0, 16).map((st, idx) => ({
        index: st.index ?? idx,
        codecType: st.codec_type || 'unknown',
        codecName: st.codec_name || 'unknown',
        width: st.width,
        height: st.height,
        sampleRate: st.sample_rate,
        channels: st.channels,
        language: st.tags?.language,
      })),
    };
  } catch {
    return null;
  }
}

export async function createMuxWorkspace(): Promise<string> {
  const dir = path.join(os.tmpdir(), `powerfast-mux-${crypto.randomUUID()}`);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export async function removeMuxWorkspace(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

export async function remuxAndMuxMedia(opts: {
  workDir: string;
  inputs: MuxInputFile[];
  outputFormat: 'mp4' | 'mkv';
  outputBaseName: string;
  timeoutMs?: number;
}): Promise<{ outputPath: string; outputFileName: string; sizeBytes: number; usedCopy: boolean; commandSummary: string }> {
  const caps = await detectFfmpeg();
  if (!caps.ffmpeg) {
    throw new Error('FFmpeg binary is not available on this server.');
  }
  const video = opts.inputs.find((i) => i.role === 'video');
  const audio = opts.inputs.find((i) => i.role === 'audio');
  const subtitle = opts.inputs.find((i) => i.role === 'subtitle');
  if (!video && !audio) {
    throw new Error('At least one video or audio track is required.');
  }

  const outFormat = opts.outputFormat === 'mkv' ? 'mkv' : 'mp4';
  const safeBase = sanitizeOutputBaseName(opts.outputBaseName);
  const outputFileName = `${safeBase}.${outFormat}`;
  const outputPath = path.join(opts.workDir, `result.${outFormat}`);

  const buildArgs = (copyVideoAudio: boolean): string[] => {
    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];
    const ordered: MuxInputFile[] = [];
    if (video) ordered.push(video);
    if (audio) ordered.push(audio);
    if (subtitle) ordered.push(subtitle);

    for (const inp of ordered) {
      args.push('-i', inp.filePath);
    }

    // Stream mapping
    let inputIdx = 0;
    if (video) {
      args.push('-map', `${inputIdx}:v:0?`);
      if (!audio) {
        args.push('-map', `${inputIdx}:a:0?`);
      }
      inputIdx += 1;
    }
    if (audio) {
      args.push('-map', `${inputIdx}:a:0?`);
      inputIdx += 1;
    }
    if (subtitle) {
      args.push('-map', `${inputIdx}:s:0?`);
    }

    if (copyVideoAudio) {
      args.push('-c:v', 'copy');
      args.push('-c:a', 'copy');
    } else {
      if (video) args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
      args.push('-c:a', 'aac', '-b:a', '128k');
    }

    if (subtitle) {
      args.push('-c:s', outFormat === 'mp4' ? 'mov_text' : 'srt');
    }

    if (outFormat === 'mp4') {
      // Handle ADTS AAC inside MPEG-TS when remuxing into MP4
      if (copyVideoAudio && video && /\.m?ts$/i.test(video.originalName)) {
        args.push('-bsf:a', 'aac_adtstoasc');
      }
      args.push('-movflags', '+faststart');
    }

    args.push(outputPath);
    return args;
  };

  const timeoutMs = opts.timeoutMs ?? 120_000;
  let usedCopy = true;
  let lastError = '';
  let args = buildArgs(true);
  try {
    await execFileAsync('ffmpeg', args, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 });
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    // Retry without bitstream filter if TS didn't have ADTS audio, or fall back to clean transcode
    if (args.includes('-bsf:a')) {
      const noBsf = args.filter((a, i) => a !== '-bsf:a' && args[i - 1] !== '-bsf:a');
      try {
        await execFileAsync('ffmpeg', noBsf, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 });
        args = noBsf;
        lastError = '';
      } catch (err2) {
        lastError = err2 instanceof Error ? err2.message : String(err2);
      }
    }
    if (lastError) {
      usedCopy = false;
      args = buildArgs(false);
      await execFileAsync('ffmpeg', args, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 });
    }
  }

  const stat = await fs.stat(outputPath);
  if (stat.size <= 0) {
    throw new Error('FFmpeg produced an empty output file.');
  }

  const summary = `ffmpeg ${usedCopy ? 'stream-copy remux' : 'transcode mux'} (${opts.inputs.map((i) => i.role).join('+')}) -> .${outFormat}`;
  return { outputPath, outputFileName, sizeBytes: stat.size, usedCopy, commandSummary: summary };
}

export async function concatenateTsAndRemux(opts: {
  workDir: string;
  segmentPaths: string[];
  audioPath?: string | null;
  subtitlePath?: string | null;
  outputBaseName: string;
  outputFormat?: 'mp4' | 'mkv';
}): Promise<{ outputPath: string; outputFileName: string; sizeBytes: number; usedCopy: boolean; commandSummary: string }> {
  if (opts.segmentPaths.length === 0) {
    throw new Error('No segments provided for remuxing.');
  }
  const concatListPath = path.join(opts.workDir, 'concat.txt');
  const escapedLines = opts.segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
  await fs.writeFile(concatListPath, escapedLines, 'utf8');

  const mergedTsPath = path.join(opts.workDir, 'merged.ts');
  await execFileAsync(
    'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', mergedTsPath],
    { timeout: 120_000, maxBuffer: 2 * 1024 * 1024 },
  );

  const inputs: MuxInputFile[] = [{ role: 'video', filePath: mergedTsPath, originalName: 'merged.ts' }];
  if (opts.audioPath) {
    inputs.push({ role: 'audio', filePath: opts.audioPath, originalName: path.basename(opts.audioPath) });
  }
  if (opts.subtitlePath) {
    inputs.push({ role: 'subtitle', filePath: opts.subtitlePath, originalName: path.basename(opts.subtitlePath) });
  }

  return remuxAndMuxMedia({
    workDir: opts.workDir,
    inputs,
    outputFormat: opts.outputFormat ?? 'mp4',
    outputBaseName: opts.outputBaseName,
  });
}
