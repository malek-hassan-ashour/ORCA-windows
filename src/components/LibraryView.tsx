import React, { useEffect, useState } from 'react';
import { ChevronRight, Download, History, Info, LogIn, LogOut, Settings, User } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { yt2009Auth } from '../services/backends';
import { orcaDb } from '../storage/orcaDb';
import type { Account, ChannelSummary, VideoInfo } from '../types/orca';
import { OrcaImage } from './OrcaMedia';

export function LibraryView({
  account,
  onOpenLogin,
  onLogout,
  onOpenVideo,
  onOpenDownloads,
  onOpenSettings,
  onOpenAbout
}: {
  account: Account | null;
  onOpenLogin: () => void;
  onLogout: () => void;
  onOpenVideo: (video: VideoInfo) => void;
  onOpenDownloads: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}) {
  const { t, formatTimeAgo } = useI18n();
  const [authChannel, setAuthChannel] = useState<ChannelSummary | null>(null);
  const history = orcaDb.getRecentWatchHistory(20);
  const downloadsCount = orcaDb.getDownloads().length;

  useEffect(() => {
    if (!account || account.type !== 'yt2009') {
      setAuthChannel(null);
      return;
    }
    yt2009Auth
      .getAuthChannel(account)
      .then((ch) => setAuthChannel(ch))
      .catch(() => setAuthChannel(null));
  }, [account?.token, account?.instanceUrl]);

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      <h1 className="text-xl font-bold text-white">{t('tab_library')}</h1>

      {/* Account Card */}
      <section className="p-5 rounded-2xl bg-[#151515] border border-[#202020] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full overflow-hidden bg-[#202020] border border-[#2D2D2D] flex items-center justify-center shrink-0">
            {authChannel?.thumbnail ? (
              <OrcaImage src={authChannel.thumbnail} alt={authChannel.title} fallbackType="avatar" className="w-full h-full object-cover" />
            ) : (
              <User className="w-5 h-5 text-[#A5A5A5]" />
            )}
          </div>
          <div>
            <div className="text-sm font-bold text-white">
              {account ? authChannel?.title || t('logged_in') : t('not_logged_in')}
            </div>
            <div className="text-xs text-[#777777] font-mono-tabular mt-0.5">
              {account ? `${account.type} · ${account.instanceUrl}` : t('settings_privacy_account_guest')}
            </div>
          </div>
        </div>

        {account ? (
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#2D2D2D]"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t('logout')}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0A0A0A] text-xs font-bold hover:bg-[#E5E5E5]"
          >
            <LogIn className="w-3.5 h-3.5" />
            {t('login')}
          </button>
        )}
      </section>

      {/* Watch History Strip */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <History className="w-4 h-4 text-[#A5A5A5]" />
          <h2>{t('history')}</h2>
        </div>

        {history.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#151515] border border-[#202020] text-center text-xs text-[#777777]">
            {t('no_videos')}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {history.map((h) => (
              <button
                key={h.videoId}
                type="button"
                onClick={() =>
                  onOpenVideo({
                    id: h.videoId,
                    title: h.title,
                    thumbnail: h.thumbnail,
                    channel: h.channel,
                    channelIcon: '',
                    channelId: '',
                    duration: h.duration,
                    views: -1,
                    publishedAt: h.watchedAt
                  })
                }
                className="w-52 shrink-0 text-start rounded-xl overflow-hidden bg-[#151515] border border-[#202020] hover:border-[#2D2D2D] transition-colors"
              >
                <div className="relative aspect-video bg-[#0A0A0A]">
                  <OrcaImage src={h.thumbnail} alt={h.title} className="w-full h-full object-cover" />
                  <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                    <div className="h-full bg-white" style={{ width: `${h.completionPercentage}%` }} />
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-xs font-semibold text-white line-clamp-2">{h.title}</div>
                  <div className="text-[11px] text-[#777777] mt-1 truncate">
                    {h.channel || formatTimeAgo(h.watchedAt)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* My Collections */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-white">{t('my_collections')}</h2>
        <div className="rounded-2xl overflow-hidden bg-[#151515] border border-[#202020] divide-y divide-[#202020]">
          <button
            type="button"
            onClick={onOpenDownloads}
            className="w-full px-5 py-4 flex items-center justify-between text-start hover:bg-[#202020] transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <Download className="w-5 h-5 text-white" />
              <div>
                <div className="text-sm font-semibold text-white">
                  {t('downloads_title')} ({downloadsCount})
                </div>
                <div className="text-xs text-[#777777]">{t('downloads_subtitle')}</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#777777] rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full px-5 py-4 flex items-center justify-between text-start hover:bg-[#202020] transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <Settings className="w-5 h-5 text-white" />
              <div>
                <div className="text-sm font-semibold text-white">{t('settings')}</div>
                <div className="text-xs text-[#777777]">{t('settings_subtitle')}</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#777777] rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            className="w-full px-5 py-4 flex items-center justify-between text-start hover:bg-[#202020] transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <Info className="w-5 h-5 text-white" />
              <div>
                <div className="text-sm font-semibold text-white">{t('about_orca')}</div>
                <div className="text-xs text-[#777777]">{t('about_subtitle')}</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#777777] rtl:rotate-180" />
          </button>
        </div>
      </section>
    </div>
  );
}
