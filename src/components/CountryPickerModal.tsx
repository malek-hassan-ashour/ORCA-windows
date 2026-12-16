import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { getAllCountriesSorted } from '../utils/countryUtils';

export function CountryPickerModal({
  open,
  activeCode,
  onSelect,
  onClose
}: {
  open: boolean;
  activeCode: string;
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState('');

  const countries = useMemo(() => getAllCountriesSorted(lang), [lang]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.localizedName.toLowerCase().includes(q) ||
        c.englishName.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countries, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-[#202020] flex items-center justify-between">
          <h2 className="text-base font-bold text-white">{t('country_picker_title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A5A5A5] hover:text-white hover:bg-[#202020]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-[#202020]">
          <div className="flex items-center gap-2.5 bg-[#0A0A0A] border border-[#2D2D2D] rounded-xl px-3.5 py-2.5">
            <Search className="w-4 h-4 text-[#777777] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('country_search_hint')}
              className="w-full bg-transparent text-sm text-white placeholder-[#777777] focus:outline-none"
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#202020]">
          {filtered.map((c) => {
            const active = c.code === activeCode;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  onSelect(c.code);
                  onClose();
                }}
                className="w-full px-5 py-3 flex items-center justify-between text-start hover:bg-[#202020] transition-colors"
              >
                <div>
                  <div className="text-sm font-medium text-white">{c.localizedName}</div>
                  <div className="text-xs text-[#777777] font-mono-tabular">{c.code}</div>
                </div>
                {active ? <Check className="w-4 h-4 text-white" /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
