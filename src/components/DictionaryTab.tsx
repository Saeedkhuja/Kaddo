import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { formatIntervalUz } from '../lib/sm2';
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

type SortBy = 'newest' | 'kanji' | 'due';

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
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const decks = useMemo(() => {
    const unique = Array.from(new Set(cards.map((c) => c.deck || 'Umumiy'))).sort();
    return ['Barchasi', ...unique];
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = cards.filter((c) => {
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

    if (sortBy === 'kanji') {
      return [...list].sort((a, b) => a.kanji.localeCompare(b.kanji, 'ja'));
    }
    if (sortBy === 'due') {
      return [...list].sort(
        (a, b) => new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime()
      );
    }
    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [cards, query, statusFilter, deckFilter, sortBy]);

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
        <Search className="w-4 h-4 text-[#8b8f98] absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Kanji, hiragana, ma’nosi yoki mnemonika bo‘yicha qidirish..."
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#d4a64a] text-[#0f1218] font-bold'
                  : 'bg-[#faf8f3] dark:bg-[#171b24] border border-[#e4ded2] dark:border-[#262c3a] text-[#5a5e67] dark:text-[#a8aeb8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={deckFilter}
            onChange={(e) => setDeckFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-xs font-semibold focus:outline-none"
          >
            {decks.map((d) => (
              <option key={d} value={d}>
                Bo‘lim: {d}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="px-3 py-1.5 rounded-xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-xs font-semibold focus:outline-none"
          >
            <option value="newest">Saralash: Eng yangi</option>
            <option value="due">Saralash: Navbatdagilar</option>
            <option value="kanji">Saralash: Alifbo</option>
          </select>

          <button
            onClick={() => setConfirmResetAll(true)}
            className="ml-auto px-3 py-1.5 rounded-xl bg-[#c5584e]/12 hover:bg-[#c5584e]/20 text-[#b5483e] dark:text-[#e58a81] text-xs font-semibold whitespace-nowrap"
          >
            Natijalarni nollash
          </button>
        </div>
      </div>

      {/* Cards List */}
      <div className="text-xs text-[#6c707a] dark:text-[#959ca8] px-1">
        Topildi: <strong>{filteredCards.length}</strong> ta so‘z (batafsil ko‘rish uchun kartani
        bosing)
      </div>

      {filteredCards.length === 0 ? (
        <div className="rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] p-8 text-center text-sm text-[#6c707a] dark:text-[#959ca8]">
          Qidiruv bo‘yicha hech narsa topilmadi 🤷‍♂️
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCards.map((card) => {
            const isExpanded = expandedId === card.id;
            const badgeColor =
              card.status === 'mastered'
                ? 'bg-[#3b9b6d]/14 text-[#2b7d56] dark:text-[#68c798]'
                : card.status === 'learning'
                ? 'bg-[#d4943a]/14 text-[#a9701e] dark:text-[#e3af60]'
                : 'bg-[#ebe5d8] dark:bg-[#242934] text-[#5a5e67] dark:text-[#a8aeb8]';

            const statusLabel =
              card.status === 'mastered'
                ? `Yodlangan (${formatIntervalUz(card.interval)})`
                : card.status === 'learning'
                ? `O‘rganilmoqda (${formatIntervalUz(card.interval)})`
                : 'Yangi';

            return (
              <div
                key={card.id}
                className="rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] hover:border-[#c5584e]/40 transition-colors overflow-hidden"
              >
                <div
                  onClick={() => setExpandedId(isExpanded ? null : card.id)}
                  className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-jp font-black text-xl">{card.kanji}</span>
                      {card.reading && (
                        <span className="font-jp text-sm font-medium text-[#c5584e] dark:text-[#e28279]">
                          {card.reading}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}`}>
                        {statusLabel}
                      </span>
                      <span className="text-[11px] text-[#8b8f98]">• {card.deck}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#363a43] dark:text-[#dcdad2] mt-0.5 truncate">
                      {card.meaning}
                    </div>
                    {!isExpanded && card.mnemonic && (
                      <p className="text-xs text-[#6c707a] dark:text-[#959ca8] mt-1 line-clamp-1">
                        🧠 {card.mnemonic}
                      </p>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => void onSpeak(card.kanji || card.reading)}
                      className="w-9 h-9 rounded-xl bg-[#efeae0] dark:bg-[#242934] hover:text-[#c5584e] flex items-center justify-center transition-colors"
                      title="Talaffuzni eshitish"
                      aria-label="Talaffuzni eshitish"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setEditingCard(card)}
                      className="w-9 h-9 rounded-xl bg-[#efeae0] dark:bg-[#242934] hover:text-[#5a6ad4] flex items-center justify-center transition-colors"
                      title="Tahrirlash"
                      aria-label="Tahrirlash"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onResetCard(card.id)}
                      className="w-9 h-9 rounded-xl bg-[#efeae0] dark:bg-[#242934] hover:text-[#d4943a] flex items-center justify-center transition-colors"
                      title="Yangi holatiga qaytarish"
                      aria-label="Yangi holatiga qaytarish"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDeleteCard(card.id)}
                      className="w-9 h-9 rounded-xl bg-[#efeae0] dark:bg-[#242934] hover:text-[#c5584e] flex items-center justify-center transition-colors"
                      title="O‘chirish"
                      aria-label="O‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : card.id)}
                      className="w-7 h-9 flex items-center justify-center text-[#8b8f98]"
                      aria-label="Batafsil"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-[#e4ded2] dark:border-[#262c38] space-y-2.5 text-xs sm:text-sm animate-pop-in">
                    {card.mnemonic && (
                      <div className="p-3 rounded-xl bg-[#d4943a]/10 border border-[#d4943a]/20">
                        <span className="font-bold text-[#9c671a] dark:text-[#e3af60]">
                          🧠 Mnemonika:{' '}
                        </span>
                        <span>{card.mnemonic}</span>
                      </div>
                    )}
                    {card.note && (
                      <div className="p-3 rounded-xl bg-[#5a6ad4]/10 border border-[#5a6ad4]/20">
                        <span className="font-bold text-[#4250a8] dark:text-[#98a4f2]">
                          💡 Izoh:{' '}
                        </span>
                        <span>{card.note}</span>
                      </div>
                    )}
                    {card.compounds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {card.compounds.map((comp, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => void onSpeak(comp.split('(')[0].trim())}
                            className="font-jp px-2.5 py-1 rounded-lg bg-[#efeae0] dark:bg-[#242934] text-xs hover:border-[#c5584e]/40 border border-transparent"
                          >
                            🔗 {comp}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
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
          <div className="animate-pop-in w-full max-w-sm rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#2a303d] p-6 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#c5584e]/15 text-[#c5584e] dark:text-[#e28279] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg mb-1.5">Barcha natijalarni nollash?</h3>
            <p className="text-sm text-[#5a5e67] dark:text-[#9ca3af] mb-5">
              So‘zlaringiz o‘chib ketmaydi, lekin barcha intervallar va takrorlash tarixi
              «Yangi» holatiga qaytariladi.
            </p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setConfirmResetAll(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#efeae0] dark:bg-[#242934] font-semibold text-sm"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  onResetAllProgress();
                  setConfirmResetAll(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#c5584e] hover:bg-[#b54c42] text-[#faf8f3] font-semibold text-sm"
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
