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
            ? 'bg-[#361d1f]/95 border-[#c5584e]/45 text-[#fbe8e6]'
            : toast.type === 'success'
            ? 'bg-[#1a3329]/95 border-[#3b9b6d]/45 text-[#e2f7ec]'
            : toast.type === 'humor'
            ? 'bg-[#21253a]/95 border-[#6774d8]/45 text-[#e8ebfc]'
            : 'bg-[#1f242e]/95 border-[#343b4a] text-[#e6e4dd]';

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
            className={`pointer-events-auto animate-pop-in flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl border backdrop-blur-md shadow-xl text-sm ${styles}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              onClick={() => onDismiss(toast.id)}
              className="opacity-65 hover:opacity-100 p-0.5"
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
