import React, { useEffect, useState } from 'react';
import { Download, Globe, Magnet, Menu, Plus, Rocket } from 'lucide-react';
import { AppRoute, usePowerFast } from './store/usePowerFastStore';
import { DownloadsView } from './components/DownloadsView';
import { TorrentsView, TorrentAddDialog } from './components/TorrentsView';
import { BrowserView } from './components/BrowserView';
import { SettingsView } from './components/SettingsView';
import { MdmView } from './components/MdmView';
import { AddSheet } from './components/AddSheet';
import { BatchAddModal } from './components/BatchAddModal';
import { StreamPickerModal } from './components/StreamPickerModal';
import { CommandPaletteAndDrop } from './components/CommandPaletteAndDrop';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ToastBar } from './components/Common';
import { FilePreviewModal } from './components/FilePreviewModal';
import { AuthVaultModal } from './components/AuthVaultModal';

function useIsTwoPane() {
  const [wide, setWide] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 840 : true));
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 840);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return wide;
}

export default function App() {
  const {
    s,
    totalActiveCount,
    activeRoute,
    setActiveRoute,
    openAddModal,
    toast,
    dismissToast,
  } = usePowerFast();
  const twoPane = useIsTwoPane();

  const navItems: Array<{ id: AppRoute; label: string; icon: typeof Download; badge?: number }> = [
    { id: 'downloads', label: s.navDownloads, icon: Download, badge: totalActiveCount },
    { id: 'torrents', label: s.navTorrents, icon: Magnet },
    { id: 'browser', label: s.navBrowser, icon: Globe },
    { id: 'mdm', label: s.navMdm, icon: Rocket },
    { id: 'settings', label: s.navMore, icon: Menu },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-bg text-on-surface flex-col md:flex-row">
      {/* Desktop navigation rail */}
      <aside className="hidden md:flex w-[84px] flex-col items-center border-e border-outline-variant/60 bg-surface-card py-4 gap-3 shrink-0">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary font-bold text-sm tracking-tight" title={s.appName}>
          PF
        </div>
        <button
          type="button"
          onClick={() => openAddModal()}
          title={s.actionAddDownload}
          className="mt-1 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-container text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
        >
          <Plus className="w-5 h-5" />
        </button>
        <nav className="mt-3 flex flex-1 flex-col items-center gap-2 w-full px-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className="flex flex-col items-center gap-1 w-full py-1.5 cursor-pointer group"
              >
                <span
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-primary-container text-primary' : 'text-on-surface-variant group-hover:bg-surface-container'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                  {item.badge != null && item.badge > 0 && (
                    <span className="absolute -top-0.5 end-1.5 min-w-[16px] h-4 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className={`text-[11px] leading-tight whitespace-nowrap ${active ? 'font-semibold text-on-surface' : 'text-on-surface-variant'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
        <div className="pt-1">
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
        {activeRoute === 'downloads' && <DownloadsView twoPane={twoPane} />}
        {activeRoute === 'torrents' && <TorrentsView />}
        {activeRoute === 'browser' && <BrowserView />}
        {activeRoute === 'mdm' && <MdmView />}
        {activeRoute === 'settings' && <SettingsView />}
      </main>

      {/* Mobile bottom NavigationBar */}
      <nav className="flex md:hidden items-center justify-around border-t border-outline-variant/60 bg-surface-card px-2 py-1.5 shrink-0">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRoute(item.id)}
              className="flex flex-col items-center gap-0.5 py-1 px-2 flex-1 cursor-pointer"
            >
              <span
                className={`relative flex h-7 w-12 items-center justify-center rounded-full ${
                  active ? 'bg-primary-container text-primary' : 'text-on-surface-variant'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                {item.badge != null && item.badge > 0 && (
                  <span className="absolute -top-0.5 end-1.5 min-w-[15px] h-[15px] rounded-full bg-primary text-on-primary text-[9px] font-bold flex items-center justify-center px-1 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </span>
              <span className={`text-[11px] whitespace-nowrap ${active ? 'font-semibold text-on-surface' : 'text-on-surface-variant'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Global modals & toast */}
      <AddSheet />
      <BatchAddModal />
      <StreamPickerModal />
      <TorrentAddDialog />
      <CommandPaletteAndDrop />
      <FilePreviewModal />
      <AuthVaultModal />
      <OfflineIndicator />
      {toast && (
        <ToastBar
          text={toast.text}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onDismiss={dismissToast}
        />
      )}
    </div>
  );
}
