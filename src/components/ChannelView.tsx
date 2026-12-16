import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { backendManager } from '../services/backendManager';
import { yt2009Auth } from '../services/backends';
import { orcaDb } from '../storage/orcaDb';
import type { ChannelDetails, VideoInfo } from '../types/orca';
import { OrcaImage } from './OrcaMedia';
import { VideoCard } from './VideoCard';

export function ChannelView({
  channelId,
  initialTitle,
  onBack,
  onOpenVideo,
  onToast
}: {
  channelId: string;
  initialTitle?: string;
  onBack: () => void;
  onOpenVideo: (video: VideoInfo) => void;
  onToast: (msg: string) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [channel, setChannel] = useState<ChannelDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'for_you' | 'videos'>('videos');
  const [sort, setSort] = useState<0 | 1>(0); // 0 = Latest, 1 = Popular
  const [tabVideos, setTabVideos] = useState<VideoInfo[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const account = orcaDb.getAccount();
  const hasChannelApi = backendManager.hasChannelApiInstances();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const details = await backendManager.getChannel(channelId);
        if (cancelled) return;
        setChannel(details);
        setTab(details.videos.length > 0 ? 'for_you' : 'videos');
        if (account?.type === 'yt2009') {
          yt2009Auth
            .getSubscribedChannels(account)
            .then((list) => {
              if (!cancelled) setSubscribed(list.some((c) => c.id === details.id));
            })
            .catch(() => {});
        }
      } catch (err) {
        if (!cancelled) onToast(err instanceof Error ? err.message : t('content_unavailable'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [channelId]);

  useEffect(() => {
    if (tab !== 'videos' || !channel) return;
    let cancelled = false;
    setLoadingVideos(true);
    backendManager
      .getChannelVideos(channel.id, sort)
      .then((list) => {
        if (!cancelled) setTabVideos(list);
      })
      .catch(() => {
        if (!cancelled) setTabVideos(channel.videos);
      })
      .finally(() => {
        if (!cancelled) setLoadingVideos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, sort, channel?.id]);

  const toggleSub = async () => {
    if (!channel || account?.type !== 'yt2009') return;
    const next = !subscribed;
    setSubscribed(next);
    try {
      await yt2009Auth.manageSubscription(account, channel.id, next);
      orcaDb.updateSubscriptionCache(channel.id, next, {
        id: channel.id,
        title: channel.title,
        thumbnail: channel.thumbnail
      });
    } catch {
      setSubscribed(!next);
      onToast(t('subscription_failed'));
    }
  };

  const displayedVideos = tab === 'for_you' ? channel?.videos ?? [] : tabVideos;

  return (
    <div className="pb-24 md:pb-10 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        {t('back')}
      </button>

      {loading ? (
        <div className="py-20 flex flex-col items-center gap-3">
          <RefreshCw className="w-6 h-6 text-white animate-spin" />
          <p className="text-xs text-[#A5A5A5]">{t('loading')}</p>
        </div>
      ) : !channel ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl">
          <p className="text-sm text-[#A5A5A5]">{t('content_unavailable')}</p>
        </div>
      ) : (
        <>
          {/* Channel Header */}
          <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020]">
            {channel.banner ? (
              <div className="h-32 sm:h-48 w-full bg-[#0A0A0A] overflow-hidden">
                <OrcaImage src={channel.banner} alt={channel.title} className="w-full h-full object-cover" />
              </div>
            ) : null}

            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#2D2D2D] bg-[#202020] shrink-0">
                  <OrcaImage src={channel.thumbnail} alt={channel.title} fallbackType="avatar" className="w-full h-full object-cover" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-white">{channel.title || initialTitle}</h1>
                  {channel.subscribers >= 0 ? (
                    <p className="text-xs text-[#A5A5A5] mt-1 tabular-nums">
                      {t('subscribers', formatNumber(channel.subscribers))}
                    </p>
                  ) : null}
                </div>
              </div>

              {account ? (
                <button
                  type="button"
                  onClick={toggleSub}
                  className={`px-5 py-2.5 rounded-full text-xs font-bold transition-colors ${
                    subscribed
                      ? 'bg-[#202020] text-[#A5A5A5] border border-[#2D2D2D]'
                      : 'bg-white text-[#0A0A0A] hover:bg-[#E5E5E5]'
                  }`}
                >
                  {subscribed ? t('subscribed') : t('subscribe')}
                </button>
              ) : null}
            </div>

            {channel.description ? (
              <div className="px-5 pb-4 border-t border-[#202020] pt-3">
                <button
                  type="button"
                  onClick={() => setDescOpen((d) => !d)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#A5A5A5] hover:text-white"
                >
                  <span>{t('desc')}</span>
                  {descOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {descOpen ? (
                  <p className="mt-2 text-xs text-[#D0D0D0] whitespace-pre-wrap leading-relaxed">{channel.description}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Channel Tabs & Sort */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#202020] pb-2">
            <div className="flex items-center gap-2">
              {channel.videos.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab('for_you')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold ${
                    tab === 'for_you' ? 'bg-white text-[#0A0A0A]' : 'bg-[#151515] text-[#A5A5A5] border border-[#2D2D2D]'
                  }`}
                >
                  {t('for_you')}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setTab('videos')}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold ${
                  tab === 'videos' ? 'bg-white text-[#0A0A0A]' : 'bg-[#151515] text-[#A5A5A5] border border-[#2D2D2D]'
                }`}
              >
                {t('videos')}
              </button>
            </div>

            {tab === 'videos' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSort(0)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium ${
                    sort === 0 ? 'bg-[#202020] text-white border border-white/40' : 'text-[#777777] hover:text-white'
                  }`}
                >
                  {t('latest')}
                </button>
                {(hasChannelApi || channel.id.startsWith('UC')) ? (
                  <button
                    type="button"
                    onClick={() => setSort(1)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      sort === 1 ? 'bg-[#202020] text-white border border-white/40' : 'text-[#777777] hover:text-white'
                    }`}
                  >
                    {t('popular')}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {loadingVideos ? (
            <div className="py-12 flex justify-center">
              <RefreshCw className="w-5 h-5 text-white animate-spin" />
            </div>
          ) : displayedVideos.length === 0 ? (
            <div className="py-12 text-center bg-[#151515] border border-[#202020] rounded-2xl">
              <p className="text-sm text-[#A5A5A5]">{t('no_videos')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedVideos.map((v) => (
                <VideoCard key={v.id} video={v} variant="noicon" onOpenVideo={onOpenVideo} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
