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
  RefreshCw,
  Sparkles,
  Target,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { getSupabaseConfig, saveSupabaseOverride } from '../lib/supabase';
import {
  AvailableModelInfo,
  fetchAvailableGeminiModels,
  RECOMMENDED_MODELS,
} from '../lib/gemini';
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
    a.download = `batkanji-${new Date().toISOString().slice(0, 10)}.json`;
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
      <div className="animate-pop-in w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] rounded-t-3xl sm:rounded-3xl shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#faf8f3]/95 dark:bg-[#1a1e26]/95 backdrop-blur-md px-5 py-4 border-b border-[#e4ded2] dark:border-[#262c38] flex items-center justify-between">
          <h2 className="font-bold text-base">⚙️ Sozlamalar</h2>
          <button
            onClick={handleCloseModal}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#efeae0] dark:bg-[#242934] text-[#5a5e67] dark:text-[#a8aeb8]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* 1. Google + Supabase Cloud Sync */}
          <section className="p-4 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#e4ded2] dark:border-[#262c38] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Cloud className="w-4 h-4 text-[#2f855a] dark:text-[#68c798]" />
                Bulutli sinxronizatsiya (Google + Supabase)
              </div>
              {user && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#3b9b6d]/15 text-[#2b7d56] dark:text-[#68c798]">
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
                    <div className="text-xs text-[#6c707a] dark:text-[#959ca8] truncate">
                      {user.email} • Har qanday qurilmadan kirish mumkin
                    </div>
                  </div>
                  <button
                    onClick={onSignOutGoogle}
                    className="px-3 py-2 rounded-xl bg-[#c5584e]/12 hover:bg-[#c5584e]/20 text-[#b5483e] dark:text-[#e58a81] text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Chiqish
                  </button>
                </div>

                {syncState === 'error' && syncError ? (
                  <div className="p-3 rounded-xl bg-[#c5584e]/10 border border-[#c5584e]/30 text-xs text-[#b5483e] dark:text-[#e58a81] space-y-2">
                    <p className="font-medium leading-relaxed">{syncError}</p>
                    <button
                      onClick={onRetrySync}
                      className="px-3 py-1.5 rounded-lg bg-[#c5584e] text-[#faf8f3] font-bold text-xs"
                    >
                      Qayta sinxronlash
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={onRetrySync}
                    className="w-full py-2 px-3 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Bulut bilan hozir sinxronlash
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-[#5a5e67] dark:text-[#959ca8]">
                  Google hisobingiz bilan kirsangiz, barcha kartalar, progress va API kalitingiz
                  avtomatik bulutda saqlanadi — qo‘lda backup qilish shart emas.
                </p>
                <button
                  onClick={onSignInGoogle}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#d6cfc0] dark:border-[#303746] hover:border-[#c5584e] font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all"
                >
                  <span className="w-5 h-5 rounded-full bg-[#c5584e] text-[#faf8f3] text-xs font-black flex items-center justify-center">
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
              <KeyRound className="w-4 h-4 text-[#c5584e] dark:text-[#e28279]" />
              Gemini AI Sozlamalari
            </div>

            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy... (Gemini API Key)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
              />
              <button
                onClick={handleSaveApiKey}
                className="px-4 py-2.5 rounded-xl bg-[#c5584e] hover:bg-[#b54c42] text-[#faf8f3] font-bold text-xs shrink-0"
              >
                Saqlash
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8]">
                  AI Model
                </label>
                <button
                  type="button"
                  onClick={() => void refreshModels(undefined, true)}
                  disabled={isLoadingModels}
                  className="text-[11px] font-bold text-[#5a6ad4] dark:text-[#98a4f2] hover:underline inline-flex items-center gap-1"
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none"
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

          {/* 3. Natural Male Japanese Voice Settings */}
          <section className="space-y-3 p-4 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#e4ded2] dark:border-[#262c38]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Volume2 className="w-4 h-4 text-[#5a6ad4] dark:text-[#8d9af0]" />
                Tabiiy Erkak Yapon Ovozi
              </div>
              <button
                onClick={onTestVoice}
                className="px-3 py-1.5 rounded-xl bg-[#5a6ad4]/14 hover:bg-[#5a6ad4]/22 text-[#4655b8] dark:text-[#98a4f2] text-xs font-bold"
              >
                Sinab ko‘rish (日本語)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                  Ovoz dvigateli
                </label>
                <select
                  value={settings.ttsMode}
                  onChange={(e) => onUpdateSettings({ ttsMode: e.target.value as TtsMode })}
                  className="w-full px-3 py-2 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-xs font-semibold focus:outline-none"
                >
                  <option value="auto">Avto (Gemini tabiiy + zaxira)</option>
                  <option value="gemini">Faqat Gemini Studio Erkak ovozi</option>
                  <option value="webspeech">Qurilma ovozi (Oflayn)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                  Gemini erkak ovozi
                </label>
                <select
                  value={settings.ttsVoice}
                  onChange={(e) =>
                    onUpdateSettings({ ttsVoice: e.target.value as GeminiMaleVoice })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-xs font-semibold focus:outline-none"
                >
                  {GEMINI_MALE_VOICES.map((v) => (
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
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  settings.ttsSpeed !== 0.85
                    ? 'bg-[#5a6ad4]/14 border-[#5a6ad4] text-[#4655b8] dark:text-[#98a4f2]'
                    : 'bg-[#faf8f3] dark:bg-[#1a1e26] border-[#e4ded2] dark:border-[#2a303d]'
                }`}
              >
                1.0x Normal tezlik
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ttsSpeed: 0.85 })}
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  settings.ttsSpeed === 0.85
                    ? 'bg-[#5a6ad4]/14 border-[#5a6ad4] text-[#4655b8] dark:text-[#98a4f2]'
                    : 'bg-[#faf8f3] dark:bg-[#1a1e26] border-[#e4ded2] dark:border-[#2a303d]'
                }`}
              >
                0.85x Sekin va aniq
              </button>
            </div>

            {deviceVoices.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                  Oflayn zaxira ovoz (qurilmadagi yapon ovozlari)
                </label>
                <select
                  value={settings.ttsDeviceVoice}
                  onChange={(e) => onUpdateSettings({ ttsDeviceVoice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-xs focus:outline-none"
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

          {/* 4. Daily Goal */}
          <div className="p-3.5 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#e4ded2] dark:border-[#262c38] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Target className="w-4 h-4 text-[#2f855a] dark:text-[#68c798]" />
              <div>
                <div className="text-sm font-bold">Kunlik maqsad</div>
                <div className="text-xs text-[#6c707a] dark:text-[#959ca8]">
                  Har kuni nechta karta takrorlash
                </div>
              </div>
            </div>
            <select
              value={settings.dailyGoal || 20}
              onChange={(e) => onUpdateSettings({ dailyGoal: Number(e.target.value) })}
              className="px-3 py-1.5 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-xs font-bold focus:outline-none"
            >
              <option value={10}>10 ta</option>
              <option value={20}>20 ta</option>
              <option value={30}>30 ta</option>
              <option value={50}>50 ta</option>
              <option value={80}>80 ta</option>
            </select>
          </div>

          {/* 5. Casual Humor Toggle */}
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#e4ded2] dark:border-[#262c38] cursor-pointer">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-[#5a6ad4] dark:text-[#8d9af0]" />
              <div>
                <div className="text-sm font-bold">Batman motivatsiyasi va hazillar</div>
                <div className="text-xs text-[#6c707a] dark:text-[#959ca8]">
                  Gotham uslubida samimiy o‘zbekcha hazil va daldalar
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.humorEnabled}
              onChange={(e) => onUpdateSettings({ humorEnabled: e.target.checked })}
              className="w-5 h-5 accent-[#c5584e] rounded"
            />
          </label>

          {/* 6. Collapsible Advanced (Supabase override & Optional JSON) */}
          <div>
            <button
              onClick={() => setShowAdvanced((s) => !s)}
              className="w-full flex items-center justify-between text-xs font-semibold text-[#6c707a] dark:text-[#959ca8] py-2"
            >
              <span>Qo‘shimcha sozlamalar (Supabase kalitlari / JSON)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="space-y-4 pt-2 border-t border-[#e4ded2] dark:border-[#262c38]">
                {!import.meta.env.VITE_SUPABASE_URL && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold">
                      Supabase ulanishi (agar Vercel Env sozlanmagan bo‘lsa)
                    </div>
                    <input
                      value={sbUrl}
                      onChange={(e) => setSbUrl(e.target.value)}
                      placeholder="https://xxx.supabase.co"
                      className="w-full px-3 py-2 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] text-xs"
                    />
                    <input
                      value={sbKey}
                      onChange={(e) => setSbKey(e.target.value)}
                      placeholder="Supabase Anon Key"
                      className="w-full px-3 py-2 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] text-xs"
                    />
                    <button
                      onClick={handleSaveSupabase}
                      className="px-3 py-1.5 rounded-xl bg-[#22252c] dark:bg-[#2a303d] text-white text-xs font-semibold"
                    >
                      Supabase ni saqlash
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold">Ixtiyoriy JSON eksport / import</div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => void handleCopyBackup()}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#efeae0] dark:bg-[#242934] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedJson ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Nusxalash
                    </button>
                    <button
                      onClick={handleDownloadJson}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#efeae0] dark:bg-[#242934] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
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
                      className="flex-1 px-3 py-2 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] text-xs"
                    />
                    <button
                      onClick={handleRestoreText}
                      className="px-3 py-2 rounded-xl bg-[#c5584e] text-[#faf8f3] text-xs font-semibold inline-flex items-center gap-1"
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
