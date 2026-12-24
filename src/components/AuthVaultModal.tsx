import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Trash2, X, Plus } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';

export const AuthVaultModal: React.FC = () => {
  const { authVaultOpen, closeAuthVault, vaultHosts, addVaultHost, removeVaultHost, clearVault, lang, isRtl } = usePowerFast();
  const [host, setHost] = useState('');
  const [authorization, setAuthorization] = useState('');
  const [cookie, setCookie] = useState('');
  const [referer, setReferer] = useState('');
  const [userAgent, setUserAgent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authVaultOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeAuthVault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authVaultOpen, closeAuthVault]);

  if (!authVaultOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const headers: Record<string, string> = {};
    if (authorization.trim()) headers.authorization = authorization.trim();
    if (cookie.trim()) headers.cookie = cookie.trim();
    if (referer.trim()) headers.referer = referer.trim();
    if (userAgent.trim()) headers['user-agent'] = userAgent.trim();

    if (!host.trim() || Object.keys(headers).length === 0) {
      setError(
        lang === 'ar'
          ? 'أدخل اسم النطاق وترويسة واحدة على الأقل.'
          : 'Enter a domain name and at least one header value.',
      );
      return;
    }

    setSaving(true);
    const res = await addVaultHost(host.trim(), headers);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Failed to save host headers.');
      return;
    }
    setHost('');
    setAuthorization('');
    setCookie('');
    setReferer('');
    setUserAgent('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={closeAuthVault}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-card text-on-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">
                {lang === 'ar' ? 'خزنة المصادقة المؤقتة للجلسة' : 'Session Auth Vault'}
              </h2>
              <p className="text-xs text-on-surface-variant">
                {lang === 'ar'
                  ? 'تُحفظ في الذاكرة المؤقتة فقط (حتى 4 ساعات) ولا تُخزّن أبداً في المتصفح.'
                  : 'Held in server memory only (max 4h). Never saved to localStorage.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthVault}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-4">
          <div className="flex items-start gap-2 rounded-xl border border-outline-variant bg-surface-container-low p-3 text-xs text-on-surface-variant">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>
              {lang === 'ar'
                ? 'استخدم هذه الخزنة للروابط المصرح لك بالوصول إليها فقط (مثل بوابات الجامعات أو إصدارات GitHub الخاصة). القيم لا تُعاد عرضها بعد الحفظ.'
                : 'Use this vault strictly for legitimate downloads you are authorized to access (e.g. course portals or private GitHub releases). Values are never echoed back after saving.'}
            </p>
          </div>

          <form onSubmit={handleAdd} className="space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-on-surface-variant">
                {lang === 'ar' ? 'النطاق (مثال: files.university.edu)' : 'Domain (e.g. files.university.edu)'}
              </label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="files.example.edu"
                dir="ltr"
                className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-on-surface-variant">Authorization</label>
                <input
                  type="password"
                  value={authorization}
                  onChange={(e) => setAuthorization(e.target.value)}
                  placeholder="Bearer ..."
                  dir="ltr"
                  autoComplete="off"
                  className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-on-surface-variant">Cookie</label>
                <input
                  type="password"
                  value={cookie}
                  onChange={(e) => setCookie(e.target.value)}
                  placeholder="session=..."
                  dir="ltr"
                  autoComplete="off"
                  className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-on-surface-variant">Referer</label>
                <input
                  type="text"
                  value={referer}
                  onChange={(e) => setReferer(e.target.value)}
                  placeholder="https://portal.example.edu/"
                  dir="ltr"
                  className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-on-surface-variant">User-Agent</label>
                <input
                  type="text"
                  value={userAgent}
                  onChange={(e) => setUserAgent(e.target.value)}
                  placeholder="Mozilla/5.0 ..."
                  dir="ltr"
                  className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
            </div>

            {error && <p className="text-xs text-error">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {saving
                  ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                  : (lang === 'ar' ? 'حفظ للنطاق' : 'Save for domain')}
              </button>
            </div>
          </form>

          <div className="border-t border-outline-variant pt-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-on-surface-variant">
                {lang === 'ar' ? `النطاقات النشطة (${vaultHosts.length})` : `Active domains (${vaultHosts.length})`}
              </h3>
              {vaultHosts.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearVault()}
                  className="text-xs font-medium text-error hover:underline"
                >
                  {lang === 'ar' ? 'مسح الخزنة بالكامل' : 'Wipe vault'}
                </button>
              )}
            </div>
            {vaultHosts.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                {lang === 'ar' ? 'لا توجد نطاقات محفوظة في هذه الجلسة.' : 'No domains stored in this session yet.'}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {vaultHosts.map((entry) => (
                  <li
                    key={entry.host}
                    className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-semibold" dir="ltr">{entry.host}</p>
                      <p className="text-[11px] text-on-surface-variant" dir="ltr">
                        {entry.headerNames.join(', ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeVaultHost(entry.host)}
                      className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container-high hover:text-error"
                      aria-label={lang === 'ar' ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
