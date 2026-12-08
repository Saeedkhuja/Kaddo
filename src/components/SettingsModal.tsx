import { useEffect, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  LogOut,
  RefreshCw,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { copyToClipboard } from '../lib/clipboard';
import { getSupabaseConfig, saveSupabaseOverride } from '../lib/supabase';
import { getJapaneseDeviceVoices } from '../lib/tts';
import { Card, SyncState, TestDirection, UserSettings } from '../types';

interface SettingsModalProps {
  settings: UserSettings;
  cards: Card[];
  user: User | null;
  syncState: SyncState;
  syncError: string | null;
  onRetrySync: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onTestVoice: () => void;
  onImportCards: (cards: Card[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  cards,
  user,
  syncState,
  syncError,
  onRetrySync,
  onUpdateSettings,
  onSignInGoogle,
  onSignOutGoogle,
  onTestVoice,
  onImportCards,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showBackup, setShowBackup] = useState(false);

  const existingCfg = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(existingCfg?.url || '');
  const [sbKey, setSbKey] = useState(existingCfg?.anonKey || '');
  const [importText, setImportText] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

  useEffect(() => {
    const loadVoices = () => setDeviceVoices(getJapaneseDeviceVoices());
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSaveSupabase = () => {
    saveSupabaseOverride(sbUrl, sbKey);
    onNotify('success', 'Supabase sozlamalari saqlandi.');
  };

  const handleCopyBackup = async () => {
    const ok = await copyToClipboard(JSON.stringify({ cards, settings }, null, 2));
    if (ok) {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
      onNotify('success', 'JSON nusxalandi');
    } else {
      onNotify('error', 'Nusxalab bo‘lmadi');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify({ cards, settings }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kanji-kartalar-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreText = () => {
    try {
      const parsed = JSON.parse(importText);
      const importedCards = Array.isArray(parsed) ? parsed : parsed.cards;
      if (!Array.isArray(importedCards)) throw new Error();
      onImportCards(importedCards);
      setImportText('');
      onNotify('success', `${importedCards.length} ta karta tiklandi.`);
    } catch {
      onNotify('error', 'JSON formati noto‘g‘ri.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 app-glass sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#F5F6F7] dark:bg-[#141617] border border-black/10 dark:border-white/10 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#F5F6F7]/95 dark:bg-[#141617]/95 app-glass border-b border-black/[0.06] dark:border-white/[0.08]">
          <h2 className="font-bold text-base">Sozlamalar</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Cloud Sync */}
          <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                <h3 className="font-semibold text-sm">Bulutli sinxronizatsiya</h3>
              </div>
              {user && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Ulangan
                </span>
              )}
            </div>

            {user ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#141617]">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {user.user_metadata?.full_name || user.email}
                    </div>
                    <div className="text-[11px] text-[#5F676B] dark:text-[#8B9498] truncate">
                      {user.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onRetrySync}
                      className="px-2.5 py-1.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] text-xs font-medium flex items-center gap-1"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`}
                      />
                      Sinxron
                    </button>
                    <button
                      type="button"
                      onClick={onSignOutGoogle}
                      className="px-2.5 py-1.5 rounded-lg bg-[#c93b32]/12 text-[#c93b32] text-xs font-medium flex items-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Chiqish
                    </button>
                  </div>
                </div>

                {syncError && (
                  <div className="p-2.5 rounded-xl bg-[#c93b32]/10 border border-[#c93b32]/25 text-xs text-[#c93b32] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="break-words">{syncError}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-[#5F676B] dark:text-[#8B9498]">
                  Google orqali kirsangiz, kartalaringiz avtomatik bulutda saqlanadi.
                </p>
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="w-full py-2.5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Cloud className="w-4 h-4" />
                  Google bilan kirish
                </button>
              </div>
            )}
          </section>

          {/* Test Settings */}
          <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
              <h3 className="font-semibold text-sm">Test sozlamalari</h3>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'kanji_to_meaning', label: 'Kanji → Uzb' },
                  { id: 'meaning_to_kanji', label: 'Uzb → Kanji' },
                  { id: 'both', label: 'Aralash' },
                ] as { id: TestDirection; label: string }[]
              ).map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => onUpdateSettings({ testDirection: dir.id })}
                  className={`py-2 px-2 rounded-xl text-xs font-medium border transition-all ${
                    settings.testDirection === dir.id
                      ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] border-transparent'
                      : 'bg-black/[0.03] dark:bg-[#141617] border-black/[0.06] dark:border-white/[0.08] text-[#5F676B] dark:text-[#8B9498]'
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium">Karta oldida kana ko‘rsatish</span>
              <input
                type="checkbox"
                checked={settings.showReading}
                onChange={(e) => onUpdateSettings({ showReading: e.target.checked })}
                className="w-4 h-4 accent-[#2F6F4E] dark:accent-[#52B788]"
              />
            </div>
          </section>

          {/* Voice / Audio */}
          <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                <h3 className="font-semibold text-sm">Yaponcha talaffuz</h3>
              </div>
              <button
                type="button"
                onClick={onTestVoice}
                className="text-xs font-medium text-[#2F6F4E] dark:text-[#52B788] hover:underline"
              >
                Sinash
              </button>
            </div>

            {deviceVoices.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mb-1">
                  Qurilma ovozi
                </label>
                <select
                  value={settings.ttsDeviceVoice}
                  onChange={(e) => onUpdateSettings({ ttsDeviceVoice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#141617] border border-black/[0.08] dark:border-white/10 text-xs"
                >
                  <option value="">Avtomatik</option>
                  {deviceVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Tezlik</span>
              <div className="flex gap-1.5">
                {([1, 0.85] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onUpdateSettings({ ttsSpeed: spd })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      settings.ttsSpeed === spd
                        ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617]'
                        : 'bg-black/[0.05] dark:bg-[#141617]'
                    }`}
                  >
                    {spd === 1 ? 'Oddiy (1x)' : 'Sekin (0.85x)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Karta ochilganda avtomatik o‘qish</span>
              <input
                type="checkbox"
                checked={settings.autoPlay}
                onChange={(e) => onUpdateSettings({ autoPlay: e.target.checked })}
                className="w-4 h-4 accent-[#2F6F4E] dark:accent-[#52B788]"
              />
            </div>
          </section>

          {/* Collapsible Backup / JSON */}
          <section className="rounded-2xl bg-white dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowBackup((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]"
            >
              <span>Zaxira nusxa (JSON)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showBackup ? 'rotate-180' : ''}`}
              />
            </button>

            {showBackup && (
              <div className="px-4 pb-4 space-y-3 border-t border-black/[0.06] dark:border-white/[0.08] pt-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyBackup()}
                    className="flex-1 py-2 rounded-xl bg-black/[0.05] dark:bg-[#141617] text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    JSON nusxalash
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="flex-1 py-2 rounded-xl bg-black/[0.05] dark:bg-[#141617] text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Yuklab olish
                  </button>
                </div>

                <div className="space-y-1.5">
                  <textarea
                    rows={2}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder="JSON nusxani shu yerga qo‘ying..."
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#141617] border border-black/[0.08] dark:border-white/10 font-mono text-[11px]"
                  />
                  {importText.trim() && (
                    <button
                      type="button"
                      onClick={handleRestoreText}
                      className="w-full py-2 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Kartalarni tiklash
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] block">
                    Supabase (ixtiyoriy)
                  </span>
                  <input
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                    placeholder="Supabase URL"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F6F7] dark:bg-[#141617] border border-black/[0.08] dark:border-white/10 text-[11px] font-mono"
                  />
                  <input
                    value={sbKey}
                    onChange={(e) => setSbKey(e.target.value)}
                    placeholder="Supabase Anon Key"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F6F7] dark:bg-[#141617] border border-black/[0.08] dark:border-white/10 text-[11px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSaveSupabase}
                    className="px-3 py-1.5 rounded-lg bg-black/[0.06] dark:bg-white/[0.08] text-[11px] font-semibold"
                  >
                    Saqlash
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
