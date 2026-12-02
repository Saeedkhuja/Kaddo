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
            ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
            : toast.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
            : toast.type === 'humor'
            ? 'bg-indigo-950/95 border-indigo-400/40 text-indigo-100'
            : 'bg-slate-900/95 border-slate-700 text-slate-100';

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
              className="opacity-60 hover:opacity-100 p-0.5"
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
