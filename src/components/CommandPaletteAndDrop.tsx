import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  Download,
  FolderOpen,
  Globe,
  ListPlus,
  Magnet,
  Search,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import { isHttpUrl, isMagnetUrl } from '../logic/format';
import { downloadCompanionExtensionZip } from '../logic/extensionPack';
import { parseTorrentBytes } from '../logic/bencodeParser';
import { parseChecksumSidecar } from '../logic/templatesAndHash';

interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  Icon: React.FC<{ className?: string }>;
  run: () => void;
}

export function CommandPaletteAndDrop() {
  const {
    s,
    isRtl,
    setActiveRoute,
    openAddModal,
    setBatchModalOpen,
    openSettings,
    openInBrowser,
    openTorrentAdd,
    chooseSaveFolder,
    addBatch,
    showToast,
  } = usePowerFast();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Handle PWA Share Target / companion extension query params (?url=, ?text=, ?scan=)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedScan = params.get('scan');
    const sharedUrl = params.get('url');
    const sharedText = params.get('text');

    if (sharedScan && isHttpUrl(sharedScan)) {
      openInBrowser(sharedScan);
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    const candidate = sharedUrl && isHttpUrl(sharedUrl)
      ? sharedUrl
      : sharedText && isHttpUrl(sharedText.trim())
        ? sharedText.trim()
        : null;

    if (candidate) {
      openAddModal(candidate, sharedText && sharedText !== candidate && isHttpUrl(sharedText) ? sharedText : undefined);
      window.history.replaceState({}, '', window.location.pathname);
    }
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commands = useMemo<CommandAction[]>(
    () => [
      { id: 'add', label: s.actionAddDownload, hint: 'Ctrl+V', Icon: Download, run: () => openAddModal() },
      { id: 'batch', label: s.batchTitle, Icon: ListPlus, run: () => setBatchModalOpen(true) },
      { id: 'downloads', label: s.navDownloads, Icon: Download, run: () => setActiveRoute('downloads') },
      { id: 'browser', label: s.navBrowser, Icon: Globe, run: () => setActiveRoute('browser') },
      { id: 'torrents', label: s.navTorrents, Icon: Magnet, run: () => setActiveRoute('torrents') },
      { id: 'folder', label: s.folderPickBtn, Icon: FolderOpen, run: () => void chooseSaveFolder() },
      { id: 'watchers', label: s.watchTitle, Icon: Bell, run: () => setActiveRoute('browser') },
      {
        id: 'ext',
        label: isRtl ? 'تنزيل إضافة المتصفح (ZIP)' : 'Download browser extension (ZIP)',
        Icon: Archive,
        run: () => {
          void downloadCompanionExtensionZip(window.location.origin).then((res) =>
            showToast(isRtl ? `تم حفظ ${res.fileName}` : `Saved ${res.fileName}`),
          );
        },
      },
      { id: 'settings', label: s.settingsTitle, Icon: Settings, run: () => openSettings('general') },
      { id: 'trash', label: isRtl ? 'الإعدادات · البيانات' : 'Settings · Data', Icon: Trash2, run: () => openSettings('data') },
    ],
    [chooseSaveFolder, isRtl, openAddModal, openSettings, s, setActiveRoute, setBatchModalOpen, showToast],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.id.includes(q));
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  // Global keyboard shortcuts: Ctrl/Cmd+K (Command Palette) & Ctrl/Cmd+V (Instant Add Link)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
        window.setTimeout(() => inputRef.current?.focus(), 20);
        return;
      }

      if (open) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex((i) => Math.max(0, i - 1));
        } else if (e.key === 'Enter' && filtered[activeIndex]) {
          e.preventDefault();
          const cmd = filtered[activeIndex];
          setOpen(false);
          cmd.run();
        }
        return;
      }

      if (!isInputFocused && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        if (navigator.clipboard?.readText) {
          navigator.clipboard
            .readText()
            .then((clip) => {
              const trimmed = clip.trim();
              if (isHttpUrl(trimmed)) {
                openAddModal(trimmed);
              } else if (isMagnetUrl(trimmed)) {
                openTorrentAdd({ magnet: trimmed });
              }
            })
            .catch(() => {
              // clipboard permission denied — ignore silently
            });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filtered, open, openAddModal, openTorrentAdd]);

  // Global drag-and-drop for URLs, .txt/.csv link lists, .sha256sum sidecars, and .torrent files
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);

      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        for (const file of files) {
          const lower = file.name.toLowerCase();
          if (lower.endsWith('.torrent')) {
            try {
              const buf = await file.arrayBuffer();
              const parsed = await parseTorrentBytes(buf);
              openTorrentAdd({ magnet: parsed.magnetUri || undefined, fileName: parsed.metadata.name });
              setActiveRoute('torrents');
              showToast(`${parsed.metadata.name} (${parsed.metadata.files.length} files)`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Invalid .torrent file');
            }
          } else if (/\.(sha256sum|sha1sum|sha512sum|md5sum|sha256)$/i.test(lower)) {
            const text = await file.text();
            const entries = parseChecksumSidecar(text);
            showToast(
              isRtl
                ? `تم قراءة ${entries.length} بصمة من ${file.name}`
                : `Parsed ${entries.length} checksums from ${file.name}`,
            );
          } else if (/\.(txt|csv)$/i.test(lower)) {
            const text = await file.text();
            const urls = text
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter((l) => isHttpUrl(l));
            if (urls.length > 0) {
              const res = addBatch(urls, {});
              showToast(isRtl ? `أُضيف ${res.added} رابط من ${file.name}` : `Added ${res.added} URLs from ${file.name}`);
            }
          }
        }
        return;
      }

      const rawText = (e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '').trim();
      const firstLine = rawText.split(/\r?\n/)[0]?.trim() || '';
      if (isHttpUrl(firstLine)) {
        openAddModal(firstLine);
      } else if (isMagnetUrl(firstLine)) {
        openTorrentAdd({ magnet: firstLine });
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [addBatch, isRtl, openAddModal, openTorrentAdd, setActiveRoute, showToast]);

  return (
    <>
      {dragging && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-primary/15 backdrop-blur-sm border-4 border-dashed border-primary pointer-events-none">
          <div className="rounded-2xl bg-surface-card border border-primary px-8 py-6 text-center shadow-2xl space-y-2">
            <Upload className="w-8 h-8 mx-auto text-primary" />
            <div className="text-sm font-bold">
              {isRtl ? 'أفلت رابطاً أو ملف .txt أو .torrent أو .sha256sum' : 'Drop a URL, .txt, .torrent, or .sha256sum file'}
            </div>
          </div>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] bg-black/50 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-outline-variant bg-surface-card shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-outline-variant/60 px-4 py-3">
              <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isRtl ? 'ابحث عن أمر أو شاشة… (Esc للإغلاق)' : 'Jump to screen or command… (Esc to close)'}
                className="flex-1 bg-transparent text-sm outline-none"
                autoFocus
              />
              <kbd dir="ltr" className="rounded border border-outline-variant px-1.5 py-0.5 text-[10px] font-mono text-on-surface-variant">
                Ctrl+K
              </kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs text-on-surface-variant">{s.xrayNoResults}</div>
              ) : (
                filtered.map((cmd, idx) => {
                  const Icon = cmd.Icon;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        setOpen(false);
                        cmd.run();
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm cursor-pointer ${
                        active ? 'bg-primary-container text-primary font-semibold' : 'text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{cmd.label}</span>
                      </span>
                      {cmd.hint && (
                        <kbd dir="ltr" className="text-[10px] font-mono opacity-70">{cmd.hint}</kbd>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
