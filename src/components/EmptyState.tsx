import { ArrowRight, Shield, Sparkles, Volume2 } from 'lucide-react';
import { getTimeGreeting } from '../lib/humor';
import { NightKnightEmblem } from './KnightIcon';

interface EmptyStateProps {
  onGoAdd: () => void;
  onOpenSettings: () => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
  humorEnabled: boolean;
}

export function EmptyState({
  onGoAdd,
  onOpenSettings,
  hasGoogleUser,
  onGoogleSignIn,
  humorEnabled,
}: EmptyStateProps) {
  const greeting = getTimeGreeting();

  return (
    <div className="animate-pop-in max-w-lg mx-auto py-10 sm:py-14 px-2 text-center">
      {/* Night Knight Crest */}
      <div className="relative inline-flex items-center justify-center mb-6">
        <div className="mac-card w-24 h-24 rounded-[26px] bg-white dark:bg-[#181b22] border border-black/8 dark:border-white/10 flex flex-col items-center justify-center gap-1">
          <NightKnightEmblem className="w-10 h-10 text-[#007aff] dark:text-[#0a84ff]" />
          <span className="font-jp font-bold text-xs tracking-widest text-[#6e6e73] dark:text-[#9898a6]">
            夜・語
          </span>
        </div>
      </div>

      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
        Lug‘atingiz hozircha bo‘sh
      </h2>

      {humorEnabled ? (
        <p className="text-sm sm:text-base text-[#6e6e73] dark:text-[#9898a6] mb-6 leading-relaxed">
          <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {greeting.title}
          </span>{' '}
          — {greeting.subtitle}
        </p>
      ) : (
        <p className="text-sm sm:text-base text-[#6e6e73] dark:text-[#9898a6] mb-6 leading-relaxed">
          Yapon tilini o‘rganishni boshlash uchun so‘z yoki kanji qo‘shing. Har bir so‘z uchun AI
          mnemonika, tabiiy gap va talaffuz avtomatik tayyorlanadi.
        </p>
      )}

      <button
        type="button"
        onClick={onGoAdd}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] dark:hover:bg-[#3397ff] text-white font-semibold text-sm sm:text-base shadow-sm active:scale-[0.98] transition-all"
      >
        <Sparkles className="w-4 h-4" />
        So‘z qo‘shish
        <ArrowRight className="w-4 h-4" />
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-8 text-left">
        {!hasGoogleUser && (
          <button
            type="button"
            onClick={onGoogleSignIn}
            className="mac-card p-4 rounded-2xl bg-white dark:bg-[#181b22] border border-black/8 dark:border-white/8 hover:border-[#007aff]/40 dark:hover:border-[#0a84ff]/40 transition-all text-left"
          >
            <div className="flex items-center gap-2 font-semibold text-sm mb-1">
              <Shield className="w-4 h-4 text-[#007aff] dark:text-[#0a84ff]" />
              Google bilan sinxronlash
            </div>
            <p className="text-xs text-[#6e6e73] dark:text-[#9898a6] leading-relaxed">
              Kartalar va uzoq muddatli xotira natijalari barcha qurilmalarda saqlanadi.
            </p>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className={`mac-card p-4 rounded-2xl bg-white dark:bg-[#181b22] border border-black/8 dark:border-white/8 hover:border-[#007aff]/40 dark:hover:border-[#0a84ff]/40 transition-all text-left ${
            hasGoogleUser ? 'sm:col-span-2' : ''
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <Volume2 className="w-4 h-4 text-[#007aff] dark:text-[#0a84ff]" />
            Gemini AI & Yapon ovozi
          </div>
          <p className="text-xs text-[#6e6e73] dark:text-[#9898a6] leading-relaxed">
            Sozlamalarda Gemini API kalitingizni kiriting — AI aniq tarjima va tabiiy gaplar tuzadi.
          </p>
        </button>
      </div>
    </div>
  );
}
