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
        <div className="absolute inset-0 bg-[#d4685e]/15 blur-2xl rounded-full" />
        <div className="animate-float-slow relative w-28 h-28 rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] shadow-xl flex flex-col items-center justify-center">
          <span className="font-jp font-black text-5xl text-[#c5584e] dark:text-[#e28279]">
            始
          </span>
          <span className="text-[11px] font-medium text-[#6c707a] dark:text-[#959ca8] mt-1">
            hajimeru
          </span>
        </div>
      </div>

      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mb-2">
        Lug‘atingiz hozircha bo‘m-bo‘sh 🍃
      </h2>

      {humorEnabled ? (
        <p className="text-sm sm:text-base text-[#5a5e67] dark:text-[#9ca3af] mb-6 leading-relaxed">
          <span className="font-semibold text-[#22252c] dark:text-[#e6e4dd]">
            {greeting.title}
          </span>{' '}
          — {greeting.subtitle} Tayyor ro‘yxatlar yo‘q: o‘zingizga kerakli so‘zlarni qo‘shing va{' '}
          <span className="text-[#c5584e] dark:text-[#e28279] font-medium">Gemini AI</span> sizga
          o‘zbekcha mnemonika yasab beradi!
        </p>
      ) : (
        <p className="text-sm sm:text-base text-[#5a5e67] dark:text-[#9ca3af] mb-6 leading-relaxed">
          Yapon tilini o‘rganishni boshlash uchun birinchi so‘zlaringizni qo‘shing. AI
          yordamida bir zumda mnemonika, talaffuz va qo‘shma so‘zlar yaratishingiz mumkin.
        </p>
      )}

      {/* Main CTA */}
      <button
        onClick={onGoAdd}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl bg-[#c5584e] hover:bg-[#b54c42] text-[#faf8f3] font-bold text-base shadow-md active:scale-95 transition-all"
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
            className="p-4 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] hover:border-[#d4685e]/50 transition-all text-left"
          >
            <div className="flex items-center gap-2 font-semibold text-sm mb-1">
              <span className="w-6 h-6 rounded-full bg-[#f4f0e8] dark:bg-[#242934] border border-[#d8d1c4] dark:border-[#343b4a] flex items-center justify-center text-xs font-extrabold">
                G
              </span>
              Google orqali kirish
            </div>
            <p className="text-xs text-[#6c707a] dark:text-[#959ca8] leading-relaxed">
              Barcha so‘z va progresslaringiz bulutda saqlanadi — telefon almashsa ham yo‘qolmaydi.
            </p>
          </button>
        )}

        <button
          onClick={onOpenSettings}
          className={`p-4 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] hover:border-[#d4685e]/50 transition-all text-left ${
            hasGoogleUser ? 'sm:col-span-2' : ''
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <Volume2 className="w-4 h-4 text-[#c5584e] dark:text-[#e28279]" />
            AI & Tabiiy Erkak Ovozi
          </div>
          <p className="text-xs text-[#6c707a] dark:text-[#959ca8] leading-relaxed">
            Sozlamalarda Gemini API kalitingizni kiritsangiz, AI kartalarni to‘ldiradi va
            tabiiy erkak yapon ovozida talaffuz qiladi.
          </p>
        </button>
      </div>
    </div>
  );
}
