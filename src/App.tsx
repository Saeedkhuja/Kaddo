import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { AddWordsTab } from './components/AddWordsTab';
import { BottomNav } from './components/BottomNav';
import { DictionaryTab } from './components/DictionaryTab';
import { Header } from './components/Header';
import { SettingsModal } from './components/SettingsModal';
import { StudyTab } from './components/StudyTab';
import { ToastContainer } from './components/ToastContainer';
import { applySm2Review, isCardDue } from './lib/sm2';
import {
  createUuid,
  loadCardsFallbackIdb,
  loadCardsSync,
  loadSettingsSync,
  mergeCards,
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

  const notify = useCallback(
    (type: ToastItem['type'], message: string) => {
      const id = createUuid();
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply Dark / Light theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Request persistent storage & recover from IndexedDB if localStorage was cleared
  useEffect(() => {
    requestPersistentStorage();
    void loadCardsFallbackIdb().then((recovered) => {
      if (recovered.length > 0) {
        setCards((prev) => (prev.length === 0 ? recovered : prev));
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
      setSyncState('syncing');
      setSyncError(null);
      try {
        const [cloudCards, cloudSettings] = await Promise.all([
          fetchCloudCards(signedInUser),
          fetchCloudSettings(signedInUser),
        ]);

        const localCards = loadCardsSync();
        const merged = mergeCards(localCards, cloudCards);
        setCards(merged);
        saveCardsLocal(merged);

        // Push any local-only or newer cards to Supabase
        const cloudMap = new Map(cloudCards.map((c) => [c.id, c]));
        const toPush = merged.filter((c) => {
          const existing = cloudMap.get(c.id);
          if (!existing) return true;
          return new Date(c.updatedAt).getTime() > new Date(existing.updatedAt).getTime();
        });
        if (toPush.length > 0) {
          await upsertCloudCards(signedInUser, toPush);
        }

        const localSettings = loadSettingsSync();
        if (cloudSettings) {
          const cloudTime = new Date(cloudSettings.updatedAt || 0).getTime();
          const localTime = new Date(localSettings.updatedAt || 0).getTime();
          const mergedSettings: UserSettings =
            cloudTime >= localTime
              ? {
                  ...localSettings,
                  ...cloudSettings,
                  geminiApiKey:
                    cloudSettings.geminiApiKey || localSettings.geminiApiKey,
                }
              : localSettings;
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
      }
    },
    [handleCloudSyncError]
  );

  // Supabase Auth session listener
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
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [syncWithCloud]);

  const persistCardsAndSync = useCallback(
    (nextCards: Card[], changedCards?: Card[]) => {
      setCards(nextCards);
      saveCardsLocal(nextCards);

      if (user && changedCards && changedCards.length > 0) {
        setSyncState('syncing');
        upsertCloudCards(user, changedCards)
          .then(() => {
            setSyncState('synced');
            setSyncError(null);
          })
          .catch((err) => handleCloudSyncError(err, true));
      }
    },
    [user, handleCloudSyncError]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next: UserSettings = {
          ...prev,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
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
        return next;
      });
    },
    [user, handleCloudSyncError]
  );

  const handleReviewCard = useCallback(
    (cardId: string, rating: ReviewRating) => {
      let updatedCard: Card | null = null;
      const nextCards = cards.map((c) => {
        if (c.id !== cardId) return c;
        updatedCard = applySm2Review(c, rating);
        return updatedCard;
      });

      if (updatedCard) {
        persistCardsAndSync(nextCards, [updatedCard]);
        const nextStreakSettings = updateStreakOnReview(settings);
        handleUpdateSettings({
          streakCount: nextStreakSettings.streakCount,
          lastStudyDate: nextStreakSettings.lastStudyDate,
          dailyReviews: nextStreakSettings.dailyReviews,
        });
      }
    },
    [cards, settings, persistCardsAndSync, handleUpdateSettings]
  );

  const handleAddCards = useCallback(
    (newCards: Card[]) => {
      const nextCards = [...newCards, ...cards];
      persistCardsAndSync(nextCards, newCards);
    },
    [cards, persistCardsAndSync]
  );

  const handleUpdateCard = useCallback(
    (updated: Card) => {
      const nextCards = cards.map((c) => (c.id === updated.id ? updated : c));
      persistCardsAndSync(nextCards, [updated]);
      notify('success', 'Karta yangilandi!');
    },
    [cards, persistCardsAndSync, notify]
  );

  const handleResetCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      let resetOne: Card | null = null;
      const nextCards = cards.map((c) => {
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
        persistCardsAndSync(nextCards, [resetOne]);
        notify('info', 'Karta «Yangi» holatiga qaytarildi.');
      }
    },
    [cards, persistCardsAndSync, notify]
  );

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      const nextCards = cards.filter((c) => c.id !== cardId);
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
    [cards, user, notify, handleCloudSyncError]
  );

  const handleResetAllProgress = useCallback(() => {
    const now = new Date().toISOString();
    const resetCards: Card[] = cards.map((c) => ({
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
    persistCardsAndSync(resetCards, resetCards);
    notify('info', 'Barcha natijalar nolga tushirildi.');
  }, [cards, persistCardsAndSync, notify]);

  const handleImportCards = useCallback(
    (imported: Card[]) => {
      const normalized = imported.map((c) => ({
        ...c,
        id: c.id || createUuid(),
        updatedAt: c.updatedAt || new Date().toISOString(),
        createdAt: c.createdAt || new Date().toISOString(),
      }));
      const merged = mergeCards(normalized, cards);
      persistCardsAndSync(merged, normalized);
    },
    [cards, persistCardsAndSync]
  );

  const handleSpeak = useCallback(
    async (text: string) => {
      try {
        await speakJapanese({
          text,
          apiKey: settings.geminiApiKey,
          ttsMode: settings.ttsMode,
          geminiVoice: settings.ttsVoice,
          deviceVoice: settings.ttsDeviceVoice,
        });
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Ovozli talaffuzni ijro etib bo‘lmadi.'
        );
      }
    },
    [
      settings.geminiApiKey,
      settings.ttsMode,
      settings.ttsVoice,
      settings.ttsDeviceVoice,
      notify,
    ]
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

  return (
    <div className="min-h-screen flex flex-col pb-24">
      <Header
        theme={settings.theme}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-3.5 sm:px-5 pt-4 pb-6">
        {activeTab === 'study' && (
          <StudyTab
            cards={cards}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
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
            onSpeak={handleSpeak}
            onUpdateCard={handleUpdateCard}
            onResetCard={handleResetCard}
            onDeleteCard={handleDeleteCard}
            onResetAllProgress={handleResetAllProgress}
            onGoAdd={() => setActiveTab('add')}
            onOpenSettings={() => setSettingsOpen(true)}
            hasGoogleUser={Boolean(user)}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            humorEnabled={settings.humorEnabled}
          />
        )}

        {activeTab === 'add' && (
          <AddWordsTab
            existingDecks={existingDecks}
            settings={settings}
            onAddCards={handleAddCards}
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
