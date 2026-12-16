import type {
  Account,
  ChannelSummary,
  DownloadRecord,
  InteractionEntry,
  InteractionType,
  OrcaConfig,
  RegionalPreferences,
  VideoInfo,
  WatchHistoryEntry
} from '../types/orca';
import { createDefaultConfig, createDefaultRegionalPrefs } from '../services/configDefaults';

const KEYS = {
  CONFIG: 'orca_config_v1',
  AUTH: 'orca_auth_v1',
  SUBSCRIPTIONS_CACHE: 'orca_subs_cache_v1',
  REGIONAL_PREFS: 'orca_regional_prefs_v1',
  VIDEO_CACHE: 'orca_video_cache_v1',
  WATCH_HISTORY: 'orca_watch_history_v1',
  INTERACTIONS: 'orca_interactions_v1',
  SEARCH_HISTORY: 'orca_search_history_v1',
  DOWNLOADS: 'orca_downloads_v1'
};

export const CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
export const DAY_MS = 24 * 60 * 60 * 1000;

interface CachedVideoBucket {
  countryCode: string;
  category: string;
  source: string;
  isShort: boolean;
  cachedAt: number;
  videos: VideoInfo[];
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota overflow
  }
}

export const orcaDb = {
  // --- Config ---
  getConfig(): OrcaConfig {
    const def = createDefaultConfig();
    const saved = readJson<Partial<OrcaConfig>>(KEYS.CONFIG, {});
    const merged: OrcaConfig = { ...def, ...saved };

    // Auto-migrate stale v1 default that only contained unreachable 45.132.96.44:2823
    const hasOnlyLegacyDead =
      merged.invidiousInstances.length === 0 &&
      merged.pipedInstances.length === 0 &&
      merged.yt2009Instances.length === 0 &&
      merged.typeTypeInstances.length === 0 &&
      (merged.ytApiLegacyInstances.length === 0 ||
        (merged.ytApiLegacyInstances.length === 1 &&
          merged.ytApiLegacyInstances[0].includes('45.132.96.44:2823')));

    if (hasOnlyLegacyDead) {
      merged.invidiousInstances = [...def.invidiousInstances];
      merged.pipedInstances = [...def.pipedInstances];
      merged.ytApiLegacyInstances = [];
      merged.instancesVersion = def.instancesVersion;
      writeJson(KEYS.CONFIG, merged);
    }
    return merged;
  },

  saveConfig(cfg: OrcaConfig): void {
    writeJson(KEYS.CONFIG, cfg);
  },

  resetConfig(): OrcaConfig {
    const def = createDefaultConfig();
    writeJson(KEYS.CONFIG, def);
    return def;
  },

  // --- Auth & Subscriptions ---
  getAccount(): Account | null {
    return readJson<Account | null>(KEYS.AUTH, null);
  },

  saveAccount(account: Account | null): void {
    if (!account) {
      localStorage.removeItem(KEYS.AUTH);
      localStorage.removeItem(KEYS.SUBSCRIPTIONS_CACHE);
      return;
    }
    const prev = this.getAccount();
    if (!prev || prev.token !== account.token || prev.instanceUrl !== account.instanceUrl) {
      localStorage.removeItem(KEYS.SUBSCRIPTIONS_CACHE);
    }
    writeJson(KEYS.AUTH, account);
  },

  getSubscribedChannelsCache(): ChannelSummary[] {
    return readJson<ChannelSummary[]>(KEYS.SUBSCRIPTIONS_CACHE, []);
  },

  saveSubscribedChannelsCache(channels: ChannelSummary[]): void {
    writeJson(KEYS.SUBSCRIPTIONS_CACHE, channels);
  },

  updateSubscriptionCache(channelId: string, subscribed: boolean, channel?: ChannelSummary): void {
    const current = this.getSubscribedChannelsCache();
    const exists = current.some((c) => c.id === channelId);
    if (subscribed && !exists) {
      current.push(channel ?? { id: channelId, title: channelId, thumbnail: '' });
    } else if (!subscribed && exists) {
      writeJson(
        KEYS.SUBSCRIPTIONS_CACHE,
        current.filter((c) => c.id !== channelId)
      );
      return;
    }
    writeJson(KEYS.SUBSCRIPTIONS_CACHE, current);
  },

  // --- Regional Preferences ---
  getRegionalPrefs(): RegionalPreferences {
    return { ...createDefaultRegionalPrefs(), ...readJson<Partial<RegionalPreferences>>(KEYS.REGIONAL_PREFS, {}) };
  },

  saveRegionalPrefs(prefs: RegionalPreferences): void {
    writeJson(KEYS.REGIONAL_PREFS, prefs);
  },

  // --- Video Discovery Cache ---
  cacheVideos(videos: VideoInfo[], category: string, source: string, countryCode: string, isShort = false): void {
    if (!videos || videos.length === 0) return;
    const buckets = readJson<Record<string, CachedVideoBucket>>(KEYS.VIDEO_CACHE, {});
    const bucketKey = `${countryCode || 'GLOBAL'}::${category || 'trending'}`;
    buckets[bucketKey] = {
      countryCode: countryCode || 'GLOBAL',
      category: category || 'trending',
      source: source || 'unknown',
      isShort,
      cachedAt: Date.now(),
      videos: videos.slice(0, 60)
    };
    writeJson(KEYS.VIDEO_CACHE, buckets);
  },

  getCachedVideos(countryCode: string, category: string, maxAgeMs = CACHE_TTL_MS): { videos: VideoInfo[]; source: string } | null {
    const buckets = readJson<Record<string, CachedVideoBucket>>(KEYS.VIDEO_CACHE, {});
    const bucketKey = `${countryCode || 'GLOBAL'}::${category || 'trending'}`;
    const bucket = buckets[bucketKey];
    if (!bucket) return null;
    if (maxAgeMs > 0 && Date.now() - bucket.cachedAt > maxAgeMs) return null;
    return { videos: bucket.videos, source: bucket.source };
  },

  pruneExpiredVideoCache(maxAgeMs = DAY_MS): number {
    const buckets = readJson<Record<string, CachedVideoBucket>>(KEYS.VIDEO_CACHE, {});
    const now = Date.now();
    let removed = 0;
    const next: Record<string, CachedVideoBucket> = {};
    for (const [k, b] of Object.entries(buckets)) {
      if (now - b.cachedAt <= maxAgeMs) {
        next[k] = b;
      } else {
        removed += b.videos.length;
      }
    }
    writeJson(KEYS.VIDEO_CACHE, next);
    return removed;
  },

  clearVideoCache(): number {
    const buckets = readJson<Record<string, CachedVideoBucket>>(KEYS.VIDEO_CACHE, {});
    const count = Object.values(buckets).reduce((acc, b) => acc + b.videos.length, 0);
    localStorage.removeItem(KEYS.VIDEO_CACHE);
    return count;
  },

  getCacheStats(): { itemCount: number; approxBytes: number } {
    const raw = localStorage.getItem(KEYS.VIDEO_CACHE) || '';
    const buckets = readJson<Record<string, CachedVideoBucket>>(KEYS.VIDEO_CACHE, {});
    const itemCount = Object.values(buckets).reduce((acc, b) => acc + b.videos.length, 0);
    return { itemCount, approxBytes: raw.length * 2 };
  },

  // --- Watch History ---
  recordWatchProgress(entry: Omit<WatchHistoryEntry, 'watchedAt'>): void {
    if (!entry.videoId) return;
    const list = readJson<WatchHistoryEntry[]>(KEYS.WATCH_HISTORY, []).filter((w) => w.videoId !== entry.videoId);
    list.unshift({
      ...entry,
      completionPercentage: Math.max(0, Math.min(100, entry.completionPercentage)),
      watchDurationSeconds: Math.max(0, entry.watchDurationSeconds),
      watchedAt: Date.now()
    });
    writeJson(KEYS.WATCH_HISTORY, list.slice(0, 100));
  },

  getRecentWatchHistory(limit = 30): WatchHistoryEntry[] {
    return readJson<WatchHistoryEntry[]>(KEYS.WATCH_HISTORY, []).slice(0, limit);
  },

  // --- Interactions ---
  recordInteraction(videoId: string, interactionType: InteractionType, channel = '', category = ''): void {
    if (!videoId) return;
    const list = readJson<InteractionEntry[]>(KEYS.INTERACTIONS, []).filter(
      (i) => !(i.videoId === videoId && i.interactionType === interactionType)
    );
    list.unshift({ videoId, interactionType, channel, category, createdAt: Date.now() });
    writeJson(KEYS.INTERACTIONS, list.slice(0, 250));
  },

  removeInteraction(videoId: string, interactionType: InteractionType): void {
    const list = readJson<InteractionEntry[]>(KEYS.INTERACTIONS, []).filter(
      (i) => !(i.videoId === videoId && i.interactionType === interactionType)
    );
    writeJson(KEYS.INTERACTIONS, list);
  },

  hasInteraction(videoId: string, interactionType: InteractionType): boolean {
    return readJson<InteractionEntry[]>(KEYS.INTERACTIONS, []).some(
      (i) => i.videoId === videoId && i.interactionType === interactionType
    );
  },

  getRecentInteractions(limit = 200): InteractionEntry[] {
    return readJson<InteractionEntry[]>(KEYS.INTERACTIONS, []).slice(0, limit);
  },

  // --- Search History ---
  recordSearchQuery(query: string): void {
    const trimmed = query.trim();
    if (!trimmed) return;
    const list = readJson<string[]>(KEYS.SEARCH_HISTORY, []).filter((q) => q !== trimmed);
    list.unshift(trimmed);
    writeJson(KEYS.SEARCH_HISTORY, list.slice(0, 30));
  },

  getRecentSearchQueries(limit = 15): string[] {
    return readJson<string[]>(KEYS.SEARCH_HISTORY, []).slice(0, limit);
  },

  // --- Saved Downloads Metadata ---
  recordDownload(rec: DownloadRecord): void {
    const list = readJson<DownloadRecord[]>(KEYS.DOWNLOADS, []).filter((d) => d.id !== rec.id);
    list.unshift(rec);
    writeJson(KEYS.DOWNLOADS, list.slice(0, 100));
  },

  getDownloads(): DownloadRecord[] {
    return readJson<DownloadRecord[]>(KEYS.DOWNLOADS, []);
  },

  removeDownloadRecord(id: string): void {
    const list = readJson<DownloadRecord[]>(KEYS.DOWNLOADS, []).filter((d) => d.id !== id);
    writeJson(KEYS.DOWNLOADS, list);
  }
};
