import { User } from '@supabase/supabase-js';
import { Cloud, CloudOff, Flame, Loader2, Moon, Settings, Sun } from 'lucide-react';
import { SyncState } from '../types';

interface HeaderProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  user: User | null;
  syncState: SyncState;
  syncError: string | null;
  onRetrySync: () => void;
  streakCount: number;
  onSignIn: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenSettings,
  user,
  syncState,
  syncError,
  onRetrySync,
  streakCount,
  onSignIn,
}: HeaderProps) {
  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;

  return (
    <header className="sticky top-0 z-30 pt-safe bg-[#f4f0e8]/90 dark:bg-[#12151b]/90 backdrop-blur-xl border-b border-[#e4ded2] dark:border-[#242934]">
      <div className="max-w-3xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d4685e] to-[#b85a50] flex items-center justify-center text-[#faf8f3] font-jp font-black text-lg shadow-sm shrink-0">
            語
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
              Yapon Anki
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[#6c707a] dark:text-[#959ca8]">
              {user ? (
                syncState === 'syncing' ? (
                  <span className="inline-flex items-center gap-1 text-[#3b9b6d] dark:text-[#5cc490] font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Sinxronlanmoqda...
                  </span>
                ) : syncState === 'offline' ? (
                  <span className="inline-flex items-center gap-1 text-[#b8822e] dark:text-[#dca550] font-medium">
                    <CloudOff className="w-3 h-3" />
                    Oflayn (lokal saqlandi)
                  </span>
                ) : syncState === 'error' ? (
                  <button
                    onClick={onRetrySync}
                    title={syncError || 'Qayta sinxronlash'}
                    className="inline-flex items-center gap-1 text-[#c5584e] dark:text-[#e28279] hover:underline font-medium"
                  >
                    <CloudOff className="w-3 h-3" />
                    Bulut xatosi (qayta urinish)
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#2f855a] dark:text-[#5cc490] font-medium">
                    <Cloud className="w-3 h-3" />
                    Bulutda saqlangan
                  </span>
                )
              ) : (
                <button
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1 text-[#c5584e] dark:text-[#e28279] hover:underline font-medium"
                >
                  <CloudOff className="w-3 h-3" />
                  Google bilan sinxronlash
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {streakCount > 0 && (
            <div
              title="Kunlik seriya (Streak)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#d4943a]/12 text-[#b87b24] dark:text-[#e0aa58] border border-[#d4943a]/25 text-xs font-bold"
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>{streakCount}</span>
            </div>
          )}

          {user && (
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 p-1 pr-2 rounded-full bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] hover:border-[#d4685e]/50 transition-colors"
              title={user.email || 'Google hisobi'}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profil"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#d4685e] text-white text-xs font-bold flex items-center justify-center">
                  {(user.email?.[0] || 'U').toUpperCase()}
                </div>
              )}
              <span className="hidden sm:inline text-xs font-medium max-w-[90px] truncate">
                {user.user_metadata?.full_name?.split(' ')[0] || 'Profil'}
              </span>
            </button>
          )}

          <button
            onClick={onToggleTheme}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-[#454a54] dark:text-[#c7c5bd] hover:border-[#d4685e]/50 transition-colors"
            aria-label={theme === 'dark' ? 'Kunduzgi Washi rejim' : 'Tungi Sumi rejim'}
            title={theme === 'dark' ? 'Kunduzgi Washi rejim' : 'Tungi Sumi rejim'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onOpenSettings}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] text-[#454a54] dark:text-[#c7c5bd] hover:border-[#d4685e]/50 transition-colors"
            aria-label="Sozlamalar"
            title="Sozlamalar"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
