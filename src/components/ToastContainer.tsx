import { AlertCircle, CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import { ToastItem } from '../types';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 right-3 left-3 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => {
        const styles =
          toast.type === 'error'
            ? 'bg-[#FFFDF9]/95 dark:bg-[#241616]/95 border-[#c93b32]/35 text-[#a1261e] dark:text-[#ffd6d3]'
            : toast.type === 'success'
            ? 'bg-[#FFFDF9]/95 dark:bg-[#15241C]/95 border-[#2F6F4E]/35 dark:border-[#52B788]/35 text-[#1E4F35] dark:text-[#D5F2E3]'
            : toast.type === 'humor'
            ? 'bg-[#FFFDF9]/95 dark:bg-[#221D14]/95 border-[#C87A2B]/35 dark:border-[#E0A458]/35 text-[#8A4F16] dark:text-[#F7DFBE]'
            : 'bg-[#FFFDF9]/95 dark:bg-[#161D1A]/95 border-black/10 dark:border-white/12 text-[#1E241E] dark:text-[#EDF1EC]';

        const Icon =
          toast.type === 'error'
            ? AlertCircle
            : toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'humor'
            ? Sparkles
            : Info;

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-pop-in zen-glass flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl border shadow-lg text-sm ${styles}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
            <p className="flex-1 leading-snug text-xs sm:text-sm font-medium">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="opacity-60 hover:opacity-100 p-0.5 rounded-lg"
              aria-label="Yopish"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
