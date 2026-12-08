import { User } from '@supabase/supabase-js';
import { Cloud, Plus } from 'lucide-react';

interface EmptyStateProps {
  user: User | null;
  onAddManual: () => void;
  onSignInGoogle: () => void;
}

export function EmptyState({ user, onAddManual, onSignInGoogle }: EmptyStateProps) {
  return (
    <div className="app-card rounded-3xl p-8 sm:p-10 text-center max-w-md mx-auto">
      <div className="w-12 h-12 rounded-2xl bg-[#141617] dark:bg-[#23272A] border border-black/10 dark:border-white/10 flex items-center justify-center mx-auto mb-4 text-xl font-jp font-bold text-[#EEF1F2]">
        漢
      </div>

      <h2 className="text-xl font-bold tracking-tight mb-1.5">Hali kartalar yo‘q</h2>
      <p className="text-sm text-[#5F676B] dark:text-[#8B9498] mb-6 leading-relaxed">
        O‘zingizning kanji kartalaringizni kiriting va istalgan vaqt o‘zingizni test qiling.
      </p>

      <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
        <button
          type="button"
          onClick={onAddManual}
          className="px-5 py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" />
          Karta qo‘shish
        </button>

        {!user && (
          <button
            type="button"
            onClick={onSignInGoogle}
            className="px-4 py-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] font-medium text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Cloud className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
            Google bilan kirish
          </button>
        )}
      </div>
    </div>
  );
}
