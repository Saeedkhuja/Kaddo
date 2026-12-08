import { User } from '@supabase/supabase-js';
import {
  BookOpen,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  Moon,
  Play,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import { ActiveTab, SyncState } from '../types';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  totalCards: number;
  dueCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  user: User | null;
  syncState: SyncState;
  onRetrySync: () => void;
  onOpenSettings: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  totalCards,
  dueCount,
  theme,
  onToggleTheme,
  user,
  syncState,
  onRetrySync,
  onOpenSettings,
}: HeaderProps) {
  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof Play;
    badge?: number;
  }[] = [
    {
      id: 'test',
      label: 'Test',
      icon: Play,
      badge: dueCount > 0 ? dueCount : undefined,
    },
    {
      id: 'dictionary',
      label: 'Kartalar',
      icon: BookOpen,
      badge: totalCards > 0 ? totalCards : undefined,
    },
    {
      id: 'add',
      label: 'Qo‘shish',
      icon: Plus,
    },
  ];

  const userAvatar = user?.user_metadata?.avatar_url as string | undefined;
  const userName =
    (user?.user_metadata?.full_name as string | undefined) || user?.email || 'Hisob';

  return (
    <header className="sticky top-0 z-30 app-glass bg-[#F5F6F7]/85 dark:bg-[#141617]/88 border-b border-black/[0.06] dark:border-white/[0.08]">
      <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        {/* Minimalist Brand */}
        <button
          type="button"
          onClick={() => onTabChange('test')}
          className="flex items-center gap-2.5 shrink-0 group text-left"
        >
          <div className="w-8 h-8 rounded-lg bg-[#141617] dark:bg-[#1B1E20] border border-black/10 dark:border-white/12 flex items-center justify-center text-[#EEF1F2] font-jp font-bold text-base shadow-sm">
            漢
          </div>
          <span className="font-semibold tracking-tight text-base text-[#141617] dark:text-[#EEF1F2]">
            Kanji
          </span>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-[#1B1E20] border border-black/[0.05] dark:border-white/[0.07]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-white dark:bg-[#262A2D] text-[#141617] dark:text-[#EEF1F2] shadow-sm'
                    : 'text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full leading-none ${
                      active
                        ? 'bg-[#2F6F4E]/15 text-[#2F6F4E] dark:bg-[#52B788]/18 dark:text-[#52B788]'
                        : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#5F676B] dark:text-[#8B9498]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {user && (
            <button
              type="button"
              onClick={syncState === 'error' ? onRetrySync : onOpenSettings}
              title={
                syncState === 'syncing'
                  ? 'Sinxronlanmoqda...'
                  : syncState === 'error'
                  ? 'Sinxronlash xatosi — qayta urinish'
                  : `${userName} — bulutga ulangan`
              }
              className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full border text-xs transition-all ${
                syncState === 'error'
                  ? 'bg-[#c93b32]/10 border-[#c93b32]/30 text-[#c93b32]'
                  : 'bg-black/[0.04] dark:bg-[#1B1E20] border-black/[0.06] dark:border-white/[0.08] text-[#5F676B] dark:text-[#8B9498]'
              }`}
            >
              {userAvatar ? (
                <img
                  src={userAvatar}
                  alt={userName}
                  className="w-5 h-5 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              )}
              {syncState === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2F6F4E] dark:text-[#52B788]" />
              ) : syncState === 'error' ? (
                <CloudOff className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Mavzuni almashtirish"
            className="w-9 h-9 rounded-xl bg-black/[0.04] dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2] transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Sozlamalar"
            className="w-9 h-9 rounded-xl bg-black/[0.04] dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2] transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
