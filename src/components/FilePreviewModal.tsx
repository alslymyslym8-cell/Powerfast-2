import React, { useEffect, useState } from 'react';
import { X, Download, FileText, Image as ImageIcon, Film, Music, FileQuestion } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import { loadPreviewFileBlob } from '../logic/diskStream';
import { formatBytes } from '../logic/format';

export const FilePreviewModal: React.FC = () => {
  const { previewDownloadId, closePreview, downloads, lang, isRtl, arabicDigits } = usePowerFast();
  const item = previewDownloadId != null ? downloads.find((d) => d.id === previewDownloadId) ?? null : null;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [fileSize, setFileSize] = useState<number>(0);

  useEffect(() => {
    if (previewDownloadId == null) {
      setObjectUrl(null);
      setTextContent(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setTextContent(null);
    setObjectUrl(null);

    (async () => {
      const loaded = await loadPreviewFileBlob(previewDownloadId);
      if (cancelled) return;
      if (!loaded) {
        setError(
          lang === 'ar'
            ? 'النسخة المحلية للمعاينة غير متوفرة (قد يكون الملف أكبر من 40 ميجابايت أو تم حفظه مباشرة إلى القرص).'
            : 'Local preview copy is unavailable (file may exceed 40 MB or was streamed directly to disk).',
        );
        setLoading(false);
        return;
      }

      const mt = (loaded.meta.mimeType || loaded.blob.type || 'application/octet-stream').toLowerCase();
      setMimeType(mt);
      setFileSize(loaded.blob.size);

      if (mt.startsWith('text/') || mt.includes('json') || mt.includes('xml') || mt.includes('csv') || mt.includes('javascript')) {
        const text = await loaded.blob.slice(0, 256 * 1024).text();
        if (!cancelled) {
          setTextContent(text);
          setLoading(false);
        }
        return;
      }

      createdUrl = URL.createObjectURL(loaded.blob);
      setObjectUrl(createdUrl);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewDownloadId, lang]);

  useEffect(() => {
    if (previewDownloadId == null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePreview();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewDownloadId, closePreview]);

  if (previewDownloadId == null || !item) return null;

  const isImage = mimeType.startsWith('image/');
  const isVideo = mimeType.startsWith('video/');
  const isAudio = mimeType.startsWith('audio/');
  const isPdf = mimeType === 'application/pdf' || /\.pdf$/i.test(item.fileName);

  const Icon = isImage ? ImageIcon : isVideo ? Film : isAudio ? Music : isPdf || textContent != null ? FileText : FileQuestion;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={closePreview}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-card text-on-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{item.fileName}</h2>
              <p className="text-xs text-on-surface-variant" dir="ltr">
                {mimeType || 'application/octet-stream'} • {formatBytes(fileSize || item.totalBytes || 0, { sizeUnits: 'binary', arabic: arabicDigits })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {objectUrl && (
              <a
                href={objectUrl}
                download={item.fileName}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant px-2.5 text-xs font-medium hover:bg-surface-container-high"
              >
                <Download className="h-3.5 w-3.5" />
                {lang === 'ar' ? 'حفظ' : 'Save'}
              </a>
            )}
            <button
              type="button"
              onClick={closePreview}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-[260px] flex-1 items-center justify-center overflow-auto bg-surface-container-low p-4">
          {loading && (
            <p className="text-sm text-on-surface-variant">
              {lang === 'ar' ? 'جاري تحميل المعاينة المحلية...' : 'Loading local preview...'}
            </p>
          )}
          {!loading && error && (
            <p className="max-w-md text-center text-sm text-on-surface-variant">{error}</p>
          )}
          {!loading && !error && isImage && objectUrl && (
            <img src={objectUrl} alt={item.fileName} className="max-h-[68vh] max-w-full rounded-lg object-contain shadow" />
          )}
          {!loading && !error && isVideo && objectUrl && (
            <video src={objectUrl} controls className="max-h-[68vh] w-full rounded-lg bg-black" />
          )}
          {!loading && !error && isAudio && objectUrl && (
            <div className="w-full max-w-md rounded-xl border border-outline-variant bg-surface-card p-5">
              <audio src={objectUrl} controls className="w-full" />
            </div>
          )}
          {!loading && !error && isPdf && objectUrl && (
            <object data={objectUrl} type="application/pdf" className="h-[68vh] w-full rounded-lg bg-white">
              <p className="p-4 text-center text-sm text-on-surface-variant">
                {lang === 'ar' ? 'تعذر عرض PDF مضمّناً — استخدم زر حفظ بالأعلى.' : 'Inline PDF preview unavailable — use Save above.'}
              </p>
            </object>
          )}
          {!loading && !error && textContent != null && (
            <pre
              className="max-h-[68vh] w-full overflow-auto rounded-lg border border-outline-variant bg-surface-card p-3 font-mono text-xs leading-relaxed text-on-surface"
              dir="ltr"
            >
              {textContent}
            </pre>
          )}
          {!loading && !error && !isImage && !isVideo && !isAudio && !isPdf && textContent == null && (
            <p className="max-w-md text-center text-sm text-on-surface-variant">
              {lang === 'ar'
                ? 'نوع الملف لا يدعم المعاينة المباشرة داخل المتصفح — يمكنك حفظ نسخة منه بالأعلى.'
                : 'This file type cannot be previewed inline — use the Save button above.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
