import React, { useState } from 'react';
import { FileText, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

export function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [showNotices, setShowNotices] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#202020] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="./assets/aistudio/ic_launcher_round_c1bef4d7.png"
              alt="ORCA"
              className="w-8 h-8 rounded-full border border-[#2D2D2D]"
            />
            <h2 className="text-base font-bold text-white">{t('about_orca')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A5A5A5] hover:text-white hover:bg-[#202020]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-3 text-sm bg-[#0A0A0A] border border-[#202020] rounded-xl p-4">
            <div>
              <div className="text-xs text-[#777777]">{t('about_label_app')}</div>
              <div className="font-semibold text-white mt-0.5">{t('about_value_app')}</div>
            </div>
            <div>
              <div className="text-xs text-[#777777]">{t('about_label_version')}</div>
              <div className="font-semibold text-white font-mono-tabular mt-0.5">{t('about_value_version')}</div>
            </div>
            <div>
              <div className="text-xs text-[#777777]">{t('about_label_developer')}</div>
              <div className="font-semibold text-white mt-0.5">{t('about_value_developer')}</div>
            </div>
            <div>
              <div className="text-xs text-[#777777]">{t('about_label_license')}</div>
              <div className="font-semibold text-white mt-0.5">{t('about_value_license')}</div>
            </div>
            <div className="col-span-2">
              <div className="text-xs text-[#777777]">{t('about_label_runtime')}</div>
              <div className="font-semibold text-white mt-0.5">{t('about_value_runtime')}</div>
            </div>
          </div>

          <div className="text-xs text-[#A5A5A5] leading-relaxed whitespace-pre-line bg-[#0A0A0A] border border-[#202020] rounded-xl p-4">
            <div className="font-semibold text-white mb-2">{t('about_notices_title')}</div>
            {t('about_notices_body')}
          </div>

          {showNotices ? (
            <div className="text-xs text-[#A5A5A5] leading-relaxed bg-[#0A0A0A] border border-[#2D2D2D] rounded-xl p-4 space-y-2 font-mono-tabular">
              <p className="text-white font-semibold">GNU General Public License v3.0 (GPL-3.0-only)</p>
              <p>{t('about_copyright_notice')}</p>
              <p className="pt-2 border-t border-[#202020]">
                notPipe (Upstream Base) — WTFPL v2: Do What The Fuck You Want To Public License, Version 2 (Copyright © 2004 Sam Hocevar).
              </p>
              <p className="pt-2 border-t border-[#202020]">
                NNJSON — MIT License (Copyright © 2022 Arman Jussupgaliyev). Permission is hereby granted, free of charge, to deal in the Software without restriction.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowNotices(true)}
              className="w-full py-2.5 px-4 rounded-xl border border-[#2D2D2D] text-sm font-medium text-white hover:bg-[#202020] flex items-center justify-center gap-2 transition-colors"
            >
              <FileText className="w-4 h-4" />
              {t('about_view_full_notices')}
            </button>
          )}

          <p className="text-[11px] text-[#777777] text-center">{t('about_copyright_notice')}</p>
        </div>
      </div>
    </div>
  );
}
