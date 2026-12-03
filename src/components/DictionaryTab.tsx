import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  Loader2,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { auditAndFixCardsWithGemini, CancelledError } from '../lib/gemini';
import { formatIntervalUz } from '../lib/sm2';
import { getCardExamples } from '../lib/storage';
import { Card, CardStatus, UserSettings } from '../types';
import { CopyButton } from './CopyButton';
import { EditCardModal } from './EditCardModal';
import { EmptyState } from './EmptyState';

interface DictionaryTabProps {
  cards: Card[];
  settings: UserSettings;
  onSpeak: (text: string) => Promise<void>;
  onUpdateCard: (card: Card) => void;
  onBulkUpdateCards: (updated: Card[]) => void;
  onResetCard: (cardId: string) => void;
  onDeleteCard: (cardId: string) => void;
  onDeleteCards?: (cardIds: string[]) => void;
  onResetAllProgress: () => void;
  onQuickAddPack: (cards: Card[], title: string) => void;
  onGoAdd: () => void;
  onOpenSettings: () => void;
  onModelResolved: (model: string) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
}

const STATUS_TABS: { id: 'all' | CardStatus; label: string }[] = [
  { id: 'all', label: 'Barchasi' },
  { id: 'new', label: 'Yangi' },
  { id: 'learning', label: 'O‘rganilmoqda' },
  { id: 'mastered', label: 'Uzoq muddat (14+ kun)' },
];

type SortBy = 'newest' | 'kanji' | 'due';

