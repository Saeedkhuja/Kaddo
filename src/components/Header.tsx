import { User } from '@supabase/supabase-js';
import { Cloud, CloudOff, Flame, Loader2, Moon, Settings, Sun } from 'lucide-react';
import { SyncState } from '../types';
import { BatEmblem } from './BatIcon';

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
    <header className="sticky top-0 z-30 pt-safe bg-[#f3efe6]/90 dark:bg-[#0f1218]/90 backdrop-blur-xl border-b border-[#e2dccf] dark:border-[#222836]">
      <div className="max-w-3xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-9 h-9 rounded-xl bg-[#171b24] dark:bg-[#1b202b] border border-[#d4a64a]/35 flex items-center justify-center text-[#d4a64a] shadow-sm shrink-0">
            <BatEmblem className="w-6 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm sm:text-base font-extrabold tracking-wider uppercase truncate">
                BAT<span className="text-[#b58428] dark:text-[#d4a64a]">KANJI</span>
              </h1>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#6c707a] dark:text-[#8f96a4]">
              {user ? (
                syncState === 'syncing' ? (
                  <span className="inline-flex items-center gap-1 text-[#2f855a] dark:text-[#5cc490] font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Sinxronlanmoqda...
                  </span>
                ) : syncState === 'offline' ? (
                  <span className="inline-flex items-center gap-1 text-[#b58428] dark:text-[#d4a64a] font-medium">
                    <CloudOff className="w-3 h-3" />
                    Oflayn (lokal)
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
                  className="inline-flex items-center gap-1 text-[#b58428] dark:text-[#d4a64a] hover:underline font-medium"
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#d4a64a]/15 text-[#9c6e1b] dark:text-[#e4bb67] border border-[#d4a64a]/30 text-xs font-bold"
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>{streakCount}</span>
            </div>
          )}

          {user && (
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 p-1 pr-2 rounded-full bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] hover:border-[#d4a64a]/50 transition-colors"
              title={user.email || 'Google hisobi'}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profil"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#d4a64a] text-[#0f1218] text-xs font-black flex items-center justify-center">
                  {(user.email?.[0] || 'B').toUpperCase()}
                </div>
              )}
              <span className="hidden sm:inline text-xs font-medium max-w-[90px] truncate">
                {user.user_metadata?.full_name?.split(' ')[0] || 'Ritsar'}
              </span>
            </button>
          )}

          <button
            onClick={onToggleTheme}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] text-[#454a54] dark:text-[#c7c5bd] hover:border-[#d4a64a]/50 transition-colors"
            aria-label={theme === 'dark' ? 'Kunduzgi Washi rejim' : 'Tungi Gotham rejim'}
            title={theme === 'dark' ? 'Kunduzgi Washi rejim' : 'Tungi Gotham rejim'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onOpenSettings}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] text-[#454a54] dark:text-[#c7c5bd] hover:border-[#d4a64a]/50 transition-colors"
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
