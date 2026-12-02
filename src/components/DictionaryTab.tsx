import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { Card, CardStatus } from '../types';
import { EditCardModal } from './EditCardModal';
import { EmptyState } from './EmptyState';

interface DictionaryTabProps {
  cards: Card[];
  onSpeak: (text: string) => Promise<void>;
  onUpdateCard: (card: Card) => void;
  onResetCard: (cardId: string) => void;
  onDeleteCard: (cardId: string) => void;
  onResetAllProgress: () => void;
  onGoAdd: () => void;
  onOpenSettings: () => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
  humorEnabled: boolean;
}

const STATUS_TABS: { id: 'all' | CardStatus; label: string }[] = [
  { id: 'all', label: 'Barchasi' },
  { id: 'new', label: 'Yangi' },
  { id: 'learning', label: 'O‘rganilmoqda' },
  { id: 'mastered', label: 'Yodlangan' },
];

export function DictionaryTab({
  cards,
  onSpeak,
  onUpdateCard,
  onResetCard,
  onDeleteCard,
  onResetAllProgress,
  onGoAdd,
  onOpenSettings,
  hasGoogleUser,
  onGoogleSignIn,
  humorEnabled,
}: DictionaryTabProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CardStatus>('all');
  const [deckFilter, setDeckFilter] = useState<string>('Barchasi');
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const decks = useMemo(() => {
    const unique = Array.from(new Set(cards.map((c) => c.deck || 'Umumiy'))).sort();
    return ['Barchasi', ...unique];
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (deckFilter !== 'Barchasi' && (c.deck || 'Umumiy') !== deckFilter) return false;
      if (!q) return true;
      return (
        c.kanji.toLowerCase().includes(q) ||
        c.reading.toLowerCase().includes(q) ||
        c.meaning.toLowerCase().includes(q) ||
        c.mnemonic.toLowerCase().includes(q)
      );
    });
  }, [cards, query, statusFilter, deckFilter]);

  if (cards.length === 0) {
    return (
      <EmptyState
        onGoAdd={onGoAdd}
        onOpenSettings={onOpenSettings}
        hasGoogleUser={hasGoogleUser}
        onGoogleSignIn={onGoogleSignIn}
        humorEnabled={humorEnabled}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Search Box */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Kanji, hiragana, ma’nosi yoki mnemonika bo‘yicha qidirish..."
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-rose-500 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={deckFilter}
            onChange={(e) => setDeckFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold focus:outline-none"
          >
            {decks.map((d) => (
              <option key={d} value={d}>
                Bo‘lim: {d}
              </option>
            ))}
          </select>

          <button
            onClick={() => setConfirmResetAll(true)}
            className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold whitespace-nowrap"
          >
            Natijalarni nollash
          </button>
        </div>
      </div>

      {/* Cards List */}
      <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
        Topildi: <strong>{filteredCards.length}</strong> ta so‘z
      </div>

      {filteredCards.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Qidiruv bo‘yicha hech narsa topilmadi 🤷‍♂️
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCards.map((card) => {
            const badgeColor =
              card.status === 'mastered'
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : card.status === 'learning'
                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300';

            const statusLabel =
              card.status === 'mastered'
                ? 'Yodlangan'
                : card.status === 'learning'
                ? 'O‘rganilmoqda'
                : 'Yangi';

            return (
              <div
                key={card.id}
                className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-jp font-black text-xl text-slate-900 dark:text-white">
                      {card.kanji}
                    </span>
                    {card.reading && (
                      <span className="font-jp text-sm font-medium text-rose-500 dark:text-rose-400">
                        {card.reading}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}`}>
                      {statusLabel}
                    </span>
                    <span className="text-[11px] text-slate-400">• {card.deck}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                    {card.meaning}
                  </div>
                  {card.mnemonic && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                      🧠 {card.mnemonic}
                    </p>
                  )}
                </div>

                {/* Row Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => void onSpeak(card.kanji || card.reading)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center transition-colors"
                    title="Talaffuzni eshitish"
                    aria-label="Talaffuzni eshitish"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setEditingCard(card)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-500/15 hover:text-sky-500 flex items-center justify-center transition-colors"
                    title="Tahrirlash"
                    aria-label="Tahrirlash"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onResetCard(card.id)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/15 hover:text-amber-500 flex items-center justify-center transition-colors"
                    title="Yangi holatiga qaytarish"
                    aria-label="Yangi holatiga qaytarish"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDeleteCard(card.id)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center transition-colors"
                    title="O‘chirish"
                    aria-label="O‘chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editingCard && (
        <EditCardModal
          card={editingCard}
          onSave={(updated) => {
            onUpdateCard(updated);
            setEditingCard(null);
          }}
          onClose={() => setEditingCard(null)}
        />
      )}

      {/* Confirm Reset All Modal */}
      {confirmResetAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="animate-pop-in w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg mb-1.5">Barcha natijalarni nollash?</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-5">
              So‘zlaringiz o‘chib ketmaydi, lekin barcha intervallar va takrorlash tarixi
              «Yangi» holatiga qaytariladi.
            </p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setConfirmResetAll(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold text-sm"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  onResetAllProgress();
                  setConfirmResetAll(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-semibold text-sm"
              >
                Ha, nolga tushir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
