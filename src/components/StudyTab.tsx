import { useMemo } from 'react';
import { User } from '@supabase/supabase-js';
import { ArrowLeftRight, Layers, Play, Plus, RotateCw } from 'lucide-react';
import { isCardDue } from '../lib/sm2';
import { Card, TestDirection, UserSettings } from '../types';
import { EmptyState } from './EmptyState';

interface StudyTabProps {
  cards: Card[];
  settings: UserSettings;
  user: User | null;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStartSession: (cardIds: string[], mode: 'learn' | 'test') => void;
  onAddManual: () => void;
  onSignInGoogle: () => void;
}

export function StudyTab({
  cards,
  settings,
  user,
  onUpdateSettings,
  onStartSession,
  onAddManual,
  onSignInGoogle,
}: StudyTabProps) {
  const stats = useMemo(() => {
    const now = Date.now();
    const dueIds: string[] = [];
    const newIds: string[] = [];
    const allIds: string[] = [];

    for (const c of cards) {
      allIds.push(c.id);
      if (c.status === 'new') {
        newIds.push(c.id);
      } else if (isCardDue(c, now)) {
        dueIds.push(c.id);
      }
    }

    const readyTestIds = [...dueIds, ...newIds];
    return {
      total: cards.length,
      newCount: newIds.length,
      dueCount: dueIds.length,
      readyTestIds,
      allIds,
    };
  }, [cards]);

  if (cards.length === 0) {
    return (
      <EmptyState
        user={user}
        onAddManual={onAddManual}
        onSignInGoogle={onSignInGoogle}
      />
    );
  }

  const primaryTestIds =
    stats.readyTestIds.length > 0 ? stats.readyTestIds : stats.allIds;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Compact Stats */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="app-card rounded-2xl p-4 text-center">
          <div className="text-2xl font-bold text-[#2F6F4E] dark:text-[#52B788]">
            {stats.dueCount}
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            Takrorlash
          </div>
        </div>
        <div className="app-card rounded-2xl p-4 text-center">
          <div className="text-2xl font-bold text-[#141617] dark:text-[#EEF1F2]">
            {stats.newCount}
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            Yangi
          </div>
        </div>
        <div className="app-card rounded-2xl p-4 text-center">
          <div className="text-2xl font-bold text-[#141617] dark:text-[#EEF1F2]">
            {stats.total}
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            Jami
          </div>
        </div>
      </div>

      {/* Main Test Card */}
      <div className="app-card rounded-3xl p-6 space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">O‘zingizni test qiling</h1>
          <p className="text-xs text-[#5F676B] dark:text-[#8B9498] mt-1">
            {stats.readyTestIds.length > 0
              ? `Hozir ${stats.readyTestIds.length} ta karta testga tayyor.`
              : `Barcha ${stats.total} ta karta ko‘rib chiqilgan — istasangiz hammasini qayta test qiling.`}
          </p>
        </div>

        {/* Direction selector */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498]">
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Test yo‘nalishi</span>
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
                className={`py-2 px-2 rounded-xl text-xs font-medium border transition-colors ${
                  settings.testDirection === dir.id
                    ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] border-transparent'
                    : 'bg-[#F5F6F7] dark:bg-[#101213] border-black/[0.06] dark:border-white/[0.08] text-[#5F676B] dark:text-[#8B9498]'
                }`}
              >
                {dir.label}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => onStartSession(primaryTestIds, 'test')}
            className="w-full py-3.5 rounded-2xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] shadow-sm"
          >
            <Play className="w-4 h-4 fill-current" />
            {stats.readyTestIds.length > 0
              ? `Testni boshlash (${stats.readyTestIds.length})`
              : `Barchasini test qilish (${stats.total})`}
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onStartSession(stats.allIds, 'learn')}
              className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              Flipcard ko‘rib chiqish
            </button>

            {stats.readyTestIds.length > 0 && stats.readyTestIds.length < stats.total ? (
              <button
                type="button"
                onClick={() => onStartSession(stats.allIds, 'test')}
                className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Hammasidan test ({stats.total})
              </button>
            ) : (
              <button
                type="button"
                onClick={onAddManual}
                className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Karta qo‘shish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
