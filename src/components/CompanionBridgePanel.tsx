import React, { useEffect, useState } from 'react';
import { Copy, Download, Eye, EyeOff, PlugZap, RefreshCw, RotateCcw } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import { downloadCompanionExtensionZip } from '../logic/extensionPack';

export const CompanionBridgePanel: React.FC = () => {
  const {
    lang,
    bridgeToken,
    bridgeEnabled,
    bridgePendingCount,
    setBridgeEnabled,
    refreshBridgeToken,
    rotateBridgeToken,
    pollBridgeNow,
    copyText,
    showToast,
  } = usePowerFast();
  const [showToken, setShowToken] = useState(false);

  useEffect(() => {
    void refreshBridgeToken();
  }, [refreshBridgeToken]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const enqueueEndpoint = `${origin}/api/bridge/enqueue`;

  const handleDownloadExtension = async () => {
    try {
      await downloadCompanionExtensionZip(origin, bridgeToken);
      showToast(
        lang === 'ar'
          ? 'تم تنزيل حزمة إضافة Chrome / Edge مع إعدادات الجسر.'
          : 'Downloaded Chrome / Edge extension ZIP with Share Bridge settings.',
      );
    } catch {
      showToast(lang === 'ar' ? 'تعذر إنشاء حزمة الإضافة.' : 'Could not build extension archive.');
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-outline-variant bg-surface-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
            <PlugZap className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">
              {lang === 'ar' ? 'جسر الإضافة المباشر (Share Bridge)' : 'Live Extension Share Bridge'}
            </h3>
            <p className="text-xs text-on-surface-variant">
              {lang === 'ar'
                ? 'استقبل الروابط من إضافة المتصفح أو الاختصارات مباشرة داخل قائمة الانتظار.'
                : 'Push links from the browser extension or shortcuts straight into your queue.'}
            </p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={bridgeEnabled}
            onChange={(e) => setBridgeEnabled(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          {lang === 'ar' ? 'استقبال تلقائي (كل 4ث)' : 'Auto-poll (4s)'}
        </label>
      </div>

      <div className="space-y-2 rounded-xl border border-outline-variant bg-surface-container-low p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-on-surface-variant">
            {lang === 'ar' ? 'رابط الإرسال (POST)' : 'Enqueue Endpoint (POST)'}
          </span>
          <button
            type="button"
            onClick={() => copyText(enqueueEndpoint)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary hover:bg-surface-container-high"
          >
            <Copy className="h-3 w-3" />
            {lang === 'ar' ? 'نسخ' : 'Copy'}
          </button>
        </div>
        <code className="block truncate font-mono text-[11px]" dir="ltr">{enqueueEndpoint}</code>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-2">
          <span className="font-medium text-on-surface-variant">
            {lang === 'ar' ? 'رمز Bearer السري' : 'Bearer Token'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-on-surface-variant hover:bg-surface-container-high"
            >
              {showToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {showToken ? (lang === 'ar' ? 'إخفاء' : 'Hide') : (lang === 'ar' ? 'إظهار' : 'Reveal')}
            </button>
            {bridgeToken && (
              <button
                type="button"
                onClick={() => copyText(bridgeToken, lang === 'ar' ? 'تم نسخ رمز الجسر' : 'Bridge token copied')}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary hover:bg-surface-container-high"
              >
                <Copy className="h-3 w-3" />
                {lang === 'ar' ? 'نسخ' : 'Copy'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void rotateBridgeToken()}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-on-surface-variant hover:bg-surface-container-high"
            >
              <RotateCcw className="h-3 w-3" />
              {lang === 'ar' ? 'تدوير' : 'Rotate'}
            </button>
          </div>
        </div>
        <code className="block truncate font-mono text-[11px]" dir="ltr">
          {bridgeToken ? (showToken ? bridgeToken : `${bridgeToken.slice(0, 6)}••••••••••••••••••••${bridgeToken.slice(-4)}`) : '—'}
        </code>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void pollBridgeNow()}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-outline-variant bg-surface px-3 text-xs font-medium hover:bg-surface-container-high"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {lang === 'ar' ? `جلب المعلّق (${bridgePendingCount})` : `Poll pending (${bridgePendingCount})`}
          </button>
          <button
            type="button"
            onClick={handleDownloadExtension}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-on-primary hover:opacity-95"
          >
            <Download className="h-3.5 w-3.5" />
            {lang === 'ar' ? 'تنزيل إضافة المتصفح (.zip)' : 'Download extension (.zip)'}
          </button>
        </div>
      </div>
    </div>
  );
};
