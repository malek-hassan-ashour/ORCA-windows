import React from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import type { DownloadRecord } from '../types/orca';

export function DownloadsModal({
  open,
  downloads,
  onRemove,
  onOpenVideo,
  onClose
}: {
  open: boolean;
  downloads: DownloadRecord[];
  onRemove: (id: string) => void;
  onOpenVideo: (videoId: string) => void;
  onClose: () => void;
}) {
  const { t, formatTimeAgo } = useI18n();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-[#202020] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">{t('downloads_title')}</h2>
            <p className="text-xs text-[#777777]">{t('downloads_subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A5A5A5] hover:text-white hover:bg-[#202020]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {downloads.length === 0 ? (
            <div className="py-12 text-center">
              <Download className="w-8 h-8 text-[#555555] mx-auto mb-3" />
              <p className="text-sm text-[#A5A5A5]">{t('no_downloads')}</p>
            </div>
          ) : (
            downloads.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0A0A0A] border border-[#202020] hover:border-[#2D2D2D]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenVideo(d.videoId);
                    onClose();
                  }}
                  className="flex-1 min-w-0 text-start"
                >
                  <div className="text-sm font-semibold text-white truncate">{d.title}</div>
                  <div className="text-xs text-[#A5A5A5] mt-1 tabular-nums">
                    {d.channel} · {d.quality}p · {d.backendHost} · {formatTimeAgo(d.savedAt)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(d.id)}
                  className="p-2 rounded-lg text-[#777777] hover:text-white hover:bg-[#202020]"
                  title={t('remove')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
