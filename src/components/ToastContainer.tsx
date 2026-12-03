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
            ? 'bg-white/95 dark:bg-[#23191b]/95 border-[#ff453a]/35 text-[#b51d14] dark:text-[#ffd6d3]'
            : toast.type === 'success'
            ? 'bg-white/95 dark:bg-[#17231c]/95 border-[#30d158]/35 text-[#176b2c] dark:text-[#d2f7db]'
            : toast.type === 'humor'
            ? 'bg-white/95 dark:bg-[#1b1d28]/95 border-[#5e5ce6]/35 text-[#3634a3] dark:text-[#e1e0ff]'
            : 'bg-white/95 dark:bg-[#1c1f27]/95 border-black/10 dark:border-white/12 text-[#1d1d1f] dark:text-[#f5f5f7]';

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
            className={`pointer-events-auto animate-pop-in mac-glass flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl border shadow-lg text-sm ${styles}`}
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
