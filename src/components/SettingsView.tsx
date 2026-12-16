import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  Film,
  Globe,
  HardDrive,
  Info,
  PlayCircle,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Sliders,
  Trash2
} from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { backendManager } from '../services/backendManager';
import { detectCountryIfAllowed } from '../services/discovery';
import { orcaDb } from '../storage/orcaDb';
import type {
  Account,
  AppLanguage,
  BackendKind,
  ConvertCodec,
  OrcaConfig,
  RegionalPreferences,
  VideoQuality
} from '../types/orca';
import { getLocalizedCountryName } from '../utils/countryUtils';
import { isValidHttpUrl, normalizeUrl } from '../utils/orcaUtils';

export type SettingsSection =
  | 'hub'
  | 'general'
  | 'region'
  | 'shorts'
  | 'playback'
  | 'downloads'
  | 'network'
  | 'privacy'
  | 'storage'
  | 'about';

function ToggleRow({
  title,
  desc,
  checked,
  onChange
}: {
  title: string;
  desc?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 p-4 cursor-pointer hover:bg-[#1A1A1A] transition-colors">
      <div className="space-y-1">
        <div className="text-sm font-semibold text-white">{title}</div>
        {desc ? <div className="text-xs text-[#A5A5A5] leading-relaxed">{desc}</div> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          checked ? 'bg-white border-white' : 'bg-[#0A0A0A] border-[#2D2D2D]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform ${
            checked ? 'translate-x-5 rtl:-translate-x-5 bg-[#0A0A0A]' : 'translate-x-1 rtl:-translate-x-1 bg-[#777777]'
          }`}
        />
      </button>
    </label>
  );
}

const BACKEND_LISTS: Array<{
  kind: BackendKind;
  field: keyof Pick<
    OrcaConfig,
    'invidiousInstances' | 'yt2009Instances' | 'pipedInstances' | 'typeTypeInstances' | 'ytApiLegacyInstances'
  >;
  label: string;
  placeholder: string;
}> = [
  { kind: 'invidious', field: 'invidiousInstances', label: 'Invidious', placeholder: 'https://inv.nadeko.net' },
  { kind: 'yt2009', field: 'yt2009Instances', label: 'yt2009', placeholder: 'http://yt2009.example.org' },
  { kind: 'piped', field: 'pipedInstances', label: 'Piped (apiUrl[,proxyUrl])', placeholder: 'https://pipedapi.kavin.rocks' },
  { kind: 'typetype', field: 'typeTypeInstances', label: 'TypeType', placeholder: 'https://typetype.example.org' },
  { kind: 'ytapilegacy', field: 'ytApiLegacyInstances', label: 'YtAPILegacy', placeholder: 'http://45.132.96.44:2823' }
];

export function SettingsView({
  initialSection = 'hub',
  config,
  regionalPrefs,
  account,
  onUpdateConfig,
  onUpdateRegional,
  onResetConfig,
  onOpenCountryPicker,
  onOpenDownloads,
  onOpenAbout,
  onOpenLogin,
  onLogout,
  onBack,
  onToast
}: {
  initialSection?: SettingsSection;
  config: OrcaConfig;
  regionalPrefs: RegionalPreferences;
  account: Account | null;
  onUpdateConfig: (next: OrcaConfig) => void;
  onUpdateRegional: (next: RegionalPreferences) => void;
  onResetConfig: () => void;
  onOpenCountryPicker: () => void;
  onOpenDownloads: () => void;
  onOpenAbout: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}) {
  const { lang, t } = useI18n();
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [expandedBackend, setExpandedBackend] = useState<BackendKind | null>('piped');
  const [newInstanceInput, setNewInstanceInput] = useState('');
  const [updatingRemote, setUpdatingRemote] = useState(false);
  const [testingInstances, setTestingInstances] = useState(false);
  const [healthMap, setHealthMap] = useState<Record<string, { ok: boolean; status: number; latencyMs: number }>>({});
  const [detectingRegion, setDetectingRegion] = useState(false);

  const saveField = <K extends keyof OrcaConfig>(key: K, val: OrcaConfig[K]) => {
    const next = { ...config, [key]: val };
    onUpdateConfig(next);
  };

  const handleBack = () => {
    if (section !== 'hub') setSection('hub');
    else onBack();
  };

  const hubItems: Array<{
    id: SettingsSection;
    icon: React.ReactNode;
    title: string;
    sub: string;
  }> = [
    { id: 'general', icon: <Sliders className="w-5 h-5" />, title: t('settings_cat_general'), sub: t('settings_cat_general_sub') },
    { id: 'region', icon: <Globe className="w-5 h-5" />, title: t('settings_cat_region'), sub: t('settings_cat_region_sub') },
    { id: 'shorts', icon: <Film className="w-5 h-5" />, title: t('settings_cat_shorts'), sub: t('settings_cat_shorts_sub') },
    { id: 'playback', icon: <PlayCircle className="w-5 h-5" />, title: t('settings_cat_playback'), sub: t('settings_cat_playback_sub') },
    { id: 'downloads', icon: <Download className="w-5 h-5" />, title: t('settings_cat_downloads'), sub: t('settings_cat_downloads_sub') },
    { id: 'network', icon: <Server className="w-5 h-5" />, title: t('settings_cat_network'), sub: t('settings_cat_network_sub') },
    { id: 'privacy', icon: <Shield className="w-5 h-5" />, title: t('settings_cat_privacy'), sub: t('settings_cat_privacy_sub') },
    { id: 'storage', icon: <HardDrive className="w-5 h-5" />, title: t('settings_cat_storage'), sub: t('settings_cat_storage_sub') },
    { id: 'about', icon: <Info className="w-5 h-5" />, title: t('settings_cat_about'), sub: t('settings_cat_about_sub') }
  ];

  const handleAddInstance = (field: keyof Pick<OrcaConfig, 'invidiousInstances' | 'yt2009Instances' | 'pipedInstances' | 'typeTypeInstances' | 'ytApiLegacyInstances'>, kind: BackendKind) => {
    const raw = newInstanceInput.trim();
    if (!raw) return;
    if (kind === 'piped' && raw.includes(',')) {
      const parts = raw.split(',').map((p) => normalizeUrl(p));
      if (parts.length !== 2 || !isValidHttpUrl(parts[0]) || !isValidHttpUrl(parts[1])) {
        onToast(t('incorrect_url'));
        return;
      }
      const clean = `${parts[0]},${parts[1]}`;
      if (config[field].includes(clean)) {
        onToast(t('instance_exist'));
        return;
      }
      saveField(field, [...config[field], clean]);
      setNewInstanceInput('');
      return;
    }

    const clean = normalizeUrl(raw);
    if (!isValidHttpUrl(clean)) {
      onToast(t('incorrect_url'));
      return;
    }
    if (config[field].includes(clean)) {
      onToast(t('instance_exist'));
      return;
    }
    saveField(field, [...config[field], clean]);
    setNewInstanceInput('');
  };

  const handleRemoteUpdate = async () => {
    setUpdatingRemote(true);
    try {
      await backendManager.updateInstancesFromRemote(config.instancesUpdateUrl);
      onUpdateConfig(orcaDb.getConfig());
      onToast(t('ins_upd'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('incorrect_url'));
    } finally {
      setUpdatingRemote(false);
    }
  };

  const handleTestInstances = async () => {
    setTestingInstances(true);
    try {
      const results = await backendManager.testAllConfiguredInstances(config);
      const next: Record<string, { ok: boolean; status: number; latencyMs: number }> = {};
      for (const r of results) {
        next[r.entry] = { ok: r.ok, status: r.status, latencyMs: r.latencyMs };
      }
      setHealthMap(next);
    } finally {
      setTestingInstances(false);
    }
  };

  const handleTestInstances = async () => {
    setTestingInstances(true);
    try {
      const results = await backendManager.testAllConfiguredInstances(config);
      const next: Record<string, { ok: boolean; status: number; latencyMs: number }> = {};
      for (const r of results) {
        next[r.entry] = { ok: r.ok, status: r.status, latencyMs: r.latencyMs };
      }
      setHealthMap(next);
    } finally {
      setTestingInstances(false);
    }
  };

  const cacheStats = orcaDb.getCacheStats();
  const downloadsCount = orcaDb.getDownloads().length;
  const activeCountryName = getLocalizedCountryName(regionalPrefs.userCountry, lang);

  return (
    <div className="max-w-3xl mx-auto pb-24 md:pb-10 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          {t('back')}
        </button>

        <h1 className="text-lg font-bold text-white">
          {section === 'hub'
            ? t('settings')
            : hubItems.find((h) => h.id === section)?.title || t('settings')}
        </h1>
      </div>

      {section === 'hub' ? (
        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
            {hubItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'about') onOpenAbout();
                  else setSection(item.id);
                }}
                className="w-full px-5 py-4 flex items-center justify-between text-start hover:bg-[#1E1E1E] transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="text-white shrink-0">{item.icon}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <div className="text-xs text-[#777777] truncate mt-0.5">{item.sub}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#777777] shrink-0 rtl:rotate-180" />
              </button>
            ))}
          </div>

          <p className="text-[11px] text-[#777777] text-center leading-relaxed px-4">{t('setting_footer')}</p>
        </div>
      ) : null}

      {section === 'general' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 space-y-2">
            <div className="text-sm font-semibold text-white">{t('app_language')}</div>
            <div className="text-xs text-[#A5A5A5]">{t('app_language_desc')}</div>
            <select
              value={config.language}
              onChange={(e) => saveField('language', e.target.value as AppLanguage)}
              className="mt-2 w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white focus:outline-none"
            >
              <option value="system">{t('lang_system')}</option>
              <option value="en">{t('lang_en')}</option>
              <option value="ar">{t('lang_ar')}</option>
            </select>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-sm font-semibold text-white">{t('settings_appearance')}</div>
            <div className="text-xs text-white/90">{t('settings_appearance_value')}</div>
            <div className="text-xs text-[#A5A5A5]">{t('settings_appearance_desc')}</div>
          </div>

          <ToggleRow
            title={t('force_landscape')}
            checked={config.fullscreenRotateLandscape}
            onChange={(val) => saveField('fullscreenRotateLandscape', val)}
          />
          <ToggleRow
            title={t('hide_shorts_recommendations')}
            checked={config.hideShortsRecommendations}
            onChange={(val) => saveField('hideShortsRecommendations', val)}
          />
          <ToggleRow
            title={t('hide_shorts_subscriptions')}
            checked={config.hideShortsSubscriptions}
            onChange={(val) => saveField('hideShortsSubscriptions', val)}
          />

          <div className="p-4 flex items-center justify-between gap-4">
            <div className="text-sm font-semibold text-white">{t('hide_shorts_length')}</div>
            <input
              type="number"
              min={15}
              max={300}
              value={config.shortLengthSeconds}
              onChange={(e) => saveField('shortLengthSeconds', Math.max(15, Math.min(300, Number(e.target.value) || 90)))}
              className="w-24 px-3 py-1.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white text-center font-mono-tabular"
            />
          </div>
        </div>
      ) : null}

      {section === 'region' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">{t('region_current_country')}</div>
              <div className="text-xs text-[#A5A5A5] mt-0.5">
                {activeCountryName} ({regionalPrefs.userCountry})
              </div>
              <div className="text-[11px] text-[#777777] mt-1">
                {t('region_detection_source')}:{' '}
                {regionalPrefs.detectionSource === 'auto_ip'
                  ? t('region_source_auto_ip')
                  : regionalPrefs.detectionSource === 'manual'
                  ? t('region_source_manual')
                  : t('region_source_default')}
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenCountryPicker}
              className="px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold shrink-0"
            >
              {t('region_change_country')}
            </button>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div className="text-sm font-semibold text-white">{t('region_retry_detect')}</div>
            <button
              type="button"
              disabled={detectingRegion}
              onClick={async () => {
                setDetectingRegion(true);
                const next = await detectCountryIfAllowed(true);
                onUpdateRegional(next);
                setDetectingRegion(false);
                onToast(t('region_detect_success', getLocalizedCountryName(next.userCountry, lang), next.userCountry));
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#2A2A2A]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${detectingRegion ? 'animate-spin' : ''}`} />
              {detectingRegion ? t('region_detecting') : t('region_retry_detect')}
            </button>
          </div>

          <ToggleRow
            title={t('region_auto_detect')}
            desc={t('region_auto_detect_desc')}
            checked={regionalPrefs.autoDetect}
            onChange={(val) => onUpdateRegional({ ...regionalPrefs, autoDetect: val })}
          />
          <ToggleRow
            title={t('region_enable_regional')}
            desc={t('region_enable_regional_desc')}
            checked={regionalPrefs.regionalEnabled}
            onChange={(val) => onUpdateRegional({ ...regionalPrefs, regionalEnabled: val })}
          />
          <ToggleRow
            title={t('region_enable_global')}
            desc={t('region_enable_global_desc')}
            checked={regionalPrefs.globalEnabled}
            onChange={(val) => onUpdateRegional({ ...regionalPrefs, globalEnabled: val })}
          />

          <div className="p-4">
            <button
              type="button"
              onClick={() => {
                const count = orcaDb.clearVideoCache();
                onToast(t('region_cache_cleared', count));
              }}
              className="px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#2A2A2A]"
            >
              {t('region_clear_cache')}
            </button>
          </div>
        </div>
      ) : null}

      {section === 'shorts' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <ToggleRow
            title={t('shorts_enable')}
            desc={t('shorts_enable_desc')}
            checked={config.shortsEnabled}
            onChange={(val) => saveField('shortsEnabled', val)}
          />
          <ToggleRow
            title={t('shorts_autoplay')}
            desc={t('shorts_autoplay_desc')}
            checked={config.shortsAutoplay}
            onChange={(val) => saveField('shortsAutoplay', val)}
          />
          <ToggleRow
            title={t('shorts_preload_next')}
            desc={t('shorts_preload_next_desc')}
            checked={config.shortsPreloadNext}
            onChange={(val) => saveField('shortsPreloadNext', val)}
          />
          <ToggleRow
            title={t('shorts_data_saver')}
            desc={t('shorts_data_saver_desc')}
            checked={config.shortsDataSaver}
            onChange={(val) => saveField('shortsDataSaver', val)}
          />
        </div>
      ) : null}

      {section === 'playback' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 space-y-2">
            <div className="text-sm font-semibold text-white">{t('video_quality')}</div>
            <div className="text-xs text-[#A5A5A5]">{t('quality_recommend')}</div>
            <select
              value={config.preferredQuality}
              onChange={(e) => saveField('preferredQuality', e.target.value as VideoQuality)}
              className="mt-2 w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white font-mono-tabular"
            >
              <option value="360">360p</option>
              <option value="480">480p</option>
              <option value="720">720p</option>
              <option value="1080">1080p</option>
            </select>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-sm font-semibold text-white">{t('video_player')}</div>
            <div className="text-xs text-[#A5A5A5] leading-relaxed">{t('video_player_desc')}</div>
            <select
              value={config.useExternalPlayer ? 'external' : 'internal'}
              onChange={(e) => saveField('useExternalPlayer', e.target.value === 'external')}
              className="mt-2 w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white"
            >
              <option value="internal">{t('video_player_internal')}</option>
              <option value="external">{t('video_player_external')}</option>
            </select>
          </div>

          <ToggleRow
            title={t('stream_playback')}
            desc={t('stream_playback_desc')}
            checked={config.streamPlayback}
            onChange={(val) => saveField('streamPlayback', val)}
          />

          <ToggleRow
            title={t('async_uri')}
            desc={t('async_uri_')}
            checked={config.asyncSetVideoUri}
            onChange={(val) => saveField('asyncSetVideoUri', val)}
          />

          <ToggleRow
            title={t('convert_videos')}
            desc={t('conversion_')}
            checked={config.convertVideos}
            onChange={(val) => saveField('convertVideos', val)}
          />

          {config.convertVideos ? (
            <div className="p-4 space-y-2">
              <div className="text-sm font-semibold text-white">{t('video_codec')}</div>
              <select
                value={config.convertCodec}
                onChange={(e) => saveField('convertCodec', e.target.value as ConvertCodec)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white"
              >
                <option value="mpeg4">MPEG-4 Visual</option>
                <option value="mpeg4_360">MPEG-4 Visual 360p (yt2009)</option>
                <option value="h263">H.263 (YtAPILegacy)</option>
              </select>
            </div>
          ) : null}
        </div>
      ) : null}

      {section === 'downloads' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 space-y-1.5">
            <div className="text-sm font-semibold text-white">{t('settings_downloads_behavior')}</div>
            <div className="text-xs text-[#A5A5A5] leading-relaxed">{t('settings_downloads_behavior_desc')}</div>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-sm font-semibold text-white">{t('download_folder')}</div>
            <input
              type="text"
              value={config.downloadFolder}
              onChange={(e) => saveField('downloadFolder', e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white font-mono-tabular"
            />
          </div>

          <div className="p-4">
            <button
              type="button"
              onClick={onOpenDownloads}
              className="px-4 py-2.5 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
            >
              {t('settings_browse_downloads')} ({downloadsCount})
            </button>
          </div>
        </div>
      ) : null}

      {section === 'network' ? (
        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
            <ToggleRow
              title={t('update_instances_url')}
              checked={config.updateInstancesFromUrl}
              onChange={(val) => saveField('updateInstancesFromUrl', val)}
            />

            <div className="p-4 space-y-2">
              <div className="text-xs font-semibold text-[#A5A5A5]">{t('url')}</div>
              <input
                type="url"
                value={config.instancesUpdateUrl}
                onChange={(e) => saveField('instancesUpdateUrl', e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-xs text-white font-mono-tabular"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <select
                  value={config.updateFrequency}
                  onChange={(e) => saveField('updateFrequency', Number(e.target.value) as 0 | 1 | 2 | 3)}
                  className="px-3 py-2 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-xs text-white"
                >
                  <option value={0}>{t('update_freq_0')}</option>
                  <option value={1}>{t('update_freq_1')}</option>
                  <option value={2}>{t('update_freq_2')}</option>
                  <option value={3}>{t('update_freq_3')}</option>
                </select>

                <button
                  type="button"
                  disabled={updatingRemote}
                  onClick={handleRemoteUpdate}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updatingRemote ? 'animate-spin' : ''}`} />
                  {updatingRemote ? t('updating_instances') : t('update')}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
            <div className="p-4">
              <div className="text-sm font-semibold text-white">{t('settings_instances_list_title')}</div>
              <div className="text-xs text-[#A5A5A5] mt-0.5">{t('settings_instances_list_desc')}</div>
            </div>

            {BACKEND_LISTS.map((b) => {
              const isOpen = expandedBackend === b.kind;
              const items = config[b.field];
              return (
                <div key={b.kind} className="bg-[#151515]">
                  <button
                    type="button"
                    onClick={() => setExpandedBackend(isOpen ? null : b.kind)}
                    className="w-full px-4 py-3.5 flex items-center justify-between text-start hover:bg-[#1E1E1E]"
                  >
                    <span className="text-sm font-semibold text-white">
                      {b.label} <span className="text-xs text-[#777777] font-mono-tabular">({items.length})</span>
                    </span>
                    {isOpen ? <ChevronDown className="w-4 h-4 text-[#A5A5A5]" /> : <ChevronRight className="w-4 h-4 text-[#A5A5A5] rtl:rotate-180" />}
                  </button>

                  {isOpen ? (
                    <div className="px-4 pb-4 space-y-2.5">
                      {items.map((url) => {
                        const status = healthMap[url];
                        return (
                          <div
                            key={url}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0A0A0A] border border-[#202020]"
                          >
                            <span className="text-xs text-[#E0E0E0] font-mono-tabular truncate flex-1">{url}</span>
                            {status ? (
                              <span
                                className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded border shrink-0 ${
                                  status.ok
                                    ? 'border-white/40 text-white bg-[#1A1A1A]'
                                    : 'border-[#333333] text-[#777777] bg-[#121212]'
                                }`}
                              >
                                {status.ok
                                  ? `OK · ${status.latencyMs}ms`
                                  : status.status > 0
                                  ? `HTTP ${status.status}`
                                  : t('instance_offline')}
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => saveField(b.field, items.filter((u) => u !== url))}
                              className="p-1 text-[#777777] hover:text-white shrink-0"
                              title={t('remove')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newInstanceInput}
                          onChange={(e) => setNewInstanceInput(e.target.value)}
                          placeholder={b.placeholder}
                          className="flex-1 px-3 py-2 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-xs text-white font-mono-tabular placeholder-[#555555]"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddInstance(b.field, b.kind)}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white text-[#0A0A0A] text-xs font-bold shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t('add_instance')}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}

            <div className="p-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testingInstances}
                onClick={handleTestInstances}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold hover:bg-[#E5E5E5]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingInstances ? 'animate-spin' : ''}`} />
                {testingInstances ? t('testing_instances') : t('test_instances')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetConfig();
                  setHealthMap({});
                  onToast(t('ins_upd'));
                }}
                className="px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#2A2A2A]"
              >
                {t('reset_defaults')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {section === 'privacy' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 space-y-1.5">
            <div className="text-sm font-semibold text-white">{t('settings_privacy_tls_title')}</div>
            <div className="text-xs text-[#A5A5A5] leading-relaxed">{t('settings_privacy_tls_desc')}</div>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">{t('settings_privacy_account_title')}</div>
              <div className="text-xs text-[#A5A5A5] mt-0.5">
                {account ? `${t('settings_privacy_account_signed_in')} (${account.instanceUrl})` : t('settings_privacy_account_guest')}
              </div>
            </div>
            {account ? (
              <button
                type="button"
                onClick={onLogout}
                className="px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white"
              >
                {t('logout')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
              >
                {t('login')}
              </button>
            )}
          </div>

          <div className="p-4 space-y-1.5">
            <div className="text-sm font-semibold text-white">{t('settings_privacy_permissions_title')}</div>
            <div className="text-xs text-[#A5A5A5] leading-relaxed">{t('settings_privacy_permissions_desc')}</div>
          </div>
        </div>
      ) : null}

      {section === 'storage' ? (
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <div className="p-4 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">{t('settings_storage_cache_usage')}</div>
              <div className="text-xs text-[#A5A5A5] mt-0.5 font-mono-tabular">
                {cacheStats.itemCount} items ({Math.max(1, Math.round(cacheStats.approxBytes / 1024))} KB)
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (cacheStats.itemCount === 0) {
                  onToast(t('clear_cache_empty'));
                  return;
                }
                const cleared = orcaDb.clearVideoCache();
                onToast(t('clear_cache_done', cleared));
              }}
              className="px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white"
            >
              {t('clear_video_cache')}
            </button>
          </div>

          <div className="p-4 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">{t('settings_storage_downloads_usage')}</div>
              <div className="text-xs text-[#A5A5A5] mt-0.5 font-mono-tabular">{downloadsCount} saved entries</div>
            </div>
            <button
              type="button"
              onClick={onOpenDownloads}
              className="px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white"
            >
              {t('settings_browse_downloads')}
            </button>
          </div>

          <ToggleRow
            title={t('auto_clear_cache')}
            desc={t('auto_clear_cache_desc')}
            checked={config.autoClearCache}
            onChange={(val) => saveField('autoClearCache', val)}
          />
        </div>
      ) : null}
    </div>
  );
}
