import { useEffect, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  KeyRound,
  LogOut,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { getSupabaseConfig, saveSupabaseOverride } from '../lib/supabase';
import { GEMINI_MALE_VOICES, getJapaneseDeviceVoices } from '../lib/tts';
import { Card, GeminiMaleVoice, GeminiModel, SyncState, TtsMode, UserSettings } from '../types';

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
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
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
  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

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

  const handleSaveApiKey = () => {
    onUpdateSettings({ geminiApiKey: apiKey.trim() });
    onNotify('success', 'Gemini API kaliti saqlandi!');
  };

  const handleCloseModal = () => {
    const trimmed = apiKey.trim();
    if (trimmed !== settings.geminiApiKey) {
      onUpdateSettings({ geminiApiKey: trimmed });
    }
    onClose();
  };

  const handleSaveSupabase = () => {
    saveSupabaseOverride(sbUrl, sbKey);
    onNotify('success', 'Supabase sozlamalari saqlandi! Endi Google bilan kirishingiz mumkin.');
  };

  const handleCopyBackup = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ cards, settings }, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
      onNotify('success', 'JSON nusxalandi');
    } catch {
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
    a.download = `yapon-anki-${new Date().toISOString().slice(0, 10)}.json`;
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
      onNotify('success', `${importedCards.length} ta karta tiklandi!`);
    } catch {
      onNotify('error', 'JSON formati noto‘g‘ri.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="animate-pop-in w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl">
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-bold text-base">⚙️ Sozlamalar</h2>
          <button
            onClick={handleCloseModal}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* 1. Google + Supabase Cloud Sync */}
          <section className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Cloud className="w-4 h-4 text-emerald-500" />
                Bulutli sinxronizatsiya (Google + Supabase)
              </div>
              {user && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  Faol
                </span>
              )}
            </div>

            {user ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {user.user_metadata?.full_name || user.email}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {user.email} • Har qanday qurilmadan kirish mumkin
                    </div>
                  </div>
                  <button
                    onClick={onSignOutGoogle}
                    className="px-3 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Chiqish
                  </button>
                </div>

                {syncState === 'error' && syncError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 space-y-2">
                    <p className="font-medium leading-relaxed">{syncError}</p>
                    <button
                      onClick={onRetrySync}
                      className="px-3 py-1.5 rounded-lg bg-rose-500 text-white font-bold text-xs"
                    >
                      Qayta sinxronlash
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Google hisobingiz bilan kirsangiz, barcha kartalar, progress va API kalitingiz
                  avtomatik bulutda saqlanadi — qo‘lda backup qilish shart emas.
                </p>
                <button
                  onClick={onSignInGoogle}
                  className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-rose-500 font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all"
                >
                  <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-xs font-black flex items-center justify-center">
                    G
                  </span>
                  Google orqali kirish
                </button>
              </div>
            )}
          </section>

          {/* 2. Gemini API Key & Model */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm">
              <KeyRound className="w-4 h-4 text-rose-500" />
              Gemini AI Sozlamalari
            </div>

            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy... (Gemini API Key)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <button
                onClick={handleSaveApiKey}
                className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs shrink-0"
              >
                Saqlash
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                AI Model
              </label>
              <select
                value={settings.geminiModel}
                onChange={(e) =>
                  onUpdateSettings({ geminiModel: e.target.value as GeminiModel })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Tez va barqaror)</option>
                <option value="gemini-3-flash-preview">
                  gemini-3-flash-preview (Yangi avlod)
                </option>
              </select>
            </div>
          </section>

          {/* 3. Natural Male Japanese Voice Settings */}
          <section className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Volume2 className="w-4 h-4 text-sky-500" />
                Tabiiy Erkak Yapon Ovozi
              </div>
              <button
                onClick={onTestVoice}
                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-400 text-xs font-bold"
              >
                Sinab ko‘rish (日本語)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Ovoz dvigateli
                </label>
                <select
                  value={settings.ttsMode}
                  onChange={(e) => onUpdateSettings({ ttsMode: e.target.value as TtsMode })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold focus:outline-none"
                >
                  <option value="auto">Avto (Gemini tabiiy + zaxira)</option>
                  <option value="gemini">Faqat Gemini Studio Erkak ovozi</option>
                  <option value="webspeech">Qurilma ovozi (Oflayn)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Gemini erkak ovozi
                </label>
                <select
                  value={settings.ttsVoice}
                  onChange={(e) =>
                    onUpdateSettings({ ttsVoice: e.target.value as GeminiMaleVoice })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold focus:outline-none"
                >
                  {GEMINI_MALE_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {deviceVoices.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Oflayn zaxira ovoz (qurilmadagi yapon ovozlari)
                </label>
                <select
                  value={settings.ttsDeviceVoice}
                  onChange={(e) => onUpdateSettings({ ttsDeviceVoice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none"
                >
                  <option value="">Avto (Eng tabiiy erkak ovozini tanlash)</option>
                  {deviceVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* 4. Casual Humor Toggle */}
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <div>
                <div className="text-sm font-bold">Hazillar va motivatsiya</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Mashq paytida samimiy o‘zbekcha hazil va daldalar
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.humorEnabled}
              onChange={(e) => onUpdateSettings({ humorEnabled: e.target.checked })}
              className="w-5 h-5 accent-rose-500 rounded"
            />
          </label>

          {/* 5. Collapsible Advanced (Supabase override & Optional JSON) */}
          <div>
            <button
              onClick={() => setShowAdvanced((s) => !s)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 py-2"
            >
              <span>Qo‘shimcha sozlamalar (Supabase kalitlari / JSON)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                {!import.meta.env.VITE_SUPABASE_URL && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Supabase ulanishi (agar Vercel Env sozlanmagan bo‘lsa)
                    </div>
                    <input
                      value={sbUrl}
                      onChange={(e) => setSbUrl(e.target.value)}
                      placeholder="https://xxx.supabase.co"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs"
                    />
                    <input
                      value={sbKey}
                      onChange={(e) => setSbKey(e.target.value)}
                      placeholder="Supabase Anon Key"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs"
                    />
                    <button
                      onClick={handleSaveSupabase}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold"
                    >
                      Supabase ni saqlash
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Ixtiyoriy JSON eksport / import
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => void handleCopyBackup()}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Nusxalash
                    </button>
                    <button
                      onClick={handleDownloadJson}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .json yuklash
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder="JSON matnini bu yerga tashlang..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs"
                    />
                    <button
                      onClick={handleRestoreText}
                      className="px-3 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Tiklash
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
