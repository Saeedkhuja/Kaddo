import { useEffect, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  Sparkles,
  Target,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { copyToClipboard } from '../lib/clipboard';
import {
  AvailableModelInfo,
  fetchAvailableGeminiModels,
  RECOMMENDED_MODELS,
} from '../lib/gemini';
import { getSupabaseConfig, saveSupabaseOverride } from '../lib/supabase';
import { GEMINI_STUDIO_VOICES, getJapaneseDeviceVoices } from '../lib/tts';
import {
  Card,
  GeminiMaleVoice,
  GeminiModel,
  SyncState,
  TestDirection,
  TtsMode,
  UserSettings,
} from '../types';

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
  const [availableModels, setAvailableModels] =
    useState<AvailableModelInfo[]>(RECOMMENDED_MODELS);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const existingCfg = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(existingCfg?.url || '');
  const [sbKey, setSbKey] = useState(existingCfg?.anonKey || '');
  const [importText, setImportText] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [goalInput, setGoalInput] = useState(String(settings.dailyGoal || 20));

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

  const handleCloseModal = () => {
    const trimmed = apiKey.trim();
    if (trimmed !== settings.geminiApiKey) {
      onUpdateSettings({ geminiApiKey: trimmed });
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const refreshModels = async (keyOverride?: string, showToast = true) => {
    const k = (keyOverride ?? apiKey).trim();
    if (!k) {
      if (showToast) {
        onNotify('error', 'Avval Gemini API kalitini kiriting.');
      }
      return;
    }
    setIsLoadingModels(true);
    try {
      const live = await fetchAvailableGeminiModels(k);
      setAvailableModels(live);
      if (live.length > 0 && !live.some((m) => m.id === settings.geminiModel)) {
        onUpdateSettings({ geminiModel: live[0].id });
      }
      if (showToast) {
        onNotify('success', `${live.length} ta faol Gemini modeli topildi!`);
      }
    } catch (err) {
      if (showToast) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Modellarni tekshirib bo‘lmadi.'
        );
      }
    } finally {
      setIsLoadingModels(false);
    }
  };

  useEffect(() => {
    if (settings.geminiApiKey.trim()) {
      void refreshModels(settings.geminiApiKey, false);
    }
  }, []);

  const handleSaveApiKey = () => {
    const trimmed = apiKey.trim();
    onUpdateSettings({ geminiApiKey: trimmed });
    onNotify('success', 'Gemini API kaliti saqlandi!');
    if (trimmed) {
      void refreshModels(trimmed, false);
    }
  };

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
    a.download = `kotozen-${new Date().toISOString().slice(0, 10)}.json`;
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

  const applyCustomGoal = (raw: string) => {
    setGoalInput(raw);
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 1 && n <= 2000) {
      onUpdateSettings({ dailyGoal: Math.round(n) });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 zen-glass p-0 sm:p-4"
      onClick={handleCloseModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-[#F6F4EE] dark:bg-[#161D1A] border border-black/10 dark:border-white/12 rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-10 zen-glass bg-[#F6F4EE]/90 dark:bg-[#161D1A]/90 px-5 py-3.5 border-b border-black/[0.08] dark:border-white/[0.09] flex items-center justify-between">
          <h2 className="font-bold text-base">KotoZen Sozlamalari</h2>
          <button
            type="button"
            onClick={handleCloseModal}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-black/[0.06] dark:bg-white/[0.09] text-[#5E675D] dark:text-[#95A399] hover:text-[#1E241E] dark:hover:text-white transition-colors"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* 1. Google + Supabase Cloud Sync */}
          <section className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Cloud className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                Bulutli sinxronizatsiya
              </div>
              {user && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#2F6F4E]/15 dark:bg-[#52B788]/18 text-[#2F6F4E] dark:text-[#52B788]">
                  {syncState === 'syncing' ? 'Yuklanmoqda...' : 'Faol'}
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
                    <div className="text-xs text-[#5E675D] dark:text-[#95A399] truncate">
                      {user.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="px-3 py-1.5 rounded-xl bg-[#c93b32]/12 hover:bg-[#c93b32]/20 text-[#a1261e] dark:text-[#ff7a70] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Chiqish
                  </button>
                </div>

                {syncState === 'error' && syncError ? (
                  <div className="p-3 rounded-xl bg-[#c93b32]/10 border border-[#c93b32]/25 text-xs text-[#a1261e] dark:text-[#ff7a70] space-y-2">
                    <p className="font-medium leading-relaxed">{syncError}</p>
                    <button
                      type="button"
                      onClick={onRetrySync}
                      className="px-3 py-1.5 rounded-lg bg-[#c93b32] text-white font-semibold text-xs"
                    >
                      Qayta sinxronlash
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="w-full py-2 px-3 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.06] dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[#2F6F4E]/40"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Hozir sinxronlash
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-[#5E675D] dark:text-[#95A399]">
                  Google hisobingiz bilan kirsangiz, barcha kartalar va progress Supabase bulutida saqlanadi.
                </p>
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/10 dark:border-white/12 hover:border-[#2F6F4E]/50 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                >
                  <span className="w-5 h-5 rounded-full bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold flex items-center justify-center">
                    G
                  </span>
                  Google orqali kirish
                </button>
              </div>
            )}
          </section>

          {/* 2. Gemini API Key & Model */}
          <section className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <KeyRound className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
              Gemini AI Sozlamalari
            </div>

            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy... (Gemini API Key)"
                className="flex-1 px-3.5 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
              />
              <button
                type="button"
                onClick={handleSaveApiKey}
                className="px-4 py-2 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-xs shrink-0"
              >
                Saqlash
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399]">
                  AI Model (Rasmiy @google/genai SDK)
                </label>
                <button
                  type="button"
                  onClick={() => void refreshModels(undefined, true)}
                  disabled={isLoadingModels}
                  className="text-[11px] font-semibold text-[#2F6F4E] dark:text-[#52B788] hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingModels ? 'animate-spin' : ''}`} />
                  {isLoadingModels ? 'Tekshirilmoqda...' : 'Modellar ro‘yxatini yangilash'}
                </button>
              </div>
              <select
                value={settings.geminiModel}
                onChange={(e) => {
                  const chosen = e.target.value as GeminiModel;
                  onUpdateSettings({ geminiModel: chosen });
                  onNotify('success', `Model tanlandi: ${chosen}`);
                }}
                className="w-full px-3.5 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none"
              >
                {!availableModels.some((m) => m.id === settings.geminiModel) && (
                  <option value={settings.geminiModel}>{settings.geminiModel}</option>
                )}
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* 3. Voice Settings */}
          <section className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Volume2 className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
                Gibrid Yaponcha Ovoz (TTS)
              </div>
              <button
                type="button"
                onClick={onTestVoice}
                className="px-3 py-1.5 rounded-xl bg-[#C87A2B]/14 hover:bg-[#C87A2B]/22 text-[#925413] dark:text-[#E0A458] text-xs font-semibold"
              >
                Sinab ko‘rish
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                  Ovoz dvigateli
                </label>
                <select
                  value={settings.ttsMode}
                  onChange={(e) => onUpdateSettings({ ttsMode: e.target.value as TtsMode })}
                  className="w-full px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-xs font-medium focus:outline-none"
                >
                  <option value="auto">Gibrid Avto (0ms + Kesh Gemini)</option>
                  <option value="gemini">Faqat Gemini 3.8 Studio ovozi</option>
                  <option value="webspeech">Qurilma ovozi (Oflayn, 0ms)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                  Gemini 3.8 Studio ovozi
                </label>
                <select
                  value={settings.ttsVoice}
                  onChange={(e) =>
                    onUpdateSettings({ ttsVoice: e.target.value as GeminiMaleVoice })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-xs font-medium focus:outline-none"
                >
                  {GEMINI_STUDIO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ttsSpeed: 1 })}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                  settings.ttsSpeed !== 0.85
                    ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/16 border-[#2F6F4E] dark:border-[#52B788] text-[#2F6F4E] dark:text-[#52B788]'
                    : 'bg-[#F6F4EE] dark:bg-[#101613] border-black/[0.08] dark:border-white/10'
                }`}
              >
                1.0x Normal
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ttsSpeed: 0.85 })}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                  settings.ttsSpeed === 0.85
                    ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/16 border-[#2F6F4E] dark:border-[#52B788] text-[#2F6F4E] dark:text-[#52B788]'
                    : 'bg-[#F6F4EE] dark:bg-[#101613] border-black/[0.08] dark:border-white/10'
                }`}
              >
                0.85x Sekin
              </button>
            </div>

            {deviceVoices.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                  Qurilmadagi yapon ovozi (Zaxira)
                </label>
                <select
                  value={settings.ttsDeviceVoice}
                  onChange={(e) => onUpdateSettings({ ttsDeviceVoice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-xs focus:outline-none"
                >
                  <option value="">Avto (Eng aniq yapon ovozi)</option>
                  {deviceVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* 4. Test Direction, Daily Goal & Zen Quotes */}
          <section className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ArrowLeftRight className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                <div>
                  <div className="text-sm font-semibold">Standart Sinov yo‘nalishi</div>
                  <div className="text-xs text-[#5E675D] dark:text-[#95A399]">
                    Test paytida ham almashtirish mumkin
                  </div>
                </div>
              </div>
              <select
                value={settings.testDirection || 'both'}
                onChange={(e) =>
                  onUpdateSettings({ testDirection: e.target.value as TestDirection })
                }
                className="px-2.5 py-1.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-xs font-semibold focus:outline-none"
              >
                <option value="both">2 tomonlama</option>
                <option value="kanji_to_meaning">Kanji → Ma’no</option>
                <option value="meaning_to_kanji">Ma’no → Kanji yozish</option>
              </select>
            </div>

            <div className="p-4 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Target className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                  <div>
                    <div className="text-sm font-semibold">Kunlik maqsad nazorati</div>
                    <div className="text-xs text-[#5E675D] dark:text-[#95A399]">
                      Har kuni nechta takrorlash qilish maqsadi
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(settings.dailyGoalEnabled)}
                  onChange={(e) => onUpdateSettings({ dailyGoalEnabled: e.target.checked })}
                  className="w-5 h-5 accent-[#2F6F4E] dark:accent-[#52B788] rounded"
                />
              </label>

              {settings.dailyGoalEnabled && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={goalInput}
                    onChange={(e) => applyCustomGoal(e.target.value)}
                    className="w-20 px-3 py-1.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/10 dark:border-white/12 text-xs font-bold tabular-nums focus:outline-none"
                  />
                  {[10, 20, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyCustomGoal(String(preset))}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${
                        settings.dailyGoal === preset
                          ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] border-transparent'
                          : 'bg-[#F6F4EE] dark:bg-[#101613] border-black/[0.08] dark:border-white/10'
                      }`}
                    >
                      {preset} ta
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-center justify-between p-4 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
                <div>
                  <div className="text-sm font-semibold">Zen Bog‘i hikmatlari</div>
                  <div className="text-xs text-[#5E675D] dark:text-[#95A399]">
                    Yo‘l sahifasida kunlik qisqa yaponcha hikmat ko‘rsatish
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.humorEnabled}
                onChange={(e) => onUpdateSettings({ humorEnabled: e.target.checked })}
                className="w-5 h-5 accent-[#2F6F4E] dark:accent-[#52B788] rounded"
              />
            </label>
          </section>

          {/* 5. Collapsible Advanced */}
          <div className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.06] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="w-full flex items-center justify-between text-xs font-semibold text-[#5E675D] dark:text-[#95A399]"
            >
              <span>Qo‘shimcha (Supabase / JSON zaxira)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="space-y-4 pt-3 mt-3 border-t border-black/[0.08] dark:border-white/10">
                {!import.meta.env.VITE_SUPABASE_URL && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">
                      Supabase ulanishi (agar Env sozlanmagan bo‘lsa)
                    </div>
                    <input
                      value={sbUrl}
                      onChange={(e) => setSbUrl(e.target.value)}
                      placeholder="https://xxx.supabase.co"
                      className="w-full px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] text-xs"
                    />
                    <input
                      value={sbKey}
                      onChange={(e) => setSbKey(e.target.value)}
                      placeholder="Supabase Anon Key"
                      className="w-full px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSupabase}
                      className="px-3 py-1.5 rounded-xl bg-[#1E241E] dark:bg-white/15 text-white text-xs font-semibold"
                    >
                      Supabase ni saqlash
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold">JSON eksport / import</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyBackup()}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedJson ? (
                        <Check className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Nusxalash
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadJson}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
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
                      className="flex-1 px-3 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleRestoreText}
                      className="px-3 py-2 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold inline-flex items-center gap-1"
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
