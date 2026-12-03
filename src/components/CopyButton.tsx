import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '../lib/clipboard';

interface CopyButtonProps {
  text: string;
  label?: string;
  title?: string;
  className?: string;
  iconOnly?: boolean;
  onCopied?: () => void;
}

export function CopyButton({
  text,
  label,
  title = 'Nusxalash',
  className = '',
  iconOnly = false,
  onCopied,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      title={copied ? 'Nusxalandi!' : title}
      aria-label={title}
      className={`inline-flex items-center justify-center gap-1 rounded-lg transition-all active:scale-95 ${
        copied
          ? 'text-[#2F6F4E] dark:text-[#52B788] bg-[#2F6F4E]/15 dark:bg-[#52B788]/18'
          : 'text-[#5E675D] dark:text-[#95A399] hover:text-[#2F6F4E] dark:hover:text-[#52B788] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12]'
      } ${iconOnly ? 'w-7 h-7' : 'px-2 py-1 text-[11px] font-medium'} ${className}`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {!iconOnly && <span>{copied ? 'Nusxalandi' : label || 'Nusxa'}</span>}
    </button>
  );
}
