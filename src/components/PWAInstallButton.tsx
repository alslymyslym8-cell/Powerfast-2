import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isRtl } = usePowerFast();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-primary text-on-primary font-semibold cursor-pointer ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isRtl ? 'تثبيت التطبيق' : 'Install app'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>{isRtl ? 'تثبيت على iOS' : 'Install on iOS'}</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowIOSGuide(false)}>
            <div className="w-full max-w-sm rounded-2xl border border-outline-variant bg-surface-card p-5 space-y-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-sm font-bold">{isRtl ? 'التثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}</h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                {isRtl
                  ? '١. اضغط زر المشاركة في شريط Safari.\n٢. اختر «إضافة إلى الشاشة الرئيسية».'
                  : '1. Tap Share in Safari toolbar.\n2. Choose Add to Home Screen.'}
              </p>
              <button type="button" onClick={() => setShowIOSGuide(false)} className="w-full rounded-xl bg-primary py-2 text-xs font-semibold text-on-primary cursor-pointer">
                {isRtl ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const { isRtl } = usePowerFast();
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 start-4 z-50 inline-flex items-center gap-2 rounded-full bg-warning text-white px-3 py-1.5 text-xs font-semibold shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>{isRtl ? 'وضع عدم الاتصال — البيانات المحفوظة فقط' : 'Offline mode — showing saved data'}</span>
    </div>
  );
}
