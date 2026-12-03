import { User } from '@supabase/supabase-js';
import {
  BookOpen,
  Cloud,
  CloudOff,
  Flame,
  LayoutGrid,
  Loader2,
  Moon,
  PlusCircle,
  Settings,
  Sun,
} from 'lucide-react';
import { ActiveTab, SyncState } from '../types';
import { NightKnightEmblem } from './KnightIcon';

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
  onSignIn,
}: HeaderProps) {
  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }[] = [
    { id: 'study', label: 'Bosh sahifa', icon: LayoutGrid, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'dictionary', label: 'Lug‘at', icon: BookOpen, badge: totalCount > 0 ? totalCount : undefined },
    { id: 'add', label: 'Qo‘shish', icon: PlusCircle },
  ];

  return (
    <header className="sticky top-0 z-30 pt-safe mac-glass bg-[#f2f2f7]/82 dark:bg-[#14161d]/82 border-b border-black/8 dark:border-white/8">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Left: macOS Chrome Dots (Desktop) + Night Knight Brand */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden lg:flex items-center gap-1.5 pr-1 shrink-0" aria-hidden="true">
            <span className="w-3 h-3 rounded-full bg-[#ff5f57] border border-black/10" />
            <span className="w-3 h-3 rounded-full bg-[#febc2e] border border-black/10" />
            <span className="w-3 h-3 rounded-full bg-[#28c840] border border-black/10" />
          </div>

          <button
            type="button"
            onClick={() => onChangeTab('study')}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <div className="w-9 h-9 rounded-[11px] bg-gradient-to-b from-[#1e2433] to-[#11141c] border border-white/12 flex items-center justify-center text-[#409cff] shadow-sm shrink-0">
              <NightKnightEmblem className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-[15px] font-bold tracking-tight truncate group-hover:text-[#007aff] dark:group-hover:text-[#409cff] transition-colors">
                Night Knight
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-[#6e6e73] dark:text-[#9898a6]">
                {user ? (
                  syncState === 'syncing' ? (
                    <span className="inline-flex items-center gap-1 text-[#007aff] dark:text-[#409cff] font-medium">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Sinxronlanmoqda
                    </span>
                  ) : syncState === 'offline' ? (
                    <span className="inline-flex items-center gap-1 text-[#c96a00] dark:text-[#ff9f0a] font-medium">
                      <CloudOff className="w-3 h-3" />
                      Oflayn
                    </span>
                  ) : syncState === 'error' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRetrySync();
                      }}
                      title={syncError || 'Qayta sinxronlash'}
                      className="inline-flex items-center gap-1 text-[#d70015] dark:text-[#ff453a] hover:underline font-medium"
                    >
                      <CloudOff className="w-3 h-3" />
                      Qayta urinish
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#248a3d] dark:text-[#30d158] font-medium">
                      <Cloud className="w-3 h-3" />
                      Bulutda
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSignIn();
                    }}
                    className="inline-flex items-center gap-1 text-[#007aff] dark:text-[#409cff] hover:underline font-medium"
                  >
                    <CloudOff className="w-3 h-3" />
                    Bulutga ulash
                  </button>
                )}
              </div>
            </div>
          </button>
        </div>

        {/* Center: Desktop macOS Segmented Navigation */}
        <nav
          aria-label="Asosiy navigatsiya"
          className="hidden md:flex items-center p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08]"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`px-3.5 py-1.5 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                  isActive
                    ? 'bg-white dark:bg-[#2a2e39] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
                    : 'text-[#6e6e73] dark:text-[#9898a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#007aff] dark:text-[#0a84ff]' : ''}`} />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`tabular-nums px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none ${
                      item.id === 'study'
                        ? 'bg-[#007aff]/12 dark:bg-[#0a84ff]/20 text-[#007aff] dark:text-[#409cff]'
                        : 'bg-black/[0.06] dark:bg-white/[0.1] text-[#6e6e73] dark:text-[#c7c7d1]'
                    }`}
                  >
                    {item.badge > 999 ? '999+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {streakCount > 0 && (
            <div
              title="Kunlik seriya (Streak)"
              className="tabular-nums inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ff9f0a]/14 text-[#b25000] dark:text-[#ff9f0a] border border-[#ff9f0a]/25 text-xs font-bold"
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>{streakCount}</span>
            </div>
          )}

          {user && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 p-1 pr-2 rounded-full bg-white/80 dark:bg-white/[0.06] border border-black/8 dark:border-white/10 hover:border-[#007aff]/40 dark:hover:border-[#0a84ff]/40 transition-colors"
              title={user.email || 'Google hisobi'}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profil"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#007aff] dark:bg-[#0a84ff] text-white text-xs font-bold flex items-center justify-center">
                  {(user.email?.[0] || 'N').toUpperCase()}
                </div>
              )}
              <span className="hidden sm:inline text-xs font-medium max-w-[90px] truncate">
                {user.user_metadata?.full_name?.split(' ')[0] || 'Profil'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/80 dark:bg-white/[0.06] border border-black/8 dark:border-white/10 text-[#3a3a3c] dark:text-[#d1d1d6] hover:border-[#007aff]/40 dark:hover:border-[#0a84ff]/40 transition-colors"
            aria-label={theme === 'dark' ? 'Yorug‘ rejim' : 'Tungi rejim'}
            title={theme === 'dark' ? 'Yorug‘ rejim' : 'Tungi rejim'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/80 dark:bg-white/[0.06] border border-black/8 dark:border-white/10 text-[#3a3a3c] dark:text-[#d1d1d6] hover:border-[#007aff]/40 dark:hover:border-[#0a84ff]/40 transition-colors"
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
