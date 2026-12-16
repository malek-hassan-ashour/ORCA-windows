import React, { useEffect, useState } from 'react';
import {
  Compass,
  Film,
  Home,
  Info,
  Library,
  Settings,
  Users
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { ChannelView } from './components/ChannelView';
import { CountryPickerModal } from './components/CountryPickerModal';
import { DownloadsModal } from './components/DownloadsModal';
import { ExploreView } from './components/ExploreView';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { LoginView } from './components/LoginView';
import { SettingsView, type SettingsSection } from './components/SettingsView';
import { ShortsView } from './components/ShortsView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { VideoPlayerView } from './components/VideoPlayerView';
import { I18nProvider, useI18n } from './i18n/useI18n';
import { backendManager } from './services/backendManager';
import { detectCountryIfAllowed, saveManualCountry } from './services/discovery';
import { DAY_MS, orcaDb } from './storage/orcaDb';
import type {
  Account,
  MainTab,
  OrcaConfig,
  RegionalPreferences,
  VideoInfo
} from './types/orca';
import { getLocalizedCountryName } from './utils/countryUtils';

type OverlayRoute =
  | { kind: 'video'; video: VideoInfo }
  | { kind: 'channel'; channelId: string; title?: string }
  | { kind: 'settings'; section: SettingsSection }
  | { kind: 'login' };

function OrcaShell({
  config,
  onUpdateConfig
}: {
  config: OrcaConfig;
  onUpdateConfig: (next: OrcaConfig) => void;
}) {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [routeStack, setRouteStack] = useState<OverlayRoute[]>([]);
  const [regionalPrefs, setRegionalPrefs] = useState<RegionalPreferences>(() => orcaDb.getRegionalPrefs());
  const [account, setAccount] = useState<Account | null>(() => orcaDb.getAccount());
  const [downloads, setDownloads] = useState(() => orcaDb.getDownloads());

  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    backendManager.setNoticeHandlers({
      onDeadInstance: (host) => showToast(t('dead_instance', host)),
      onConnectionError: () => showToast(t('all_instances_failed'))
    });
  }, [t]);

  useEffect(() => {
    detectCountryIfAllowed(false).then((prefs) => setRegionalPrefs(prefs));

    if (config.autoClearCache && Date.now() - config.lastCacheClear > DAY_MS) {
      orcaDb.pruneExpiredVideoCache(DAY_MS);
      onUpdateConfig({ ...config, lastCacheClear: Date.now() });
    }

    if (config.updateInstancesFromUrl) {
      const freqDays = config.updateFrequency;
      const elapsed = Date.now() - config.lastUpdate;
      if (freqDays === 0 || elapsed >= freqDays * DAY_MS) {
        backendManager
          .updateInstancesFromRemote(config.instancesUpdateUrl)
          .then(() => onUpdateConfig(orcaDb.getConfig()))
          .catch(() => {});
      }
    }
  }, []);

  const currentOverlay = routeStack[routeStack.length - 1] ?? null;

  const pushRoute = (r: OverlayRoute) => {
    setRouteStack((prev) => [...prev, r]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const popRoute = () => {
    setRouteStack((prev) => prev.slice(0, -1));
  };

  const switchMainTab = (tab: MainTab) => {
    setRouteStack([]);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenVideo = (video: VideoInfo) => pushRoute({ kind: 'video', video });
  const handleOpenChannel = (channelId: string, title?: string) => pushRoute({ kind: 'channel', channelId, title });

  const navItems: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t('tab_home'), icon: <Home className="w-5 h-5" /> },
    { id: 'shorts', label: t('tab_shorts'), icon: <Film className="w-5 h-5" /> },
    { id: 'explore', label: t('tab_explore'), icon: <Compass className="w-5 h-5" /> },
    { id: 'subscriptions', label: t('tab_subscriptions'), icon: <Users className="w-5 h-5" /> },
    { id: 'library', label: t('tab_library'), icon: <Library className="w-5 h-5" /> }
  ];

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex flex-col md:flex-row">
      {/* Desktop Monochrome Left Navigation Rail */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen border-e border-[#202020] bg-[#0A0A0A] p-4 justify-between">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => switchMainTab('home')}
            className="flex items-center gap-3 px-2 py-1 text-start"
          >
            <img
              src="./assets/aistudio/ic_launcher_round_c1bef4d7.png"
              alt="ORCA"
              className="w-9 h-9 rounded-full border border-[#2D2D2D]"
            />
            <span className="text-lg font-extrabold tracking-[0.2em] uppercase text-white">ORCA</span>
          </button>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = !currentOverlay && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMainTab(item.id)}
                  className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    active ? 'bg-white text-[#0A0A0A]' : 'text-[#A5A5A5] hover:text-white hover:bg-[#151515]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1 pt-4 border-t border-[#202020]">
          <button
            type="button"
            onClick={() => pushRoute({ kind: 'settings', section: 'hub' })}
            className="w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#A5A5A5] hover:text-white hover:bg-[#151515] transition-colors"
          >
            <Settings className="w-5 h-5" />
            <span>{t('settings')}</span>
          </button>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#A5A5A5] hover:text-white hover:bg-[#151515] transition-colors"
          >
            <Info className="w-5 h-5" />
            <span>{t('about_orca')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header (matches 56dp ORCA Android header) */}
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-[#202020] flex items-center justify-between">
          <button
            type="button"
            onClick={() => switchMainTab('home')}
            className="flex items-center gap-2.5"
          >
            <img
              src="./assets/aistudio/ic_launcher_round_c1bef4d7.png"
              alt="ORCA"
              className="w-8 h-8 rounded-full border border-[#2D2D2D]"
            />
            <span className="text-base font-extrabold tracking-[0.2em] uppercase text-white">ORCA</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => pushRoute({ kind: 'settings', section: 'hub' })}
              className="p-2 rounded-full text-[#A5A5A5] hover:text-white hover:bg-[#151515]"
              aria-label={t('settings')}
            >
              <Settings className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="p-2 rounded-full text-[#A5A5A5] hover:text-white hover:bg-[#151515]"
              aria-label={t('about')}
            >
              <Info className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5">
          {currentOverlay?.kind === 'video' ? (
            <VideoPlayerView
              initialVideo={currentOverlay.video}
              config={config}
              onBack={popRoute}
              onOpenVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onToast={showToast}
            />
          ) : currentOverlay?.kind === 'channel' ? (
            <ChannelView
              channelId={currentOverlay.channelId}
              initialTitle={currentOverlay.title}
              onBack={popRoute}
              onOpenVideo={handleOpenVideo}
              onToast={showToast}
            />
          ) : currentOverlay?.kind === 'login' ? (
            <LoginView
              config={config}
              onBack={popRoute}
              onLoggedIn={(acc) => {
                setAccount(acc);
                popRoute();
              }}
              onToast={showToast}
            />
          ) : currentOverlay?.kind === 'settings' ? (
            <SettingsView
              initialSection={currentOverlay.section}
              config={config}
              regionalPrefs={regionalPrefs}
              account={account}
              onUpdateConfig={onUpdateConfig}
              onUpdateRegional={(next) => {
                orcaDb.saveRegionalPrefs(next);
                setRegionalPrefs(next);
              }}
              onResetConfig={() => {
                const def = orcaDb.resetConfig();
                backendManager.reloadInstances(def);
                onUpdateConfig(def);
              }}
              onOpenCountryPicker={() => setCountryPickerOpen(true)}
              onOpenDownloads={() => {
                setDownloads(orcaDb.getDownloads());
                setDownloadsOpen(true);
              }}
              onOpenAbout={() => setAboutOpen(true)}
              onOpenLogin={() => pushRoute({ kind: 'login' })}
              onLogout={() => {
                orcaDb.saveAccount(null);
                setAccount(null);
                showToast(t('logged_out'));
              }}
              onBack={popRoute}
              onToast={showToast}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              config={config}
              regionalPrefs={regionalPrefs}
              onOpenVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onOpenCountryPicker={() => setCountryPickerOpen(true)}
              onToast={showToast}
            />
          ) : activeTab === 'shorts' ? (
            <ShortsView
              config={config}
              onOpenFullPlayer={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onOpenShortsSettings={() => pushRoute({ kind: 'settings', section: 'shorts' })}
              onToast={showToast}
            />
          ) : activeTab === 'explore' ? (
            <ExploreView
              regionalPrefs={regionalPrefs}
              onOpenCountryPicker={() => setCountryPickerOpen(true)}
              onOpenVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
            />
          ) : activeTab === 'subscriptions' ? (
            <SubscriptionsView
              account={account}
              config={config}
              onOpenLogin={() => pushRoute({ kind: 'login' })}
              onOpenVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onToast={showToast}
            />
          ) : (
            <LibraryView
              account={account}
              onOpenLogin={() => pushRoute({ kind: 'login' })}
              onLogout={() => {
                orcaDb.saveAccount(null);
                setAccount(null);
                showToast(t('logged_out'));
              }}
              onOpenVideo={handleOpenVideo}
              onOpenDownloads={() => {
                setDownloads(orcaDb.getDownloads());
                setDownloadsOpen(true);
              }}
              onOpenSettings={() => pushRoute({ kind: 'settings', section: 'hub' })}
              onOpenAbout={() => setAboutOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Bottom Navigation Pill (bg_floating_nav) */}
      <nav className="md:hidden fixed bottom-3 inset-x-3 z-40">
        <div className="mx-auto max-w-md bg-[#161616]/95 backdrop-blur-xl border border-[#2D2D2D] rounded-full px-2 py-1.5 shadow-2xl grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const active = !currentOverlay && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchMainTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-full transition-colors ${
                  active ? 'bg-white text-[#0A0A0A]' : 'text-[#A5A5A5] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold mt-0.5 truncate max-w-[60px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <CountryPickerModal
        open={countryPickerOpen}
        activeCode={regionalPrefs.userCountry}
        onSelect={(code) => {
          const next = saveManualCountry(code, lang);
          setRegionalPrefs(next);
          showToast(t('region_manual_saved', getLocalizedCountryName(code, lang), code));
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <DownloadsModal
        open={downloadsOpen}
        downloads={downloads}
        onRemove={(id) => {
          orcaDb.removeDownloadRecord(id);
          setDownloads(orcaDb.getDownloads());
        }}
        onOpenVideo={(videoId) =>
          handleOpenVideo({
            id: videoId,
            title: videoId,
            thumbnail: '',
            channel: '',
            channelIcon: '',
            channelId: '',
            duration: '',
            views: -1,
            publishedAt: null
          })
        }
        onClose={() => setDownloadsOpen(false)}
      />

      {/* Toast Notification */}
      {toastMsg ? (
        <div className="fixed bottom-20 md:bottom-6 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-white text-[#0A0A0A] text-xs font-bold shadow-2xl border border-black/10 max-w-[90vw] text-center">
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
}

export function App() {
  const [config, setConfig] = useState<OrcaConfig>(() => orcaDb.getConfig());

  const handleUpdateConfig = (next: OrcaConfig) => {
    orcaDb.saveConfig(next);
    backendManager.reloadInstances(next);
    setConfig(next);
  };

  return (
    <I18nProvider languageSetting={config.language}>
      <OrcaShell config={config} onUpdateConfig={handleUpdateConfig} />
    </I18nProvider>
  );
}

export default App;
