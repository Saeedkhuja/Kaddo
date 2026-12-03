import { User } from '@supabase/supabase-js';
import {
  Award,
  BookOpen,
  Cloud,
  CloudOff,
  Compass,
  Flame,
  Loader2,
  Moon,
  PlusCircle,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { ActiveTab, SyncState } from '../types';
import { ZenEmblem } from './ZenEmblem';

interface HeaderProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  dueCount: number;
  totalCount: number;
  user: User | null;
  syncState: SyncState;
  syncError: string | null;
  onRetrySync: () => void;
  streakCount: number;
  totalXp: number;
  levelNumber: number;
  onSignIn: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenSettings,
  activeTab,
  onChangeTab,
  dueCount,
  totalCount,
  user,
  syncState,
  syncError,
  onRetrySync,
  streakCount,
  totalXp,
  levelNumber,
  onSignIn,
}: HeaderProps) {
  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }[] = [
    { id: 'path', label: 'Yo‘l', icon: Compass, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'dictionary', label: 'Lug‘at', icon: BookOpen, badge: totalCount > 0 ? totalCount : undefined },
    { id: 'add', label: 'Qo‘shish', icon: PlusCircle },
    { id: 'achievements', label: 'Yutuqlar', icon: Award },
  ];

  return (
    <header className="sticky top-0 z-30 pt-safe zen-glass bg-[#F6F4EE]/85 dark:bg-[#0E1311]/85 border-b border-black/[0.07] dark:border-white/[0.08]">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2.5">
        {/* Left: KotoZen Brand + Sync */}
        <button
          type="button"
          onClick={() => onChangeTab('path')}
          className="flex items-center gap-2.5 min-w-0 text-left group"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2F6F4E] to-[#1B4332] border border-white/15 flex items-center justify-center text-[#EDF1EC] shadow-sm shrink-0">
            <ZenEmblem className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm sm:text-[15px] font-bold tracking-tight truncate group-hover:text-[#2F6F4E] dark:group-hover:text-[#52B788] transition-colors">
                KotoZen
              </h1>
              <span className="hidden sm:inline font-jp text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.07] text-[#5E675D] dark:text-[#95A399]">
                言禅
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#5E675D] dark:text-[#95A399]">
              {user ? (
                syncState === 'syncing' ? (
                  <span className="inline-flex items-center gap-1 text-[#2F6F4E] dark:text-[#52B788] font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Sinxronlanmoqda
                  </span>
                ) : syncState === 'offline' ? (
                  <span className="inline-flex items-center gap-1 text-[#C87A2B] dark:text-[#E0A458] font-medium">
                    <CloudOff className="w-3 h-3" />
                    Oflayn
                  </span>
                ) : syncState === 'error' ? (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onRetrySync();
                    }}
                    title={syncError || 'Qayta sinxronlash'}
                    className="inline-flex items-center gap-1 text-[#c93b32] dark:text-[#ff6b6b] hover:underline font-medium cursor-pointer"
                  >
                    <CloudOff className="w-3 h-3" />
                    Qayta urinish
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#2F6F4E] dark:text-[#52B788] font-medium">
                    <Cloud className="w-3 h-3" />
                    Bulutda
                  </span>
                )
              ) : (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onSignIn();
                  }}
                  className="inline-flex items-center gap-1 text-[#2F6F4E] dark:text-[#52B788] hover:underline font-medium cursor-pointer"
                >
                  <CloudOff className="w-3 h-3" />
                  Bulutga ulash
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Center: Desktop Segmented Zen Nav */}
        <nav
          aria-label="Asosiy navigatsiya"
          className="hidden md:flex items-center p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.07]"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                  isActive
                    ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#1E241E] dark:text-[#EDF1EC] shadow-sm'
                    : 'text-[#5E675D] dark:text-[#95A399] hover:text-[#1E241E] dark:hover:text-[#EDF1EC]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    isActive ? 'text-[#2F6F4E] dark:text-[#52B788]' : ''
                  }`}
                />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`tabular-nums px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none ${
                      item.id === 'path'
                        ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/20 text-[#2F6F4E] dark:text-[#52B788]'
                        : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#5E675D] dark:text-[#B8C4BC]'
                    }`}
                  >
                    {item.badge > 999 ? '999+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: XP + Streak + Profile + Theme + Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTab('achievements')}
            title="Daraja va XP"
            className="tabular-nums inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] border border-[#2F6F4E]/20 dark:border-[#52B788]/25 text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <Sparkles className="w-3 h-3" />
            <span>L{levelNumber}</span>
            <span className="hidden sm:inline opacity-75">• {totalXp} XP</span>
          </button>

          {streakCount > 0 && (
            <div
              title="Kunlik seriya (Streak)"
              className="tabular-nums inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#C87A2B]/14 dark:bg-[#E0A458]/16 text-[#A35E17] dark:text-[#E0A458] border border-[#C87A2B]/25 dark:border-[#E0A458]/25 text-xs font-bold"
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>{streakCount}</span>
            </div>
          )}

          {user && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="hidden sm:flex items-center gap-1.5 p-1 pr-2 rounded-full bg-[#FFFDF9] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#2F6F4E]/40 dark:hover:border-[#52B788]/40 transition-colors"
              title={user.email || 'Google hisobi'}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profil"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold flex items-center justify-center">
                  {(user.email?.[0] || 'K').toUpperCase()}
                </div>
              )}
              <span className="text-xs font-medium max-w-[78px] truncate">
                {user.user_metadata?.full_name?.split(' ')[0] || 'Profil'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center bg-[#FFFDF9] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-[#3B423B] dark:text-[#C5D1C8] hover:border-[#2F6F4E]/40 dark:hover:border-[#52B788]/40 transition-colors"
            aria-label={theme === 'dark' ? 'Yorug‘ rejim' : 'Tungi rejim'}
            title={theme === 'dark' ? 'Yorug‘ rejim' : 'Tungi rejim'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center bg-[#FFFDF9] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-[#3B423B] dark:text-[#C5D1C8] hover:border-[#2F6F4E]/40 dark:hover:border-[#52B788]/40 transition-colors"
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