export function DictionaryTab({
  cards,
  settings,
  onSpeak,
  onUpdateCard,
  onBulkUpdateCards,
  onResetCard,
  onDeleteCard,
  onDeleteCards,
  onResetAllProgress,
  onQuickAddPack,
  onGoAdd,
  onOpenSettings,
  onModelResolved,
  onNotify,
  hasGoogleUser,
  onGoogleSignIn,
}: DictionaryTabProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CardStatus>('all');
  const [deckFilter, setDeckFilter] = useState<string>('Barchasi');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [isAuditing, setIsAuditing] = useState(false);
  const [auditProgress, setAuditProgress] = useState({ done: 0, total: 0 });
  const auditAbortRef = useRef<AbortController | null>(null);

  const decks = useMemo(() => {
    const unique = Array.from(new Set(cards.map((c) => c.deck || 'Umumiy'))).sort();
    return ['Barchasi', ...unique];
  }, [cards]);

  const effectiveDeckFilter = decks.includes(deckFilter) ? deckFilter : 'Barchasi';

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = cards.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (effectiveDeckFilter !== 'Barchasi' && (c.deck || 'Umumiy') !== effectiveDeckFilter)
        return false;
      if (!q) return true;
      const examplesText = getCardExamples(c)
        .map((e) => `${e.ja} ${e.uz}`)
        .join(' ')
        .toLowerCase();
      return (
        c.kanji.toLowerCase().includes(q) ||
        c.reading.toLowerCase().includes(q) ||
        c.meaning.toLowerCase().includes(q) ||
        c.mnemonic.toLowerCase().includes(q) ||
        examplesText.includes(q)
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
  }, [cards, query, statusFilter, effectiveDeckFilter, sortBy]);

  const cardsWithoutNaturalExamples = useMemo(
    () => filteredCards.filter((c) => getCardExamples(c).length === 0),
    [filteredCards]
  );

  const handleRunAudit = async (onlyMissingExamples: boolean) => {
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Avval Sozlamalarda Gemini API kalitini kiriting.');
      onOpenSettings();
      return;
    }

    const targets = onlyMissingExamples ? cardsWithoutNaturalExamples : filteredCards;
    if (targets.length === 0) {
      onNotify('info', 'Tekshirish uchun karta topilmadi.');
      return;
    }

    const controller = new AbortController();
    auditAbortRef.current = controller;
    setIsAuditing(true);
    setAuditProgress({ done: 0, total: targets.length });

    try {
      const fixedAll = await auditAndFixCardsWithGemini(
        targets,
        settings.geminiApiKey,
        settings.geminiModel,
        (batch) => onBulkUpdateCards(batch),
        (done, total) => setAuditProgress({ done, total }),
        controller.signal,
        onModelResolved
      );
      onNotify('success', `${fixedAll.length} ta karta AI tomonidan tekshirildi va yangilandi!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI auditda xatolik.';
      onNotify(err instanceof CancelledError ? 'info' : 'error', msg);
    } finally {
      auditAbortRef.current = null;
      setIsAuditing(false);
    }
  };

  if (cards.length === 0) {
    return (
      <EmptyState
        onGoAdd={onGoAdd}
        onOpenSettings={onOpenSettings}
        onQuickAddPack={onQuickAddPack}
        hasGoogleUser={hasGoogleUser}
        onGoogleSignIn={onGoogleSignIn}
        humorEnabled={settings.humorEnabled}
      />
    );
  }

  return (
    <div className="space-y-4 animate-pop-in">
      {/* Search Box */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#5E675D] dark:text-[#95A399] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Kanji, kana, ma’nosi yoki gap bo‘yicha qidirish..."
          className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311]'
                  : 'bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] text-[#5E675D] dark:text-[#95A399]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={effectiveDeckFilter}
            onChange={(e) => setDeckFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] text-xs font-semibold focus:outline-none"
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
            className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] text-xs font-semibold focus:outline-none"
          >
            <option value="newest">Saralash: Eng yangi</option>
            <option value="due">Saralash: Navbatdagilar</option>
            <option value="kanji">Saralash: Alifbo</option>
          </select>

          <div className="flex items-center gap-1.5 ml-auto flex-wrap">
            {cardsWithoutNaturalExamples.length > 0 && !isAuditing && (
              <button
                type="button"
                onClick={() => void handleRunAudit(true)}
                className="px-3 py-1.5 rounded-xl bg-[#C87A2B]/14 hover:bg-[#C87A2B]/22 text-[#925413] dark:text-[#E0A458] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tabiiy gap qo‘shish ({cardsWithoutNaturalExamples.length})
              </button>
            )}

            {!isAuditing && filteredCards.length > 0 && (
              <button
                type="button"
                onClick={() => void handleRunAudit(false)}
                className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] hover:border-[#2F6F4E]/45 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
                AI Tekshiruv
              </button>
            )}

            {!isAuditing && filteredCards.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (isSelecting) {
                    setIsSelecting(false);
                    setSelectedIds(new Set());
                  } else {
                    setIsSelecting(true);
                  }
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                  isSelecting
                    ? 'bg-[#2F6F4E]/14 border-[#2F6F4E]/40 text-[#2F6F4E] dark:text-[#52B788]'
                    : 'bg-[#FFFDF9] dark:bg-[#161D1A] border-black/[0.08] dark:border-white/[0.09] hover:border-[#2F6F4E]/40'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {isSelecting ? 'Bekor qilish' : 'Tanlash'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              className="px-3 py-1.5 rounded-xl bg-[#c93b32]/12 hover:bg-[#c93b32]/20 text-[#a1261e] dark:text-[#ff7a70] text-xs font-semibold whitespace-nowrap"
            >
              Nollash
            </button>
          </div>
        </div>
      </div>

      {/* Multi-select Bulk Delete Bar */}
      {isSelecting && (
        <div className="p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-[#2F6F4E]/35 flex flex-wrap items-center justify-between gap-2 shadow-sm animate-pop-in">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                const visibleIds = filteredCards.map((c) => c.id);
                const allSelected =
                  visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
                if (allSelected) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(visibleIds));
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#EDE9DF] dark:bg-white/[0.08] font-semibold"
            >
              {filteredCards.length > 0 && filteredCards.every((c) => selectedIds.has(c.id))
                ? 'Tanlovni tozalash'
                : `Barchasini tanlash (${filteredCards.length})`}
            </button>
            <span className="font-semibold text-[#5E675D] dark:text-[#95A399] tabular-nums">
              Tanlandi:{' '}
              <strong className="text-[#1E241E] dark:text-white">{selectedIds.size}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => setConfirmBulkDelete(true)}
              className="px-3 py-1.5 rounded-xl bg-[#c93b32] hover:bg-[#b23028] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              O‘chirish ({selectedIds.size})
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSelecting(false);
                setSelectedIds(new Set());
              }}
              className="w-7 h-7 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] flex items-center justify-center"
              aria-label="Yopish"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Audit Progress */}
      {isAuditing && (
        <div className="p-3.5 rounded-2xl bg-[#2F6F4E]/10 dark:bg-[#52B788]/12 border border-[#2F6F4E]/25 flex items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2F6F4E] dark:text-[#52B788]" />
                AI kartalarni tekshirib yangilamoqda...
              </span>
              <span className="tabular-nums">
                {auditProgress.done} / {auditProgress.total}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#2F6F4E] dark:bg-[#52B788] transition-all"
                style={{
                  width: `${
                    auditProgress.total > 0
                      ? Math.max(8, Math.round((auditProgress.done / auditProgress.total) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => auditAbortRef.current?.abort()}
            className="px-3 py-1.5 rounded-xl bg-black/8 dark:bg-white/10 text-xs font-semibold inline-flex items-center gap-1"
          >
            <Square className="w-3 h-3 fill-current" />
            To‘xtatish
          </button>
        </div>
      )}

      {/* Cards Count */}
      <div className="text-xs text-[#5E675D] dark:text-[#95A399] px-1 tabular-nums">
        Topildi: <strong>{filteredCards.length}</strong> ta so‘z
      </div>

      {filteredCards.length === 0 ? (
        <div className="zen-card rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-8 text-center text-sm text-[#5E675D] dark:text-[#95A399]">
          Qidiruv bo‘yicha hech narsa topilmadi
        </div>
      ) : (
        <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.07] overflow-hidden">
          {filteredCards.map((card) => {
            const isExpanded = expandedId === card.id;
            const examples = getCardExamples(card);

            const badgeColor =
              card.status === 'mastered'
                ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/16 text-[#23543A] dark:text-[#52B788]'
                : card.status === 'learning'
                  ? 'bg-[#C87A2B]/14 dark:bg-[#E0A458]/16 text-[#925413] dark:text-[#E0A458]'
                  : 'bg-black/[0.05] dark:bg-white/[0.08] text-[#5E675D] dark:text-[#95A399]';

            const statusLabel =
              card.status === 'mastered'
                ? `Uzoq muddat (${formatIntervalUz(card.interval)})`
                : card.status === 'learning'
                  ? `O‘rganilmoqda (${formatIntervalUz(card.interval)})`
                  : 'Yangi';

            return (
              <div
                key={card.id}
                className="transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
              >
                <div
                  onClick={() => {
                    if (isSelecting) {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(card.id)) next.delete(card.id);
                        else next.add(card.id);
                        return next;
                      });
                      return;
                    }
                    const sel = window.getSelection()?.toString();
                    if (sel && sel.length > 0) return;
                    setExpandedId(isExpanded ? null : card.id);
                  }}
                  className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer"
                >
                  {isSelecting && (
                    <input
                      type="checkbox"
                      checked={selectedIds.has(card.id)}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(card.id)) next.delete(card.id);
                          else next.add(card.id);
                          return next;
                        });
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-4 h-4 accent-[#2F6F4E] dark:accent-[#52B788] shrink-0 rounded cursor-pointer"
                      aria-label={`${card.kanji} tanlash`}
                    />
                  )}
                  <div className="min-w-0 flex-1 select-text">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-jp font-bold text-xl">{card.kanji}</span>
                      {card.reading && (
                        <span className="font-jp text-sm font-medium text-[#2F6F4E] dark:text-[#52B788]">
                          {card.reading}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}`}>
                        {statusLabel}
                      </span>
                      <span className="text-[11px] text-[#5E675D] dark:text-[#95A399]">
                        • {card.deck}
                      </span>
                    </div>
                    <div className="text-sm font-medium mt-0.5 truncate">{card.meaning}</div>
                  </div>

                  {/* Row Actions */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <CopyButton
                      text={`${card.kanji}${card.reading ? ` (${card.reading})` : ''} — ${card.meaning}`}
                      title="So‘zni nusxalash"
                      iconOnly
                    />
                    <button
                      type="button"
                      onClick={() => void onSpeak(card.kanji || card.reading)}
                      className="w-7 h-7 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:text-[#2F6F4E] dark:hover:text-[#52B788] flex items-center justify-center transition-colors"
                      title="Talaffuzni eshitish"
                      aria-label="Talaffuzni eshitish"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCard(card)}
                      className="w-7 h-7 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:text-[#2F6F4E] dark:hover:text-[#52B788] flex items-center justify-center transition-colors"
                      title="Tahrirlash"
                      aria-label="Tahrirlash"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetCard(card.id)}
                      className="w-7 h-7 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:text-[#C87A2B] flex items-center justify-center transition-colors"
                      title="Yangi holatiga qaytarish"
                      aria-label="Yangi holatiga qaytarish"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCard(card.id)}
                      className="w-7 h-7 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:text-[#c93b32] flex items-center justify-center transition-colors"
                      title="O‘chirish"
                      aria-label="O‘chirish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : card.id)}
                      className="w-6 h-7 flex items-center justify-center text-[#5E675D] dark:text-[#95A399]"
                      aria-label="Batafsil"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-black/[0.05] dark:border-white/[0.05] space-y-2.5 text-xs sm:text-sm select-text animate-pop-in">
                    <div className="flex flex-wrap gap-1.5">
                      <CopyButton text={card.kanji} label={`Kanji: ${card.kanji}`} />
                      {card.reading && (
                        <CopyButton text={card.reading} label={`Kana: ${card.reading}`} />
                      )}
                      <CopyButton text={card.meaning} label="Tarjima" />
                    </div>

                    {card.mnemonic && (
                      <div className="p-3 rounded-xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
                        <span className="font-semibold text-[#C87A2B] dark:text-[#E0A458]">
                          Mnemonika:{' '}
                        </span>
                        <span>{card.mnemonic}</span>
                      </div>
                    )}

                    {card.note && (
                      <div className="p-3 rounded-xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
                        <span className="font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                          Izoh:{' '}
                        </span>
                        <span>{card.note}</span>
                      </div>
                    )}

                    {examples.length > 0 ? (
                      <div className="space-y-2">
                        {examples.map((ex, i) => (
                          <div
                            key={i}
                            className="p-3 rounded-xl bg-[#2F6F4E]/[0.07] dark:bg-[#52B788]/[0.09] border border-[#2F6F4E]/15 flex items-start justify-between gap-2"
                          >
                            <div className="space-y-0.5 flex-1">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                                <MessageSquareText className="w-3.5 h-3.5" />
                                Tabiiy gap
                              </div>
                              <p className="font-jp font-semibold text-sm">{ex.ja}</p>
                              {ex.reading && (
                                <p className="font-jp text-xs text-[#5E675D] dark:text-[#95A399]">
                                  {ex.reading}
                                </p>
                              )}
                              {ex.uz && (
                                <p className="text-xs text-[#23543A] dark:text-[#8CD4AE] font-medium pt-0.5">
                                  {ex.uz}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <CopyButton text={`${ex.ja}\n${ex.reading}\n${ex.uz}`} iconOnly />
                              <button
                                type="button"
                                onClick={() => void onSpeak(ex.ja)}
                                className="w-7 h-7 rounded-lg bg-black/[0.04] dark:bg-white/[0.08] flex items-center justify-center hover:text-[#2F6F4E] dark:hover:text-[#52B788]"
                                title="Gapni eshitish"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingCard(card)}
                        className="text-xs font-semibold text-[#2F6F4E] dark:text-[#52B788] hover:underline inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Bu karta uchun tabiiy gap va AI tekshiruv qo‘shish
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
          settings={settings}
          onSave={(updated) => {
            onUpdateCard(updated);
            setEditingCard(null);
          }}
          onNotify={onNotify}
          onModelResolved={onModelResolved}
          onClose={() => setEditingCard(null)}
        />
      )}

      {/* Confirm Bulk Delete Modal */}
      {confirmBulkDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 zen-glass p-4"
          onClick={() => setConfirmBulkDelete(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop-in w-full max-w-sm rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/10 dark:border-white/12 p-6 shadow-2xl"
          >
            <div className="w-11 h-11 rounded-xl bg-[#c93b32]/15 text-[#c93b32] flex items-center justify-center mb-4">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-lg mb-1.5">{selectedIds.size} ta kartani o‘chirish?</h3>
            <p className="text-sm text-[#5E675D] dark:text-[#95A399] mb-5">
              Tanlangan kartalar mahalliy xotiradan va bulutdan butunlay o‘chiriladi.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="flex-1 py-2.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.1] font-semibold text-sm"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={() => {
                  const idsToDelete = Array.from(selectedIds);
                  if (onDeleteCards) {
                    onDeleteCards(idsToDelete);
                  } else {
                    idsToDelete.forEach((id) => onDeleteCard(id));
                  }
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

      {/* Confirm Reset All Modal */}
      {confirmResetAll && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 zen-glass p-4"
          onClick={() => setConfirmResetAll(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop-in w-full max-w-sm rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/10 dark:border-white/12 p-6 shadow-2xl"
          >
            <div className="w-11 h-11 rounded-xl bg-[#c93b32]/15 text-[#c93b32] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg mb-1.5">Barcha natijalarni nollash?</h3>
            <p className="text-sm text-[#5E675D] dark:text-[#95A399] mb-5">
              So‘zlar saqlanib qoladi, lekin barcha intervallar «Yangi» holatiga qaytariladi.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="flex-1 py-2.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.1] font-semibold text-sm"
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
