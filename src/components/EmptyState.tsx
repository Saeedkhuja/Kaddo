import { ArrowRight, Shield, Sparkles, Volume2 } from 'lucide-react';
import { getTimeGreeting } from '../lib/humor';
import { BatEmblem } from './BatIcon';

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
      {/* Floating Bat-Signal Emblem */}
      <div className="relative inline-flex items-center justify-center mb-6">
        <div className="animate-signal-pulse absolute w-36 h-36 rounded-full bg-[#d4a64a]/18 blur-2xl" />
        <div className="animate-bat-glide bat-card relative w-28 h-28 rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#d4a64a]/35 flex flex-col items-center justify-center gap-1">
          <BatEmblem className="w-12 h-8 text-[#b58428] dark:text-[#d4a64a]" />
          <span className="font-jp font-black text-xl tracking-wider text-[#22252c] dark:text-[#e5e3dc]">
            闇・語
          </span>
        </div>
      </div>

      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mb-2">
        Bat-arxiv hozircha bo‘sh 🦇
      </h2>

      {humorEnabled ? (
        <p className="text-sm sm:text-base text-[#5a5e67] dark:text-[#9ca3af] mb-6 leading-relaxed">
          <span className="font-semibold text-[#22252c] dark:text-[#e5e3dc]">
            {greeting.title}
          </span>{' '}
          — {greeting.subtitle} Ilk so‘zlaringizni qo‘shing —{' '}
          <span className="text-[#b58428] dark:text-[#d4a64a] font-semibold">Batkompyuter AI</span>{' '}
          mnemonika, bo‘limlar va 5–6 gapli mini hikoyalar yasab beradi.
        </p>
      ) : (
        <p className="text-sm sm:text-base text-[#5a5e67] dark:text-[#9ca3af] mb-6 leading-relaxed">
          Yapon tilini o‘rganishni boshlash uchun birinchi so‘zlaringizni qo‘shing. AI
          yordamida mnemonika, talaffuz va mini hikoyalar yaratishingiz mumkin.
        </p>
      )}

      {/* Main CTA */}
      <button
        onClick={onGoAdd}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] font-extrabold text-base shadow-lg active:scale-95 transition-all"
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
            className="bat-card p-4 rounded-2xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] hover:border-[#d4a64a]/50 transition-all text-left"
          >
            <div className="flex items-center gap-2 font-semibold text-sm mb-1">
              <Shield className="w-4 h-4 text-[#b58428] dark:text-[#d4a64a]" />
              Google orqali kirish
            </div>
            <p className="text-xs text-[#6c707a] dark:text-[#8f96a4] leading-relaxed">
              Barcha so‘z va progresslaringiz bulutda saqlanadi — telefon almashsa ham yo‘qolmaydi.
            </p>
          </button>
        )}

        <button
          onClick={onOpenSettings}
          className={`bat-card p-4 rounded-2xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] hover:border-[#d4a64a]/50 transition-all text-left ${
            hasGoogleUser ? 'sm:col-span-2' : ''
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <Volume2 className="w-4 h-4 text-[#b58428] dark:text-[#d4a64a]" />
            Gemini AI & Tabiiy Erkak Ovozi
          </div>
          <p className="text-xs text-[#6c707a] dark:text-[#8f96a4] leading-relaxed">
            Sozlamalarda Gemini API kalitingizni kiritsangiz, AI kartalar, mini hikoyalar va
            tabiiy erkak ovozida talaffuz tayyorlaydi.
          </p>
        </button>
      </div>
    </div>
  );
}
