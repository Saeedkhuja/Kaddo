import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  Folder,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { getUniqueDecks, parseKanjiMnemonics } from '../lib/mnemonic';
import { formatIntervalUz, isCardDue } from '../lib/sm2';
import { getCardIzoh } from '../lib/storage';
import { Card } from '../types';
import { CopyButton } from './CopyButton';
import { EditCardModal } from './EditCardModal';
import { MnemonicDisplay } from './MnemonicDisplay';

type StatusFilter = 'all' | 'new' | 'learned';
type SortMode = 'newest' | 'due' | 'alpha';

interface DictionaryTabProps {
  cards: Card[];
  onSpeak: (text: string) => void;
  onUpdateCard: (card: Card) => void;
  onDeleteCard: (id: string) => void;
  onDeleteCards: (ids: string[]) => void;
  onResetCardProgress: (id: string) => void;
  onResetAllProgress: () => void;
  onGoToAdd: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DictionaryTab({
  cards,
  onSpeak,
  onUpdateCard,
  onDeleteCard,
  onDeleteCards,
  onResetCardProgress,
  onResetAllProgress,
  onGoToAdd,
  onNotify,
}: DictionaryTabProps) {
  const [query, setQuery] = useState('');
  const [deckFilter, setDeckFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const decks = useMemo(() => getUniqueDecks(cards), [cards]);

  const deckCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cards) {
      const d = (c.deck || 'Asosiy').trim() || 'Asosiy';
      map.set(d, (map.get(d) || 0) + 1);
    }
    return map;
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = cards.filter((card) => {
      const cardDeck = (card.deck || 'Asosiy').trim() || 'Asosiy';
      if (deckFilter !== 'ALL' && cardDeck !== deckFilter) return false;
      if (statusFilter === 'new' && card.status !== 'new') return false;
      if (statusFilter === 'learned' && card.status === 'new') return false;
      if (!q) return true;
      return (
        card.kanji.toLowerCase().includes(q) ||
        card.reading.toLowerCase().includes(q) ||
        card.meaning.toLowerCase().includes(q) ||
        cardDeck.toLowerCase().includes(q) ||
        (card.note && card.note.toLowerCase().includes(q)) ||
        (card.mnemonic && card.mnemonic.toLowerCase().includes(q)) ||
        getCardIzoh(card).toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'due') {
        const aDue =
          a.status === 'new' ? Infinity : new Date(a.nextReview).getTime() || 0;
        const bDue =
          b.status === 'new' ? Infinity : new Date(b.nextReview).getTime() || 0;
        return aDue - bDue;
      }
      if (sortMode === 'alpha') {
        return a.kanji.localeCompare(b.kanji);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [cards, deckFilter, query, statusFilter, sortMode]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (cards.length === 0) {
    return (
      <div className="app-card rounded-3xl p-8 text-center max-w-md mx-auto">
        <h2 className="text-lg font-bold mb-1.5">Kartalar ro‘yxati bo‘sh</h2>
        <p className="text-sm text-[#5F676B] dark:text-[#8B9498] mb-5">
          Birinchi kanjingizni qo‘shing va bu yerda boshqaring.
        </p>
        <button
          type="button"
          onClick={onGoToAdd}
          className="px-5 py-2.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] font-semibold text-sm inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Karta qo‘shish
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Controls */}
      <div className="app-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5F676B] dark:text-[#8B9498] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kanji, kana, tarjima, deck yoki mnemonika..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.08] text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F676B] dark:text-[#8B9498]"
                aria-label="Tozalash"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="px-3 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium"
            >
              <option value="newest">Yangi avval</option>
              <option value="due">Takrorlash navbati</option>
              <option value="alpha">Alifbo</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setIsSelecting((s) => !s);
                setSelectedIds(new Set());
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                isSelecting
                  ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 border-[#2F6F4E]/30 dark:border-[#52B788]/30 text-[#2F6F4E] dark:text-[#52B788]'
                  : 'bg-[#F5F6F7] dark:bg-[#101213] border-black/[0.08] dark:border-white/[0.08] text-[#5F676B] dark:text-[#8B9498]'
              }`}
            >
              {isSelecting ? 'Bekor' : 'Tanlash'}
            </button>
          </div>
        </div>

        {/* Deck Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Folder className="w-3.5 h-3.5 text-[#5F676B] dark:text-[#8B9498] shrink-0" />
          <button
            type="button"
            onClick={() => setDeckFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 transition-colors ${
              deckFilter === 'ALL'
                ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617]'
                : 'bg-black/[0.04] dark:bg-[#101213] text-[#5F676B] dark:text-[#8B9498]'
            }`}
          >
            Barcha deck ({cards.length})
          </button>
          {decks.map((d) => {
            const count = deckCounts.get(d) || 0;
            if (count === 0 && d !== deckFilter) return null;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDeckFilter(d)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                  deckFilter === d
                    ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617]'
                    : 'bg-black/[0.04] dark:bg-[#101213] text-[#5F676B] dark:text-[#8B9498]'
                }`}
              >
                {d} ({count})
              </button>
            );
          })}
        </div>

        {/* Status Filters + Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Hammasi (${filteredCards.length})` },
                { id: 'new', label: 'Yangi' },
                { id: 'learned', label: 'O‘rganilgan' },
              ] as { id: StatusFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === f.id
                    ? 'bg-black/[0.09] dark:bg-white/[0.12] text-[#141617] dark:text-[#EEF1F2]'
                    : 'bg-black/[0.04] dark:bg-[#101213] text-[#5F676B] dark:text-[#8B9498]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setConfirmResetAll(true)}
            className="text-xs font-medium text-[#5F676B] dark:text-[#8B9498] hover:text-[#c93b32] inline-flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Natijalarni nollash
          </button>
        </div>

        {/* Bulk action bar */}
        {isSelecting && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.size === filteredCards.length
                      ? new Set()
                      : new Set(filteredCards.map((c) => c.id))
                  )
                }
                className="font-semibold text-[#2F6F4E] dark:text-[#52B788] hover:underline"
              >
                {selectedIds.size === filteredCards.length
                  ? 'Tanlovni yechish'
                  : `Barchasini tanlash (${filteredCards.length})`}
              </button>
              <span className="text-[#5F676B] dark:text-[#8B9498]">
                {selectedIds.size} ta tanlandi
              </span>
            </div>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(true)}
                className="px-3 py-1.5 rounded-lg bg-[#c93b32] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                O‘chirish ({selectedIds.size})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cards List */}
      {filteredCards.length === 0 ? (
        <div className="app-card rounded-2xl p-8 text-center text-sm text-[#5F676B] dark:text-[#8B9498]">
          So‘rov bo‘yicha kartalar topilmadi.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCards.map((card) => {
            const expanded = expandedId === card.id;
            const due = isCardDue(card);
            const selected = selectedIds.has(card.id);
            const cardDeck = (card.deck || 'Asosiy').trim() || 'Asosiy';
            const kanjiPartCount = parseKanjiMnemonics(card.note).length;
            const cardIzoh = getCardIzoh(card);

            return (
              <div
                key={card.id}
                className={`app-card rounded-2xl overflow-hidden transition-colors ${
                  selected ? 'ring-2 ring-[#2F6F4E] dark:ring-[#52B788]' : ''
                }`}
              >
                <div
                  onClick={() => {
                    if (isSelecting) {
                      toggleSelect(card.id);
                    } else {
                      setExpandedId(expanded ? null : card.id);
                    }
                  }}
                  className="p-4 flex items-center gap-3 cursor-pointer"
                >
                  {isSelecting && (
                    <span className="text-[#2F6F4E] dark:text-[#52B788] shrink-0">
                      {selected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                    </span>
                  )}

                  <div className="min-w-0 flex-1 flex items-center gap-3.5">
                    <div className="min-w-[56px] px-2.5 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07] text-center shrink-0">
                      <span className="font-jp font-bold text-xl leading-none block">
                        {card.kanji}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#141617] dark:text-[#EEF1F2] truncate">
                          {card.meaning}
                        </span>
                        {card.reading && (
                          <span className="font-jp text-xs text-[#2F6F4E] dark:text-[#52B788] bg-[#2F6F4E]/10 dark:bg-[#52B788]/12 px-2 py-0.5 rounded-md">
                            {card.reading}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-[11px] text-[#5F676B] dark:text-[#8B9498] flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07] font-medium">
                          {cardDeck}
                        </span>
                        <span>
                          {card.status === 'new'
                            ? 'Yangi'
                            : due
                            ? 'Takrorlash kerak'
                            : formatIntervalUz(card.interval)}
                        </span>
                        {kanjiPartCount > 0 && (
                          <span className="opacity-80">
                            • Kanji mnem. ({kanjiPartCount})
                          </span>
                        )}
                        {card.mnemonic && <span className="opacity-80">• Uzb mnem. bor</span>}
                        {cardIzoh && <span className="opacity-80">• Izoh bor</span>}
                      </div>
                    </div>
                  </div>

                  {!isSelecting && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSpeak(card.reading || card.kanji)}
                        className="w-8 h-8 rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F676B] dark:text-[#8B9498] hover:text-[#2F6F4E] dark:hover:text-[#52B788]"
                        title="Eshitish"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCard(card)}
                        className="w-8 h-8 rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]"
                        title="Tahrirlash"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCard(card.id)}
                        className="w-8 h-8 rounded-lg hover:bg-[#c93b32]/12 flex items-center justify-center text-[#5F676B] dark:text-[#8B9498] hover:text-[#c93b32]"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : card.id)}
                        className="w-7 h-8 flex items-center justify-center text-[#5F676B] dark:text-[#8B9498]"
                        aria-label="Batafsil"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  )}
                </div>

                {expanded && !isSelecting && (
                  <div className="px-4 pb-4 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CopyButton text={card.kanji} label={`Kanji: ${card.kanji}`} />
                        {card.reading && (
                          <CopyButton text={card.reading} label={`Kana: ${card.reading}`} />
                        )}
                        <CopyButton text={card.meaning} label="Tarjima" />
                      </div>

                      {card.status !== 'new' && (
                        <button
                          type="button"
                          onClick={() => onResetCardProgress(card.id)}
                          className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2] inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Yangi holatga qaytarish
                        </button>
                      )}
                    </div>

                    <MnemonicDisplay
                      kanjiNote={card.note}
                      uzbMnemonic={card.mnemonic}
                      izoh={cardIzoh}
                    />

                    {!card.note && !card.mnemonic && !cardIzoh && (
                      <button
                        type="button"
                        onClick={() => setEditingCard(card)}
                        className="text-xs font-medium text-[#2F6F4E] dark:text-[#52B788] hover:underline"
                      >
                        Mnemonika qo‘shish
                      </button>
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
          existingDecks={decks}
          onSave={(updated) => {
            onUpdateCard(updated);
            setEditingCard(null);
          }}
          onNotify={onNotify}
          onClose={() => setEditingCard(null)}
        />
      )}

      {/* Confirm Bulk Delete */}
      {confirmBulkDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 app-glass p-4"
          onClick={() => setConfirmBulkDelete(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop-in w-full max-w-sm rounded-3xl bg-white dark:bg-[#1B1E20] border border-black/10 dark:border-white/10 p-6 shadow-2xl"
          >
            <div className="w-10 h-10 rounded-xl bg-[#c93b32]/15 text-[#c93b32] flex items-center justify-center mb-3">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base mb-1">{selectedIds.size} ta kartani o‘chirish?</h3>
            <p className="text-xs text-[#5F676B] dark:text-[#8B9498] mb-5">
              Tanlangan kartalar mahalliy xotiradan va bulutdan o‘chiriladi.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="flex-1 py-2.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.09] font-semibold text-sm"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCards(Array.from(selectedIds));
                  setSelectedIds(new Set());
                  setIsSelecting(false);
                  setConfirmBulkDelete(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#c93b32] hover:bg-[#b23028] text-white font-semibold text-sm"
              >
                Ha, o‘chirish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Reset All */}
      {confirmResetAll && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 app-glass p-4"
          onClick={() => setConfirmResetAll(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop-in w-full max-w-sm rounded-3xl bg-white dark:bg-[#1B1E20] border border-black/10 dark:border-white/10 p-6 shadow-2xl"
          >
            <div className="w-10 h-10 rounded-xl bg-[#c93b32]/15 text-[#c93b32] flex items-center justify-center mb-3">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base mb-1">Barcha natijalarni nollash?</h3>
            <p className="text-xs text-[#5F676B] dark:text-[#8B9498] mb-5">
              Kartalar saqlanib qoladi, lekin test natijalari «Yangi» holatiga qaytadi.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="flex-1 py-2.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.09] font-semibold text-sm"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllProgress();
                  setConfirmResetAll(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#c93b32] hover:bg-[#b23028] text-white font-semibold text-sm"
              >
                Ha, nollash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
