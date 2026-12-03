import { Award, BookOpen, Compass, PlusCircle } from 'lucide-react';
import { ActiveTab } from '../types';

interface BottomNavProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  dueCount: number;
  totalCount: number;
}

export function BottomNav({ activeTab, onChangeTab, dueCount, totalCount }: BottomNavProps) {
  const tabs: {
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
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe zen-glass bg-[#F6F4EE]/90 dark:bg-[#0E1311]/90 border-t border-black/[0.08] dark:border-white/[0.08]">
      <div className="max-w-lg mx-auto px-2 h-16 grid grid-cols-4 gap-1 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-all active:scale-95 ${
                isActive
                  ? 'text-[#2F6F4E] dark:text-[#52B788] font-semibold'
                  : 'text-[#5E675D] dark:text-[#95A399] hover:text-[#1E241E] dark:hover:text-[#EDF1EC]'
              }`}
            >
              <div
                className={`relative px-3.5 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/18' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.badge !== undefined && (
                  <span
                    className={`tabular-nums absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      tab.id === 'path'
                        ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311]'
                        : 'bg-black/10 dark:bg-white/15 text-[#1E241E] dark:text-[#EDF1EC]'
                    }`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] leading-none tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
