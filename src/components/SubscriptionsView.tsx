import React, { useEffect, useMemo, useState } from 'react';
import { LogIn, RefreshCw, Users } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { yt2009Auth } from '../services/backends';
import { orcaDb } from '../storage/orcaDb';
import type { Account, ChannelSummary, OrcaConfig, VideoInfo } from '../types/orca';
import { parseDurationSeconds } from '../utils/orcaUtils';
import { OrcaImage } from './OrcaMedia';
import { VideoCard } from './VideoCard';

export function SubscriptionsView({
  account,
  config,
  onOpenLogin,
  onOpenVideo,
  onOpenChannel,
  onToast
}: {
  account: Account | null;
  config: OrcaConfig;
  onOpenLogin: () => void;
  onOpenVideo: (video: VideoInfo) => void;
  onOpenChannel: (channelId: string, channelName: string) => void;
  onToast: (msg: string) => void;
}) {
  const { t } = useI18n();
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [feed, setFeed] = useState<VideoInfo[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSubscriptions = async () => {
    if (!account || account.type !== 'yt2009') return;
    setLoading(true);
    try {
      const [chs, videos] = await Promise.all([
        yt2009Auth.getSubscribedChannels(account),
        yt2009Auth.getSubscriptionsFeed(account)
      ]);
      setChannels(chs);
      orcaDb.saveSubscribedChannelsCache(chs);
      setFeed(videos);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('subscriptions_empty'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (account) loadSubscriptions();
  }, [account?.token, account?.instanceUrl]);

  const filteredFeed = useMemo(() => {
    let list = feed;
    if (config.hideShortsSubscriptions) {
      list = list.filter((v) => {
        const sec = parseDurationSeconds(v.duration);
        return sec <= 0 || sec >= config.shortLengthSeconds;
      });
    }
    if (selectedChannelId) {
      list = list.filter((v) => v.channelId === selectedChannelId);
    }
    return list;
  }, [feed, selectedChannelId, config.hideShortsSubscriptions, config.shortLengthSeconds]);

  if (!account) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[#151515] border border-[#2D2D2D] rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#202020] border border-[#2D2D2D] flex items-center justify-center mx-auto">
            <Users className="w-5 h-5 text-white" />
          </div>
          <h2 className="text-base font-bold text-white">{t('tab_subscriptions')}</h2>
          <p className="text-sm text-[#A5A5A5]">{t('subscriptions_hint')}</p>
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full bg-white text-[#0A0A0A] text-sm font-bold hover:bg-[#E5E5E5]"
          >
            <LogIn className="w-4 h-4" />
            {t('login')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24 md:pb-10">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-white">{t('tab_subscriptions')}</h1>
        <button
          type="button"
          onClick={loadSubscriptions}
          className="p-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-[#A5A5A5] hover:text-white"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Horizontal Subscribed Channel Strip */}
      {channels.length > 0 ? (
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-2">
          <button
            type="button"
            onClick={() => setSelectedChannelId(null)}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap border ${
              selectedChannelId === null
                ? 'bg-white text-[#0A0A0A] border-white'
                : 'bg-[#151515] text-[#A5A5A5] border-[#2D2D2D]'
            }`}
          >
            {t('all_channels')}
          </button>
          {channels.map((ch) => {
            const active = selectedChannelId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedChannelId(active ? null : ch.id)}
                className={`flex items-center gap-2 pe-3.5 ps-1.5 py-1.5 rounded-full border transition-colors shrink-0 ${
                  active ? 'bg-white text-[#0A0A0A] border-white' : 'bg-[#151515] text-white border-[#2D2D2D]'
                }`}
              >
                <div className="w-7 h-7 rounded-full overflow-hidden bg-[#202020]">
                  <OrcaImage src={ch.thumbnail} alt={ch.title} fallbackType="avatar" className="w-full h-full object-cover" />
                </div>
                <span className="text-xs font-semibold max-w-[120px] truncate">{ch.title}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {loading ? (
        <div className="py-16 flex justify-center">
          <RefreshCw className="w-6 h-6 text-white animate-spin" />
        </div>
      ) : filteredFeed.length === 0 ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl">
          <p className="text-sm text-[#A5A5A5]">{t('subscriptions_empty')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFeed.map((v) => (
            <VideoCard key={v.id} video={v} onOpenVideo={onOpenVideo} onOpenChannel={onOpenChannel} />
          ))}
        </div>
      )}
    </div>
  );
}
