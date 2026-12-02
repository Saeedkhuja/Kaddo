import { BookOpen, GraduationCap, PlusCircle } from 'lucide-react';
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
    icon: typeof GraduationCap;
    badge?: number;
  }[] = [
    { id: 'study', label: 'Mashq', icon: GraduationCap, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'dictionary', label: 'Lug‘at', icon: BookOpen, badge: totalCount > 0 ? totalCount : undefined },
    { id: 'add', label: '+ So‘z qo‘shish', icon: PlusCircle },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 pb-safe bg-white/90 dark:bg-[#0d1322]/92 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80">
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
                  ? 'text-rose-500 dark:text-rose-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div
                className={`relative px-4 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-rose-500/12 dark:bg-rose-500/15' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.badge !== undefined && (
                  <span
                    className={`absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      tab.id === 'study'
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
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
