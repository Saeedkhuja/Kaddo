import { ArrowRight, Leaf, Shield, Sparkles, Volume2 } from 'lucide-react';
import { getTimeGreeting } from '../lib/humor';
import { instantiateStarterPack, STARTER_PACKS, StarterPack } from '../lib/starterPacks';
import { Card } from '../types';
import { ZenEmblem } from './ZenEmblem';

interface EmptyStateProps {
  onGoAdd: () => void;
  onOpenSettings: () => void;
  onQuickAddPack?: (cards: Card[], packTitle: string) => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
  humorEnabled: boolean;
}

export function EmptyState({
  onGoAdd,
  onOpenSettings,
  onQuickAddPack,
  hasGoogleUser,
  onGoogleSignIn,
  humorEnabled,
}: EmptyStateProps) {
  const greeting = getTimeGreeting();

  const handleLoadPack = (pack: StarterPack) => {
    if (!onQuickAddPack) return;
    const cards = instantiateStarterPack(pack);
    onQuickAddPack(cards, pack.title);
  };

  return (
    <div className="animate-pop-in max-w-xl mx-auto py-8 sm:py-12 px-2 text-center">
      {/* Zen Emblem Crest */}
      <div className="relative inline-flex items-center justify-center mb-5">
        <div className="zen-card w-24 h-24 rounded-[28px] bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] flex flex-col items-center justify-center gap-1">
          <ZenEmblem className="w-10 h-10 text-[#2F6F4E] dark:text-[#52B788]" />
          <span className="font-jp font-bold text-[11px] tracking-widest text-[#5E675D] dark:text-[#95A399]">
            言・禅
          </span>
        </div>
      </div>

      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
        Zen Bog‘ingiz bo‘sh turibdi
      </h2>

      {humorEnabled ? (
        <p className="text-sm sm:text-base text-[#5E675D] dark:text-[#95A399] mb-6 leading-relaxed">
          <span className="font-semibold text-[#1E241E] dark:text-[#EDF1EC]">
            {greeting.title}
          </span>{' '}
          — {greeting.subtitle}
        </p>
      ) : (
        <p className="text-sm sm:text-base text-[#5E675D] dark:text-[#95A399] mb-6 leading-relaxed">
          O‘rganish yo‘lini boshlash uchun tayyor boshlang‘ich to‘plamni yuklang yoki Gemini AI
          yordamida o‘z so‘zlaringizni qo‘shing.
        </p>
      )}

      {/* 1-Click Starter Packs so the user can jump straight into the Skill Path */}
      {onQuickAddPack && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 text-left">
          {STARTER_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => handleLoadPack(pack)}
              className="zen-card p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-[#2F6F4E]/20 dark:border-[#52B788]/25 hover:border-[#2F6F4E] dark:hover:border-[#52B788] transition-all text-left group active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2F6F4E] dark:text-[#52B788]">
                  <Leaf className="w-3.5 h-3.5" />
                  1 bosishda boshlash
                </span>
                <span className="font-jp text-lg font-bold w-8 h-8 rounded-lg bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] flex items-center justify-center">
                  {pack.badgeKanji}
                </span>
              </div>
              <div className="font-bold text-sm mb-1 group-hover:text-[#2F6F4E] dark:group-hover:text-[#52B788] transition-colors">
                {pack.title}
              </div>
              <p className="text-xs text-[#5E675D] dark:text-[#95A399] leading-relaxed">
                {pack.subtitle}
              </p>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={onGoAdd}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-sm sm:text-base shadow-sm active:scale-[0.98] transition-all"
      >
        <Sparkles className="w-4 h-4" />
        AI bilan o‘z so‘zlarimni qo‘shish
        <ArrowRight className="w-4 h-4" />
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-7 text-left">
        {!hasGoogleUser && (
          <button
            type="button"
            onClick={onGoogleSignIn}
            className="zen-card p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] hover:border-[#2F6F4E]/40 dark:hover:border-[#52B788]/40 transition-all text-left"
          >
            <div className="flex items-center gap-2 font-semibold text-sm mb-1">
              <Shield className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
              Google bilan sinxronlash
            </div>
            <p className="text-xs text-[#5E675D] dark:text-[#95A399] leading-relaxed">
              Mavjud kartalaringiz va uzoq muddatli xotira natijalari bulutdan yuklanadi.
            </p>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className={`zen-card p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] hover:border-[#2F6F4E]/40 dark:hover:border-[#52B788]/40 transition-all text-left ${
            hasGoogleUser ? 'sm:col-span-2' : ''
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <Volume2 className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
            Gemini AI & Gibrid Yapon ovozi
          </div>
          <p className="text-xs text-[#5E675D] dark:text-[#95A399] leading-relaxed">
            Sozlamalarda Gemini API kalitingizni kiriting — tezkor AI lug‘at va jonli talaffuz ishlaydi.
          </p>
        </button>
      </div>
    </div>
  );
}
