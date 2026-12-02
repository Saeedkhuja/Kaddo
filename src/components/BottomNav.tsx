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
    { id: 'add', label: '+ So‘z qo‘shish', icon: PlusCircle },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 pb-safe bg-[#faf8f3]/92 dark:bg-[#141821]/92 backdrop-blur-xl border-t border-[#e2dccf] dark:border-[#222836]">
      <div className="max-w-3xl mx-auto px-2 h-16 grid grid-cols-3 gap-1 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onChangeTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-all active:scale-95 ${
                isActive
                  ? 'text-[#a37620] dark:text-[#e4bb67] font-semibold'
                  : 'text-[#6c707a] dark:text-[#8b929e] hover:text-[#22252c] dark:hover:text-[#e5e3dc]'
              }`}
            >
              <div
                className={`relative px-4 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-[#d4a64a]/16 dark:bg-[#d4a64a]/16' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.badge !== undefined && (
                  <span
                    className={`absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      tab.id === 'study'
                        ? 'bg-[#d4a64a] text-[#0f1218]'
                        : 'bg-[#e6e0d4] dark:bg-[#262c3a] text-[#454a54] dark:text-[#d5d3cc]'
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
