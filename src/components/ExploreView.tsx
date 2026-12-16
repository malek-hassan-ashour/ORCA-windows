import React, { useEffect, useState } from 'react';
import { Globe, MapPin, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { loadExploreFeed } from '../services/discovery';
import type { ExploreCategory, ExploreSort, RegionalPreferences, VideoInfo } from '../types/orca';
import { getLocalizedCountryName } from '../utils/countryUtils';
import { VideoCard } from './VideoCard';

const EXPLORE_CATS: Array<{ id: ExploreCategory; labelKey: 'cat_trending_local' | 'cat_trending_global' | 'cat_music' | 'cat_gaming' | 'cat_movies' | 'cat_tech' }> = [
  { id: 'local', labelKey: 'cat_trending_local' },
  { id: 'global', labelKey: 'cat_trending_global' },
  { id: 'music', labelKey: 'cat_music' },
  { id: 'gaming', labelKey: 'cat_gaming' },
  { id: 'movies', labelKey: 'cat_movies' },
  { id: 'tech', labelKey: 'cat_tech' }
];

const SORT_OPTIONS: Array<{ id: ExploreSort; labelKey: 'sort_trending' | 'sort_newest' | 'sort_most_viewed' }> = [
  { id: 'trending', labelKey: 'sort_trending' },
  { id: 'newest', labelKey: 'sort_newest' },
  { id: 'most_viewed', labelKey: 'sort_most_viewed' }
];

export function ExploreView({
  regionalPrefs,
  onOpenCountryPicker,
  onOpenVideo,
  onOpenChannel
}: {
  regionalPrefs: RegionalPreferences;
  onOpenCountryPicker: () => void;
  onOpenVideo: (video: VideoInfo) => void;
  onOpenChannel: (channelId: string, channelName: string) => void;
}) {
  const { lang, t } = useI18n();
  const [category, setCategory] = useState<ExploreCategory>('local');
  const [sortBy, setSortBy] = useState<ExploreSort>('trending');
  const [videos, setVideos] = useState<VideoInfo[]>([]);
  const [usedRegional, setUsedRegional] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const fetchFeed = async (force = false) => {
    setLoading(true);
    setHasError(false);
    try {
      const res = await loadExploreFeed(category, sortBy, force);
      setVideos(res.videos);
      setUsedRegional(res.usedRegionalSource);
    } catch {
      setHasError(true);
      setVideos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeed(false);
  }, [category, sortBy, regionalPrefs.userCountry, regionalPrefs.regionalEnabled]);

  const countryName = getLocalizedCountryName(regionalPrefs.userCountry, lang);

  return (
    <div className="space-y-5 pb-24 md:pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">{t('explore_title')}</h1>
          <p className="text-xs text-[#777777] mt-0.5 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" />
            <span>{usedRegional ? t('explore_source_regional') : t('explore_source_global_fallback')}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenCountryPicker}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] hover:border-white/50 text-xs font-semibold text-white"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {countryName} ({regionalPrefs.userCountry})
            </span>
          </button>
          <button
            type="button"
            onClick={() => fetchFeed(true)}
            className="p-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-[#A5A5A5] hover:text-white"
            title={t('explore_refresh')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Category Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {EXPLORE_CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              category === c.id
                ? 'bg-white text-[#0A0A0A]'
                : 'bg-[#151515] text-[#A5A5A5] border border-[#2D2D2D] hover:text-white'
            }`}
          >
            {t(c.labelKey)}
          </button>
        ))}
      </div>

      {/* Sort Chips */}
      <div className="flex items-center gap-2">
        {SORT_OPTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSortBy(s.id)}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              sortBy === s.id
                ? 'bg-[#202020] text-white border border-white/40'
                : 'text-[#777777] hover:text-white border border-transparent'
            }`}
          >
            {t(s.labelKey)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-[#151515] border border-[#202020] overflow-hidden animate-pulse">
              <div className="aspect-video bg-[#202020]" />
              <div className="p-3.5 space-y-2">
                <div className="h-4 bg-[#202020] rounded w-3/4" />
                <div className="h-3 bg-[#202020] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : hasError ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl px-6">
          <p className="text-sm text-[#A5A5A5] mb-4">{t('explore_error')}</p>
          <button
            type="button"
            onClick={() => fetchFeed(true)}
            className="px-5 py-2 rounded-full bg-white text-[#0A0A0A] text-sm font-semibold hover:bg-[#E5E5E5]"
          >
            {t('explore_retry')}
          </button>
        </div>
      ) : videos.length === 0 ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl px-6">
          <p className="text-sm text-[#A5A5A5]">{t('explore_empty')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.map((v) => (
            <VideoCard key={v.id} video={v} onOpenVideo={onOpenVideo} onOpenChannel={onOpenChannel} />
          ))}
        </div>
      )}
    </div>
  );
}
