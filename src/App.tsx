import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { AddWordsTab } from './components/AddWordsTab';
import { BottomNav } from './components/BottomNav';
import { DictionaryTab } from './components/DictionaryTab';
import { Header } from './components/Header';
import { SettingsModal } from './components/SettingsModal';
import { StudyTab } from './components/StudyTab';
import { ToastContainer } from './components/ToastContainer';
import { applySm2Review, isCardDue, markCardLearned } from './lib/sm2';
import {
  createUuid,
  getTodayDateString,
  loadCardsFallbackIdb,
  loadCardsSync,
  loadSettingsSync,
  mergeCards,
  normalizeCard,
  normalizeGeminiModel,
  requestPersistentStorage,
  saveCardsLocal,
  saveSettingsLocal,
  updateStreakOnReview,
} from './lib/storage';
import {
  deleteCloudCard,
  fetchCloudCards,
  fetchCloudSettings,
  getSupabaseClient,
  signInWithGoogle,
  signOutGoogle,
  upsertCloudCards,
  upsertCloudSettings,
} from './lib/supabase';
import { speakJapanese } from './lib/tts';
import { ActiveTab, Card, ReviewRating, SyncState, ToastItem, UserSettings } from './types';

export function App() {
  const [cards, setCards] = useState<Card[]>(() => loadCardsSync());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettingsSync());
  const [activeTab, setActiveTab] = useState<ActiveTab>('study');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const cardsRef = useRef<Card[]>(cards);
  const settingsRef = useRef<UserSettings>(settings);
  const syncInFlightRef = useRef(false);

  cardsRef.current = cards;
  settingsRef.current = settings;

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = createUuid();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply Night Knight Dark / Clean Light theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0c0e13' : '#f2f2f7');
    }
  }, [settings.theme]);

  // Surface OAuth redirect errors cleanly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errDesc = params.get('error_description') || hashParams.get('error_description');
    if (errDesc) {
      notify('error', `Kirish xatoligi: ${errDesc}`);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [notify]);

  // Request persistent storage & recover from IndexedDB if localStorage was cleared
  useEffect(() => {
    requestPersistentStorage();
    void loadCardsFallbackIdb().then((recovered) => {
      if (recovered.length > 0 && cardsRef.current.length === 0) {
        cardsRef.current = recovered;
        setCards(recovered);
      }
    });
  }, []);

  const formatSyncError = (err: unknown): string => {
    const raw =
      err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : 'Bulut bilan sinxronlab bo‘lmadi.';
    if (
      raw.includes('does not exist') ||
      raw.includes('schema cache') ||
      raw.includes('PGRST205') ||
      raw.includes('42P01')
    ) {
      return 'Supabase da jadvallar topilmadi! Supabase SQL Editor da supabase/schema.sql ni Run qiling.';
    }
    return `Bulut sinxronlash xatosi: ${raw}`;
  };

  const handleCloudSyncError = useCallback(
    (err: unknown, showToast = false) => {
      if (!navigator.onLine) {
        setSyncState('offline');
        return;
      }
      const msg = formatSyncError(err);
      setSyncState('error');
      setSyncError(msg);
      if (showToast) {
        notify('error', msg);
      }
    },
    [notify]
  );

  const syncWithCloud = useCallback(
    async (signedInUser: User) => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncState('syncing');
      setSyncError(null);
      try {
        const [cloudCards, cloudSettings] = await Promise.all([
          fetchCloudCards(signedInUser),
          fetchCloudSettings(signedInUser),
        ]);

        const localCards = cardsRef.current.length > 0 ? cardsRef.current : loadCardsSync();
        const merged = mergeCards(localCards, cloudCards);
        cardsRef.current = merged;
        setCards(merged);
        saveCardsLocal(merged);

        const cloudMap = new Map(cloudCards.map((c) => [c.id, c]));
        const toPush = merged.filter((c) => {
          const existing = cloudMap.get(c.id);
          if (!existing) return true;
          return new Date(c.updatedAt).getTime() > new Date(existing.updatedAt).getTime();
        });
        if (toPush.length > 0) {
          await upsertCloudCards(signedInUser, toPush);
        }

        const localSettings = settingsRef.current;
        if (cloudSettings) {
          const cloudTime = new Date(cloudSettings.updatedAt || 0).getTime();
          const localTime = new Date(localSettings.updatedAt || 0).getTime();
          const mergedSettings: UserSettings =
            cloudTime >= localTime
              ? {
                  ...localSettings,
                  ...cloudSettings,
                  geminiModel: normalizeGeminiModel(cloudSettings.geminiModel),
                  geminiApiKey: cloudSettings.geminiApiKey || localSettings.geminiApiKey,
                }
              : localSettings;
          settingsRef.current = mergedSettings;
          setSettings(mergedSettings);
          saveSettingsLocal(mergedSettings);
          if (localTime > cloudTime) {
            await upsertCloudSettings(signedInUser, mergedSettings);
          }
        } else {
          await upsertCloudSettings(signedInUser, localSettings);
        }

        setSyncState('synced');
      } catch (err) {
        handleCloudSyncError(err, true);
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [handleCloudSyncError]
  );

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    void client.auth.getSession().then(({ data }) => {
      const sessionUser = data.session?.user ?? null;
      setUser(sessionUser);
      if (sessionUser) {
        void syncWithCloud(sessionUser);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        void syncWithCloud(nextUser);
      } else {
        setSyncState('local');
        setSyncError(null);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [syncWithCloud]);

  const syncChangedCards = useCallback(
    (changedCards: Card[]) => {
      if (!user || changedCards.length === 0) return;
      setSyncState('syncing');
      upsertCloudCards(user, changedCards)
        .then(() => {
          setSyncState('synced');
          setSyncError(null);
        })
        .catch((err) => handleCloudSyncError(err, true));
    },
    [user, handleCloudSyncError]
  );

  const commitCards = useCallback(
    (nextCards: Card[], changedCards: Card[]) => {
      cardsRef.current = nextCards;
      setCards(nextCards);
      saveCardsLocal(nextCards);
      syncChangedCards(changedCards);
    },
    [syncChangedCards]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      const next: UserSettings = {
        ...settingsRef.current,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      settingsRef.current = next;
      setSettings(next);
      saveSettingsLocal(next);

      if (user) {
        setSyncState('syncing');
        upsertCloudSettings(user, next)
          .then(() => {
            setSyncState('synced');
            setSyncError(null);
          })
          .catch((err) => handleCloudSyncError(err, false));
      }
    },
    [user, handleCloudSyncError]
  );

  const handleMarkLearned = useCallback(
    (cardId: string) => {
      const current = cardsRef.current;
      let updatedCard: Card | null = null;
      const nextCards = current.map((c) => {
        if (c.id !== cardId) return c;
        const promoted = markCardLearned(c);
        if (promoted !== c) updatedCard = promoted;
        return promoted;
      });
      if (updatedCard) {
        commitCards(nextCards, [updatedCard]);
      }
    },
    [commitCards]
  );

  const handleReviewCard = useCallback(
    (cardId: string, rating: ReviewRating) => {
      const current = cardsRef.current;
      let updatedCard: Card | null = null;
      const nextCards = current.map((c) => {
        if (c.id !== cardId) return c;
        updatedCard = applySm2Review(c, rating);
        return updatedCard;
      });

      if (updatedCard) {
        commitCards(nextCards, [updatedCard]);
        const nextStreakSettings = updateStreakOnReview(settingsRef.current);
        handleUpdateSettings({
          streakCount: nextStreakSettings.streakCount,
          lastStudyDate: nextStreakSettings.lastStudyDate,
          dailyReviews: nextStreakSettings.dailyReviews,
        });
      }
    },
    [commitCards, handleUpdateSettings]
  );

  const handleAddCards = useCallback(
    (newCards: Card[]) => {
      if (newCards.length === 0) return;
      const normalized = newCards.map(normalizeCard);
      const nextCards = [...normalized, ...cardsRef.current];
      commitCards(nextCards, normalized);
    },
    [commitCards]
  );

  const handleUpdateCard = useCallback(
    (updated: Card) => {
      const norm = normalizeCard(updated);
      const nextCards = cardsRef.current.map((c) => (c.id === norm.id ? norm : c));
      commitCards(nextCards, [norm]);
      notify('success', 'Karta yangilandi!');
    },
    [commitCards, notify]
  );

  const handleBulkUpdateCards = useCallback(
    (updatedBatch: Card[]) => {
      if (updatedBatch.length === 0) return;
      const batchMap = new Map(updatedBatch.map((c) => [c.id, normalizeCard(c)]));
      const nextCards = cardsRef.current.map((c) => batchMap.get(c.id) || c);
      commitCards(nextCards, Array.from(batchMap.values()));
    },
    [commitCards]
  );

  const handleResetCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      let resetOne: Card | null = null;
      const nextCards = cardsRef.current.map((c) => {
        if (c.id !== cardId) return c;
        resetOne = {
          ...c,
          status: 'new',
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          lapses: 0,
          nextReview: now,
          lastReviewed: null,
          updatedAt: now,
        };
        return resetOne;
      });
      if (resetOne) {
        commitCards(nextCards, [resetOne]);
        notify('info', 'Karta «Yangi» holatiga qaytarildi.');
      }
    },
    [commitCards, notify]
  );

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      const nextCards = cardsRef.current.filter((c) => c.id !== cardId);
      cardsRef.current = nextCards;
      setCards(nextCards);
      saveCardsLocal(nextCards);

      if (user) {
        setSyncState('syncing');
        deleteCloudCard(user, cardId)
          .then(() => {
            setSyncState('synced');
            setSyncError(null);
          })
          .catch((err) => handleCloudSyncError(err, true));
      }
      notify('info', 'Karta o‘chirildi.');
    },
    [user, notify, handleCloudSyncError]
  );

  const handleResetAllProgress = useCallback(() => {
    const now = new Date().toISOString();
    const resetCards: Card[] = cardsRef.current.map((c) => ({
      ...c,
      status: 'new',
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      nextReview: now,
      lastReviewed: null,
      updatedAt: now,
    }));
    commitCards(resetCards, resetCards);
    notify('info', 'Barcha natijalar nolga tushirildi.');
  }, [commitCards, notify]);

  const handleImportCards = useCallback(
    (imported: Card[]) => {
      const normalized = imported.map((c) =>
        normalizeCard({
          ...c,
          id: c.id || createUuid(),
          updatedAt: c.updatedAt || new Date().toISOString(),
          createdAt: c.createdAt || new Date().toISOString(),
        })
      );
      const merged = mergeCards(normalized, cardsRef.current);
      commitCards(merged, normalized);
    },
    [commitCards]
  );

  const handleSpeak = useCallback(
    async (text: string) => {
      const cur = settingsRef.current;
      try {
        await speakJapanese({
          text,
          apiKey: cur.geminiApiKey,
          ttsMode: cur.ttsMode,
          geminiVoice: cur.ttsVoice,
          deviceVoice: cur.ttsDeviceVoice,
          speed: cur.ttsSpeed,
        });
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Ovozli talaffuzni ijro etib bo‘lmadi.'
        );
      }
    },
    [notify]
  );

  const handleGoogleSignIn = useCallback(async () => {
    const { error } = await signInWithGoogle();
    if (error) {
      notify('error', error);
      setSettingsOpen(true);
    }
  }, [notify]);

  const handleGoogleSignOut = useCallback(async () => {
    await signOutGoogle();
    setUser(null);
    setSyncState('local');
    setSyncError(null);
    notify('info', 'Google hisobidan chiqildi.');
  }, [notify]);

  const existingDecks = useMemo(() => {
    const set = new Set(cards.map((c) => c.deck || 'Umumiy'));
    if (set.size === 0) set.add('Asosiy');
    return Array.from(set).sort();
  }, [cards]);

  const dueCount = useMemo(() => {
    const now = Date.now();
    return cards.filter((c) => isCardDue(c, now)).length;
  }, [cards]);

  const todayReviewsCount = useMemo(() => {
    return settings.lastStudyDate === getTodayDateString() ? settings.dailyReviews : 0;
  }, [settings.lastStudyDate, settings.dailyReviews]);

  return (
    <div className="min-h-screen flex flex-col pb-28 md:pb-10 nk-ambient">
      <Header
        theme={settings.theme}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        dueCount={dueCount}
        totalCount={cards.length}
        user={user}
        syncState={syncState}
        syncError={syncError}
        onRetrySync={() => {
          if (user) void syncWithCloud(user);
        }}
        streakCount={settings.streakCount}
        onSignIn={() => void handleGoogleSignIn()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <main className="flex-1 w-full max-w-4xl mx-auto px-3.5 sm:px-6 pt-5 pb-6">
        {activeTab === 'study' && (
          <StudyTab
            cards={cards}
            settings={settings}
            todayReviews={todayReviewsCount}
            onUpdateSettings={handleUpdateSettings}
            onMarkLearned={handleMarkLearned}
            onReviewCard={handleReviewCard}
            onSpeak={handleSpeak}
            onGoAdd={() => setActiveTab('add')}
            onOpenSettings={() => setSettingsOpen(true)}
            hasGoogleUser={Boolean(user)}
            onGoogleSignIn={() => void handleGoogleSignIn()}
          />
        )}

        {activeTab === 'dictionary' && (
          <DictionaryTab
            cards={cards}
            settings={settings}
            onSpeak={handleSpeak}
            onUpdateCard={handleUpdateCard}
            onBulkUpdateCards={handleBulkUpdateCards}
            onResetCard={handleResetCard}
            onDeleteCard={handleDeleteCard}
            onResetAllProgress={handleResetAllProgress}
            onGoAdd={() => setActiveTab('add')}
            onOpenSettings={() => setSettingsOpen(true)}
            onModelResolved={(model) => handleUpdateSettings({ geminiModel: model })}
            onNotify={notify}
            hasGoogleUser={Boolean(user)}
            onGoogleSignIn={() => void handleGoogleSignIn()}
          />
        )}

        {activeTab === 'add' && (
          <AddWordsTab
            existingCards={cards}
            existingDecks={existingDecks}
            settings={settings}
            onAddCards={handleAddCards}
            onModelResolved={(model) => handleUpdateSettings({ geminiModel: model })}
            onGoStudy={() => setActiveTab('study')}
            onNotify={notify}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        dueCount={dueCount}
        totalCount={cards.length}
      />

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          cards={cards}
          user={user}
          syncState={syncState}
          syncError={syncError}
          onRetrySync={() => {
            if (user) void syncWithCloud(user);
          }}
          onUpdateSettings={handleUpdateSettings}
          onSignInGoogle={() => void handleGoogleSignIn()}
          onSignOutGoogle={() => void handleGoogleSignOut()}
          onTestVoice={() => void handleSpeak('おはようございます。日本語の勉強を頑張りましょう。')}
          onImportCards={handleImportCards}
          onNotify={notify}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
