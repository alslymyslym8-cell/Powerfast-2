import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Radio, ShieldAlert } from 'lucide-react';
import { ProtectionClass, StreamManifest } from '../types/models';
import { buildSampleStreamManifest } from '../data/seedData';
import { extractFileNameFromUrl, formatNum, isHttpUrl } from '../logic/format';
import { usePowerFast } from '../store/usePowerFastStore';
import { formatItemBytes, Modal } from './Common';
import { fmt } from '../i18n/strings';

function isFixtureStreamUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'example.org' || host.endsWith('.example.org');
  } catch {
    return false;
  }
}

export function StreamPickerModal() {
  const { s, lang, arabicDigits, listPrefs, settings, streamPickerUrl, closeStreamPicker, addStream, setActiveRoute, showToast } = usePowerFast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<StreamManifest | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedSubId, setSelectedSubId] = useState('');
  const [fileName, setFileName] = useState('');

  useEffect(() => {
    if (!streamPickerUrl) {
      setManifest(null);
      setError(null);
      return;
    }

    const baseName = extractFileNameFromUrl(streamPickerUrl).replace(/\.(m3u8|mpd)$/i, '') || 'stream';
    setFileName(`${baseName}.mp4`);
    setError(null);

    const mode = settings.engineMode ?? 'auto';
    const useSim = mode === 'simulation' || (mode === 'auto' && isFixtureStreamUrl(streamPickerUrl));

    if (useSim || !isHttpUrl(streamPickerUrl)) {
      setLoading(true);
      const t = window.setTimeout(() => {
        const m = buildSampleStreamManifest(streamPickerUrl);
        setManifest(m);
        setSelectedVariantId(m.variants[0]?.id ?? '');
        setSelectedAudioId(m.audio[0]?.id ?? '');
        setSelectedSubId(m.subtitles[0]?.id ?? '');
        setLoading(false);
      }, 220);
      return () => window.clearTimeout(t);
    }

    const controller = new AbortController();
    setLoading(true);
    fetch('/api/stream/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: streamPickerUrl }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as StreamManifest & { error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
      })
      .then((data) => {
        setManifest(data);
        setSelectedVariantId(data.variants[0]?.id ?? '');
        setSelectedAudioId(data.audio[0]?.id ?? '');
        setSelectedSubId(data.subtitles[0]?.id ?? '');
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setManifest(null);
        setError(err instanceof Error ? err.message : 'Failed to parse stream manifest.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [settings.engineMode, streamPickerUrl]);

  const isDrm = manifest?.protection === ProtectionClass.DRM_PROTECTED;
  const isRefused = Boolean(manifest?.refusal);
  const chosenVariant = manifest?.variants.find((v) => v.id === selectedVariantId);
  const chosenAudio = manifest?.audio.find((a) => a.id === selectedAudioId);
  const chosenSub = manifest?.subtitles.find((x) => x.id === selectedSubId);
  const hasRealSegments = Boolean(manifest?.isReal && chosenVariant?.segmentUrls && chosenVariant.segmentUrls.length > 0);
  const canStart = Boolean(manifest && !isDrm && !isRefused && chosenVariant && (!manifest.isReal || hasRealSegments));

  const start = () => {
    if (!streamPickerUrl || !manifest || !chosenVariant || !canStart) return;
    const targetName = fileName.trim() || 'stream.mp4';
    const baseOut = targetName.replace(/\.[^.]+$/, '');
    addStream({
      url: streamPickerUrl,
      fileName: targetName,
      qualityLabel: chosenVariant.qualityLabel,
      protocol: manifest.protocol,
      partsTotal: hasRealSegments ? chosenVariant.segmentUrls!.length + (chosenVariant.initUrl ? 1 : 0) : 112,
      estimatedBytes: chosenVariant.estimatedBytes,
      audioLabel: chosenAudio?.name ?? null,
      subtitleLabel: chosenSub?.name ?? null,
      audioUrl: chosenAudio?.url ?? null,
      subtitleUrl: chosenSub?.url ?? null,
      audioFileName: chosenAudio?.url ? `${baseOut}.${chosenAudio.language || 'audio'}.m4a` : null,
      subtitleFileName: chosenSub?.url ? `${baseOut}.${chosenSub.language || 'sub'}.vtt` : null,
      isReal: manifest.isReal,
      initUrl: chosenVariant.initUrl ?? null,
      segmentUrls: chosenVariant.segmentUrls,
    });
    closeStreamPicker();
    showToast(s.browserDownloadsPanel, s.browserOpenAllDownloads, () => setActiveRoute('downloads'));
  };

  return (
    <Modal
      open={streamPickerUrl != null}
      onClose={closeStreamPicker}
      title={s.streamQualityPicker}
      footer={
        <>
          <button type="button" onClick={closeStreamPicker} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
            {s.actionCancel}
          </button>
          {manifest && !isDrm && !isRefused && (
            <button
              type="button"
              disabled={loading || !canStart}
              onClick={start}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-40 cursor-pointer"
            >
              {s.streamStartDownload}
            </button>
          )}
        </>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-on-surface-variant">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{s.streamStateResolving}</span>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-warning/40 bg-warning-container/40 p-4 space-y-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-warning">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{s.streamStateFailed}</span>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">{error}</p>
        </div>
      ) : manifest && isDrm ? (
        <div className="rounded-xl border border-error/30 bg-error-container/50 p-4 space-y-2">
          <div className="flex items-center gap-2 text-error font-semibold text-sm">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{s.errProtectedTitle} ({manifest.protectionSystem ?? 'DRM'})</span>
          </div>
          <p className="text-sm text-on-surface-variant leading-relaxed">{manifest.refusal?.message || s.streamDrmBlocked}</p>
        </div>
      ) : manifest && isRefused ? (
        <div className="rounded-xl border border-warning/40 bg-warning-container/40 p-4 space-y-2">
          <div className="flex items-center gap-2 text-warning font-semibold text-sm">
            <Radio className="w-5 h-5 shrink-0" />
            <span>{manifest.live ? s.streamLiveBlocked : manifest.refusal?.reason}</span>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">{manifest.refusal?.message}</p>
        </div>
      ) : manifest ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${manifest.isReal ? 'bg-success-container text-success' : 'bg-surface-container text-on-surface-variant'}`}>
              {manifest.isReal ? s.streamRealBadge : s.modeBadgeSim}
            </span>
            <span className="text-xs font-semibold text-on-surface-variant">{manifest.protocol}</span>
            {manifest.durationSec != null && manifest.durationSec > 0 && (
              <span className="text-xs text-on-surface-variant tabular-nums">
                {fmt(s.streamDuration, `${Math.floor(manifest.durationSec / 60)}:${String(manifest.durationSec % 60).padStart(2, '0')}`)}
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addNameLabel}</label>
            <input value={fileName} onChange={(e) => setFileName(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm" />
          </div>

          <div className="space-y-1.5">
            {manifest.variants.map((v) => {
              const segCount = v.segmentUrls?.length ?? 0;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors cursor-pointer ${
                    selectedVariantId === v.id ? 'border-primary bg-primary-container/50 font-semibold' : 'border-outline-variant/60 bg-surface-container/40 hover:bg-surface-container'
                  }`}
                >
                  <div className="text-start min-w-0">
                    <div>
                      {v.qualityLabel}{' '}
                      {v.width && v.height && <span className="text-xs text-on-surface-variant font-normal">({v.width}×{v.height})</span>}
                    </div>
                    <div className="text-[11px] font-mono text-on-surface-variant font-normal truncate">
                      {v.codecs}
                      {manifest.isReal && segCount > 0 ? ` · ${fmt(s.streamSegmentsCount, formatNum(segCount, arabicDigits))}` : ''}
                    </div>
                  </div>
                  <div className="text-xs text-on-surface-variant tabular-nums shrink-0">
                    ~{formatItemBytes(v.estimatedBytes, listPrefs.sizeUnits, arabicDigits)} · {formatNum(Math.round(v.bandwidth / 1000), arabicDigits)} kbps
                  </div>
                </button>
              );
            })}
          </div>

          {manifest.isReal && !hasRealSegments && (
            <div className="rounded-xl bg-warning-container/40 border border-warning/40 p-3 text-xs text-on-surface">
              {s.streamNoSegments}
            </div>
          )}

          {manifest.audio.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-on-surface-variant">{s.streamAudioTrack}</label>
              <select value={selectedAudioId} onChange={(e) => setSelectedAudioId(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm">
                {manifest.audio.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}

          {manifest.subtitles.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-on-surface-variant">{s.streamSubtitles}</label>
              <select value={selectedSubId} onChange={(e) => setSelectedSubId(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm">
                <option value="">{s.valueNone}</option>
                {manifest.subtitles.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
              </select>
            </div>
          )}

          {manifest.isReal && (
            <div className="rounded-xl border border-outline-variant bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
              {lang === 'ar'
                ? 'ملاحظة: في المتصفح تُحفَظ المسارات الصوتية والترجمات المنفصلة كملفات مرافقة بجانب الفيديو، كما تُحفَظ مقاطع HLS .ts بصيغتها الأصلية. الدمج في ملف MP4 واحد (remux/mux) يتطلب برنامجاً مرافقاً مع FFmpeg.'
                : 'Note: In the browser, separate audio/subtitle tracks download as companion files alongside the video, and HLS .ts segments stay .ts. Remuxing or muxing into a single MP4 requires a native FFmpeg companion.'}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
