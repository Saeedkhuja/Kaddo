import { BookOpen, Play, Plus } from 'lucide-react';
import { ActiveTab } from '../types';

interface BottomNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  dueCount: number;
  totalCards: number;
}

export function BottomNav({
  activeTab,
  onTabChange,
  dueCount,
  totalCards,
}: BottomNavProps) {
  const items: { id: ActiveTab; label: string; icon: typeof Play; badge?: number }[] = [
    { id: 'test', label: 'Test', icon: Play, badge: dueCount > 0 ? dueCount : undefined },
    {
      id: 'dictionary',
      label: 'Kartalar',
      icon: BookOpen,
      badge: totalCards > 0 ? totalCards : undefined,
    },
    { id: 'add', label: 'Qo‘shish', icon: Plus },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 app-glass bg-[#F5F6F7]/92 dark:bg-[#141617]/94 border-t border-black/[0.08] dark:border-white/[0.08] pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-3 h-16 max-w-md mx-auto px-2">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#2F6F4E] dark:text-[#52B788] font-semibold'
                  : 'text-[#5F676B] dark:text-[#8B9498]'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-3 px-1.5 py-0.5 text-[10px] leading-none font-bold rounded-full bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617]">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px]">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
