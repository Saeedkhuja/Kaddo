import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Lightbulb,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import {
  REAL_JAPANESE_PROVERBS,
  REAL_JAPAN_FACTS,
} from '../lib/japaneseKnowledge';
import {
  fetchNhkNews,
  formatJapaneseNewsDate,
  NHK_CATEGORIES,
  NhkCategory,
  NhkNewsItem,
} from '../lib/nhkNews';
import { createUuid } from '../lib/storage';
import { Card } from '../types';

interface JapanExploreHubProps {
  cards: Card[];
  onSpeak: (text: string) => Promise<void>;
  onAddCard: (card: Card) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
}

type HubTab = 'news' | 'proverbs' | 'facts';

function highlightKnownWords(text: string, knownWords: string[]) {
  const clean = knownWords
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    .sort((a, b) => b.length - a.length)
    .slice(0, 60);

  if (clean.length === 0) return text;
  const escaped = clean.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = text.split(regex);
  const set = new Set(clean);

  return parts.map((part, idx) =>
    set.has(part) ? (
      <mark
        key={idx}
        className="px-1 rounded bg-[#d4a64a]/22 text-[#8f6314] dark:text-[#f0cb7d] font-bold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function JapanExploreHub({
  cards,
  onSpeak,
  onAddCard,
  onNotify,
}: JapanExploreHubProps) {
  const [hubTab, setHubTab] = useState<HubTab>('news');

  // NHK Real News state
  const [nhkCategory, setNhkCategory] = useState<NhkCategory>('0');
  const [newsItems, setNewsItems] = useState<NhkNewsItem[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [speakingNewsId, setSpeakingNewsId] = useState<string | null>(null);

  // Proverbs & Facts indices (seeded by day of month so every day starts fresh)
  const [proverbIdx, setProverbIdx] = useState(
    () => new Date().getDate() % REAL_JAPANESE_PROVERBS.length
  );
  const [factIdx, setFactIdx] = useState(
    () => new Date().getDate() % REAL_JAPAN_FACTS.length
  );

  const knownKanjiList = useMemo(() => cards.map((c) => c.kanji), [cards]);
  const existingSet = useMemo(() => new Set(cards.map((c) => c.kanji.trim())), [cards]);

  const loadNews = useCallback(async (cat: NhkCategory) => {
    setIsLoadingNews(true);
    setNewsError(null);
    try {
      const items = await fetchNhkNews(cat);
      setNewsItems(items);
    } catch (err) {
      setNewsError(
        err instanceof Error ? err.message : 'NHK yangiliklarini yuklab bo‘lmadi.'
      );
    } finally {
      setIsLoadingNews(false);
    }
  }, []);

  useEffect(() => {
    if (hubTab === 'news' && newsItems.length === 0 && !isLoadingNews) {
      void loadNews(nhkCategory);
    }
  }, [hubTab, nhkCategory, newsItems.length, isLoadingNews, loadNews]);

  const currentProverb = REAL_JAPANESE_PROVERBS[proverbIdx];
  const currentFact = REAL_JAPAN_FACTS[factIdx];
  const isProverbSaved = existingSet.has(currentProverb.kanji);

  const handleSaveProverbAsCard = () => {
    if (isProverbSaved) {
      onNotify('info', 'Bu maqol lug‘atingizda allaqachon bor.');
      return;
    }
    const now = new Date().toISOString();
    const card: Card = {
      id: createUuid(),
      kanji: currentProverb.kanji,
      reading: currentProverb.reading,
      meaning: currentProverb.meaningUz,
      mnemonic: `So‘zma-so‘z: «${currentProverb.literalUz}»`,
      note: currentProverb.uzbekEquivalent
        ? `O‘zbekcha muqobili: ${currentProverb.uzbekEquivalent}`
        : 'Haqiqiy yapon xalq maqoli (ことわざ)',
      compounds: [],
      deck: 'Maqollar',
      status: 'new',
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      nextReview: now,
      lastReviewed: null,
      createdAt: now,
      updatedAt: now,
    };
    onAddCard(card);
    onNotify('success', `«${currentProverb.kanji}» Maqollar bo‘limiga qo‘shildi!`);
  };

  return (
    <section className="bat-card rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] p-4 sm:p-5 space-y-4">
      {/* Header + 3 Tabs */}
      <div className="space-y-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-[#b58428] dark:text-[#d4a64a]" />
            Haqiqiy Yaponiya: Yangiliklar, Maqollar & Ma’lumotlar
          </h2>
          <p className="text-xs text-[#6c707a] dark:text-[#8f96a4] mt-0.5">
            Sun’iy matn emas — jonli NHK xabarlari, haqiqiy yapon maqollari va foydali faktlar.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#efeae0] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836]">
          <button
            type="button"
            onClick={() => setHubTab('news')}
            className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              hubTab === 'news'
                ? 'bg-[#faf8f3] dark:bg-[#1d222e] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
                : 'text-[#6c707a] dark:text-[#8f96a4]'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">NHK Yangiliklar</span>
          </button>
          <button
            type="button"
            onClick={() => setHubTab('proverbs')}
            className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              hubTab === 'proverbs'
                ? 'bg-[#faf8f3] dark:bg-[#1d222e] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
                : 'text-[#6c707a] dark:text-[#8f96a4]'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Maqollar</span>
          </button>
          <button
            type="button"
            onClick={() => setHubTab('facts')}
            className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              hubTab === 'facts'
                ? 'bg-[#faf8f3] dark:bg-[#1d222e] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
                : 'text-[#6c707a] dark:text-[#8f96a4]'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ma’lumotlar</span>
          </button>
        </div>
      </div>

      {/* TAB 1: LIVE NHK NEWS */}
      {hubTab === 'news' && (
        <div className="space-y-3 animate-pop-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {NHK_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setNhkCategory(cat.id);
                    void loadNews(cat.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition-colors ${
                    nhkCategory === cat.id
                      ? 'bg-[#d4a64a] border-[#d4a64a] text-[#0f1218] font-bold'
                      : 'bg-[#f3efe6] dark:bg-[#11151d] border-[#e2dccf] dark:border-[#222836] text-[#6c707a] dark:text-[#8f96a4]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadNews(nhkCategory)}
              disabled={isLoadingNews}
              className="shrink-0 w-8 h-8 rounded-xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] flex items-center justify-center text-[#6c707a] hover:text-[#d4a64a]"
              title="Yangiliklarni yangilash"
              aria-label="Yangiliklarni yangilash"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingNews ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {isLoadingNews ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-[#6c707a] dark:text-[#8f96a4]">
              <Loader2 className="w-5 h-5 animate-spin text-[#d4a64a]" />
              <span>NHK rasmiy tasmasidan yangiliklar olinmoqda...</span>
            </div>
          ) : newsError ? (
            <div className="p-4 rounded-2xl bg-[#c5584e]/10 border border-[#c5584e]/30 text-xs text-[#b5483e] dark:text-[#e58a81] flex items-center justify-between gap-2">
              <span>{newsError}</span>
              <button
                type="button"
                onClick={() => void loadNews(nhkCategory)}
                className="px-3 py-1.5 rounded-lg bg-[#c5584e] text-white font-bold shrink-0"
              >
                Qayta yuklash
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {newsItems.map((item) => (
                <article
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-jp font-bold text-sm sm:text-base leading-snug">
                      {highlightKnownWords(item.title, knownKanjiList)}
                    </h3>
                    <button
                      type="button"
                      onClick={async () => {
                        setSpeakingNewsId(item.id);
                        try {
                          await onSpeak(`${item.title}。${item.description}`);
                        } finally {
                          setSpeakingNewsId(null);
                        }
                      }}
                      className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                        speakingNewsId === item.id
                          ? 'bg-[#d4a64a] text-[#0f1218]'
                          : 'bg-[#efeae0] dark:bg-[#1d222e] text-[#6c707a] dark:text-[#9ca3af] hover:text-[#d4a64a]'
                      }`}
                      title="O‘qib eshittirish"
                      aria-label="O‘qib eshittirish"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {item.description && (
                    <p className="font-jp text-xs sm:text-sm text-[#4a4e57] dark:text-[#b9bcc4] leading-relaxed">
                      {highlightKnownWords(item.description, knownKanjiList)}
                    </p>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-[#7c808a] pt-0.5">
                    <span>NHKニュース • {formatJapaneseNewsDate(item.pubDate)}</span>
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#9c6e1b] dark:text-[#e4bb67] hover:underline font-semibold"
                    >
                      To‘liq o‘qish
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REAL JAPANESE PROVERBS */}
      {hubTab === 'proverbs' && (
        <div className="animate-pop-in space-y-3">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] space-y-3">
            <div className="flex items-start justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#d4a64a]/16 text-[#9c6e1b] dark:text-[#e4bb67]">
                ことわざ • Yapon xalq maqoli ({proverbIdx + 1}/{REAL_JAPANESE_PROVERBS.length})
              </span>
              <button
                type="button"
                onClick={() => void onSpeak(currentProverb.kanji)}
                className="px-3 py-1.5 rounded-xl bg-[#d4a64a]/15 hover:bg-[#d4a64a]/25 text-[#9c6e1b] dark:text-[#e4bb67] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Eshitish
              </button>
            </div>

            <div>
              <div className="font-jp font-black text-2xl sm:text-3xl tracking-tight leading-snug">
                {currentProverb.kanji}
              </div>
              <div className="font-jp text-sm font-medium text-[#b58428] dark:text-[#e4bb67] mt-1">
                {currentProverb.reading}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#e2dccf] dark:border-[#222836] text-xs sm:text-sm">
              <div>
                <span className="font-bold text-[#5a5e67] dark:text-[#9ca3af]">
                  So‘zma-so‘z:{' '}
                </span>
                <span>«{currentProverb.literalUz}»</span>
              </div>
              <div>
                <span className="font-bold text-[#2f855a] dark:text-[#68c798]">
                  Ma’nosi:{' '}
                </span>
                <span className="leading-relaxed">{currentProverb.meaningUz}</span>
              </div>
              {currentProverb.uzbekEquivalent && (
                <div className="p-2.5 rounded-xl bg-[#d4a64a]/10 border border-[#d4a64a]/25 text-xs">
                  <strong className="text-[#9c6e1b] dark:text-[#e4bb67]">
                    O‘zbekcha muqobili:
                  </strong>{' '}
                  «{currentProverb.uzbekEquivalent}»
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setProverbIdx(
                      (i) => (i - 1 + REAL_JAPANESE_PROVERBS.length) % REAL_JAPANESE_PROVERBS.length
                    )
                  }
                  className="p-2 rounded-xl bg-[#efeae0] dark:bg-[#1d222e] hover:border-[#d4a64a]/40 border border-transparent"
                  aria-label="Oldingi maqol"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProverbIdx((i) => (i + 1) % REAL_JAPANESE_PROVERBS.length)
                  }
                  className="px-3 py-2 rounded-xl bg-[#efeae0] dark:bg-[#1d222e] text-xs font-bold inline-flex items-center gap-1"
                >
                  Keyingisi
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveProverbAsCard}
                disabled={isProverbSaved}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  isProverbSaved
                    ? 'bg-[#3b9b6d]/14 text-[#2b7d56] dark:text-[#68c798]'
                    : 'bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                {isProverbSaved ? 'Lug‘atda bor ✓' : 'Lug‘atga qo‘shish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: USEFUL REAL FACTS ABOUT JAPAN & JAPANESE */}
      {hubTab === 'facts' && (
        <div className="animate-pop-in space-y-3">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#5a6ad4]/14 text-[#4655b8] dark:text-[#98a4f2]">
                {currentFact.category} • {factIdx + 1}/{REAL_JAPAN_FACTS.length}
              </span>

              {currentFact.japaneseTerm && (
                <button
                  type="button"
                  onClick={() => void onSpeak(currentFact.japaneseTerm || '')}
                  className="px-2.5 py-1 rounded-xl bg-[#d4a64a]/14 text-[#9c6e1b] dark:text-[#e4bb67] text-xs font-bold inline-flex items-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Eshitish
                </button>
              )}
            </div>

            <h3 className="text-sm sm:text-base font-extrabold leading-snug">
              {currentFact.titleUz}
            </h3>

            {currentFact.japaneseTerm && (
              <div className="font-jp px-3 py-2 rounded-xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#222836] text-xs sm:text-sm font-bold text-[#b58428] dark:text-[#e4bb67]">
                {currentFact.japaneseTerm}
              </div>
            )}

            <p className="text-xs sm:text-sm text-[#454a54] dark:text-[#c7c5bd] leading-relaxed">
              {currentFact.bodyUz}
            </p>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() =>
                  setFactIdx(
                    (i) => (i - 1 + REAL_JAPAN_FACTS.length) % REAL_JAPAN_FACTS.length
                  )
                }
                className="px-3 py-2 rounded-xl bg-[#efeae0] dark:bg-[#1d222e] text-xs font-bold inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Oldingi
              </button>
              <button
                type="button"
                onClick={() => setFactIdx((i) => (i + 1) % REAL_JAPAN_FACTS.length)}
                className="px-3.5 py-2 rounded-xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] text-xs font-extrabold inline-flex items-center gap-1"
              >
                Keyingi ma’lumot
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
