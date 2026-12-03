import { BookOpen, LayoutGrid, PlusCircle } from 'lucide-react';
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
    icon: typeof LayoutGrid;
    badge?: number;
  }[] = [
    { id: 'study', label: 'Bosh sahifa', icon: LayoutGrid, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'dictionary', label: 'Lug‘at', icon: BookOpen, badge: totalCount > 0 ? totalCount : undefined },
    { id: 'add', label: 'Qo‘shish', icon: PlusCircle },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe mac-glass bg-[#f2f2f7]/85 dark:bg-[#14161d]/85 border-t border-black/8 dark:border-white/10">
      <div className="max-w-lg mx-auto px-2 h-16 grid grid-cols-3 gap-1 items-center">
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
                  ? 'text-[#007aff] dark:text-[#0a84ff] font-semibold'
                  : 'text-[#6e6e73] dark:text-[#8e8e93] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
              }`}
            >
              <div
                className={`relative px-4 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-[#007aff]/12 dark:bg-[#0a84ff]/16' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.badge !== undefined && (
                  <span
                    className={`tabular-nums absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      tab.id === 'study'
                        ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                        : 'bg-black/10 dark:bg-white/15 text-[#1d1d1f] dark:text-[#f5f5f7]'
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
