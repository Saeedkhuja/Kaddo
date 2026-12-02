import { ArrowRight, Sparkles, Volume2 } from 'lucide-react';
import { getTimeGreeting } from '../lib/humor';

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
    <div className="animate-pop-in max-w-lg mx-auto py-8 sm:py-12 px-2 text-center">
      {/* Floating Japanese Badge */}
      <div className="relative inline-flex items-center justify-center mb-6">
        <div className="absolute inset-0 bg-gradient-to-tr from-rose-500/30 to-amber-500/30 blur-2xl rounded-full" />
        <div className="animate-float-slow relative w-28 h-28 rounded-3xl bg-gradient-to-br from-white to-slate-100 dark:from-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl flex flex-col items-center justify-center">
          <span className="font-jp font-black text-5xl bg-gradient-to-br from-rose-500 to-orange-400 bg-clip-text text-transparent">
            始
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
            hajimeru
          </span>
        </div>
      </div>

      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mb-2">
        Lug‘atingiz hozircha bo‘m-bo‘sh 🍃
      </h2>

      {humorEnabled ? (
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {greeting.title}
          </span>{' '}
          — {greeting.subtitle} Tayyor ro‘yxatlar yo‘q: o‘zingizga kerakli so‘zlarni qo‘shing va{' '}
          <span className="text-rose-500 font-medium">Gemini AI</span> sizga o‘zbekcha
          mnemonika yasab beradi!
        </p>
      ) : (
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
          Yapon tilini o‘rganishni boshlash uchun birinchi so‘zlaringizni qo‘shing. AI
          yordamida bir zumda mnemonika, talaffuz va qo‘shma so‘zlar yaratishingiz mumkin.
        </p>
      )}

      {/* Main CTA */}
      <button
        onClick={onGoAdd}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white font-bold text-base shadow-lg shadow-rose-500/25 active:scale-95 transition-all"
      >
        <Sparkles className="w-5 h-5" />
        + So‘z qo‘shishga o‘tish
        <ArrowRight className="w-5 h-5" />
      </button>

      {/* Helpful quick cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-8 text-left">
        {!hasGoogleUser && (
          <button
            onClick={onGoogleSignIn}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 hover:border-rose-500/40 transition-all text-left group"
          >
            <div className="flex items-center gap-2 font-semibold text-sm mb-1">
              <span className="w-6 h-6 rounded-full bg-white text-slate-900 border border-slate-200 flex items-center justify-center text-xs font-extrabold">
                G
              </span>
              Google orqali kirish
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Barcha so‘z va progresslaringiz bulutda saqlanadi — telefon almashsa ham yo‘qolmaydi.
            </p>
          </button>
        )}

        <button
          onClick={onOpenSettings}
          className={`p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 hover:border-rose-500/40 transition-all text-left ${
            hasGoogleUser ? 'sm:col-span-2' : ''
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <Volume2 className="w-4 h-4 text-rose-500" />
            AI & Tabiiy Erkak Ovozi
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sozlamalarda Gemini API kalitingizni kiritsangiz, AI kartalarni to‘ldiradi va
            tabiiy erkak yapon ovozida talaffuz qiladi.
          </p>
        </button>
      </div>
    </div>
  );
}
