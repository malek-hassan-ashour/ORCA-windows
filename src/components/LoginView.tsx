import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { yt2009Auth } from '../services/backends';
import { orcaDb } from '../storage/orcaDb';
import type { Account, AuthPrompt, OrcaConfig } from '../types/orca';
import { isValidHttpUrl, normalizeUrl } from '../utils/orcaUtils';

export function LoginView({
  config,
  onBack,
  onLoggedIn,
  onToast
}: {
  config: OrcaConfig;
  onBack: () => void;
  onLoggedIn: (account: Account) => void;
  onToast: (msg: string) => void;
}) {
  const { t } = useI18n();
  const [method, setMethod] = useState<'yt2009' | 'ytfixer'>('yt2009');
  const [instanceUrl, setInstanceUrl] = useState(config.yt2009Instances[0] || '');
  const [httpWarningOpen, setHttpWarningOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [prompt, setPrompt] = useState<AuthPrompt | null>(null);

  const beginAuthFlow = async (cleanUrl: string) => {
    setStarting(true);
    try {
      const p = await yt2009Auth.startAuth(cleanUrl);
      setPrompt(p);
      onToast(t('auth_status_inited'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('auth_failed', 'error'));
    } finally {
      setStarting(false);
    }
  };

  const handleStart = () => {
    if (method === 'ytfixer') {
      onToast(t('ytfixer_not_implemented'));
      return;
    }
    const clean = normalizeUrl(instanceUrl);
    if (!isValidHttpUrl(clean)) {
      onToast(t('incorrect_url'));
      return;
    }
    if (clean.toLowerCase().startsWith('http://')) {
      setHttpWarningOpen(true);
      return;
    }
    beginAuthFlow(clean);
  };

  const handleCheckStatus = async () => {
    if (!prompt) return;
    setChecking(true);
    try {
      const done = await yt2009Auth.checkAuthStatus(prompt);
      if (!done) {
        onToast(t('auth_status_waiting'));
        return;
      }
      const account: Account = {
        type: 'yt2009',
        instanceUrl: prompt.instanceUrl,
        token: prompt.rawPayload
      };
      orcaDb.saveAccount(account);
      onToast(t('auth_success'));
      onLoggedIn(account);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('auth_check_failed', 'error'));
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto pb-24 md:pb-10 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        {t('back')}
      </button>

      <div className="bg-[#151515] border border-[#202020] rounded-2xl p-6 space-y-5">
        <h1 className="text-lg font-bold text-white">{t('auth_choose')}</h1>

        {/* Method Selection */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setMethod('yt2009');
              setPrompt(null);
            }}
            className={`p-3.5 rounded-xl border text-start transition-colors ${
              method === 'yt2009' ? 'bg-[#202020] border-white text-white' : 'bg-[#0A0A0A] border-[#202020] text-[#A5A5A5]'
            }`}
          >
            <div className="text-sm font-bold">{t('yt2009')}</div>
            <div className="text-[11px] text-[#777777] mt-1 leading-snug">{t('yt2009_desc')}</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMethod('ytfixer');
              setPrompt(null);
            }}
            className={`p-3.5 rounded-xl border text-start transition-colors ${
              method === 'ytfixer' ? 'bg-[#202020] border-white text-white' : 'bg-[#0A0A0A] border-[#202020] text-[#A5A5A5]'
            }`}
          >
            <div className="text-sm font-bold">{t('ytfixer')}</div>
            <div className="text-[11px] text-[#777777] mt-1 leading-snug">{t('ytfixer_desc')}</div>
          </button>
        </div>

        {/* Instance Warning */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-xs text-[#A5A5A5]">
          <AlertTriangle className="w-4 h-4 text-white shrink-0 mt-0.5" />
          <span>{t('instance_warn')}</span>
        </div>

        {!prompt ? (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-[#A5A5A5]">{t('instance')}</label>
            <input
              type="url"
              value={instanceUrl}
              onChange={(e) => setInstanceUrl(e.target.value)}
              placeholder="https://yt2009.example.org"
              className="w-full px-4 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] text-sm text-white placeholder-[#555555] focus:outline-none focus:border-white/50 font-mono-tabular"
            />
            {config.yt2009Instances.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {config.yt2009Instances.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setInstanceUrl(url)}
                    className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-[#2D2D2D] text-[11px] text-[#A5A5A5] hover:text-white font-mono-tabular"
                  >
                    {url}
                  </button>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              disabled={starting}
              onClick={handleStart}
              className="w-full py-2.5 px-4 rounded-full bg-white text-[#0A0A0A] text-sm font-bold hover:bg-[#E5E5E5] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {starting ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
              {t('auth_start')}
            </button>
          </div>
        ) : (
          <div className="space-y-4 pt-2 border-t border-[#202020]">
            <p className="text-xs text-[#A5A5A5] leading-relaxed">{t(prompt.descriptionKey)}</p>

            <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#2D2D2D] space-y-2">
              <div className="text-xs text-[#777777]">{t('auth_code_label')}</div>
              <div className="text-xl font-bold text-white font-mono-tabular tracking-wider select-all">
                {prompt.code}
              </div>
              <a
                href={prompt.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-white underline pt-1 font-mono-tabular"
              >
                <span>{prompt.url}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <button
              type="button"
              disabled={checking}
              onClick={handleCheckStatus}
              className="w-full py-2.5 px-4 rounded-full bg-white text-[#0A0A0A] text-sm font-bold hover:bg-[#E5E5E5] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {checking ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {t('auth_check_status')}
            </button>
          </div>
        )}
      </div>

      {/* Explicit Unencrypted http:// Warning Dialog */}
      {httpWarningOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm bg-[#151515] border border-[#2D2D2D] rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-white font-bold text-sm">
              <ShieldAlert className="w-5 h-5" />
              <span>{t('login_http_warning_title')}</span>
            </div>
            <p className="text-xs text-[#A5A5A5] leading-relaxed">{t('login_http_warning_message')}</p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setHttpWarningOpen(false)}
                className="px-4 py-2 rounded-full bg-[#202020] text-xs font-semibold text-white"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHttpWarningOpen(false);
                  beginAuthFlow(normalizeUrl(instanceUrl));
                }}
                className="px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
              >
                {t('login_http_continue')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
