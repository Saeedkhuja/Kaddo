import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const syncInFlightRef = useRef(false);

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
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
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
      } finally {
        syncInFlightRef.current = false;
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

  const syncChangedCards = useCallback(
    (changedCards: Card[]) => {
      if (user && changedCards.length > 0) {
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
      setCards((prev) => {
        const nextCards = prev.map((c) => {
          if (c.id !== cardId) return c;
          updatedCard = applySm2Review(c, rating);
          return updatedCard;
        });
        saveCardsLocal(nextCards);
        return nextCards;
      });

      if (updatedCard) {
        syncChangedCards([updatedCard]);
        const nextStreakSettings = updateStreakOnReview(settings);
        handleUpdateSettings({
          streakCount: nextStreakSettings.streakCount,
          lastStudyDate: nextStreakSettings.lastStudyDate,
          dailyReviews: nextStreakSettings.dailyReviews,
        });
      }
    },
    [settings, syncChangedCards, handleUpdateSettings]
  );

  const handleAddCards = useCallback(
    (newCards: Card[]) => {
      if (newCards.length === 0) return;
      setCards((prev) => {
        const nextCards = [...newCards, ...prev];
        saveCardsLocal(nextCards);
        return nextCards;
      });
      syncChangedCards(newCards);
    },
    [syncChangedCards]
  );

  const handleUpdateCard = useCallback(
    (updated: Card) => {
      setCards((prev) => {
        const nextCards = prev.map((c) => (c.id === updated.id ? updated : c));
        saveCardsLocal(nextCards);
        return nextCards;
      });
      syncChangedCards([updated]);
      notify('success', 'Karta yangilandi!');
    },
    [syncChangedCards, notify]
  );

  const handleResetCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      let resetOne: Card | null = null;
      setCards((prev) => {
        const nextCards = prev.map((c) => {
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
        saveCardsLocal(nextCards);
        return nextCards;
      });
      if (resetOne) {
        syncChangedCards([resetOne]);
        notify('info', 'Karta «Yangi» holatiga qaytarildi.');
      }
    },
    [syncChangedCards, notify]
  );

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      setCards((prev) => {
        const nextCards = prev.filter((c) => c.id !== cardId);
        saveCardsLocal(nextCards);
        return nextCards;
      });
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
    let resetCards: Card[] = [];
    setCards((prev) => {
      resetCards = prev.map((c) => ({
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
      saveCardsLocal(resetCards);
      return resetCards;
    });
    if (resetCards.length > 0) {
      syncChangedCards(resetCards);
    }
    notify('info', 'Barcha natijalar nolga tushirildi.');
  }, [syncChangedCards, notify]);

  const handleImportCards = useCallback(
    (imported: Card[]) => {
      const normalized = imported.map((c) => ({
        ...c,
        id: c.id || createUuid(),
        updatedAt: c.updatedAt || new Date().toISOString(),
        createdAt: c.createdAt || new Date().toISOString(),
      }));
      setCards((prev) => {
        const merged = mergeCards(normalized, prev);
        saveCardsLocal(merged);
        return merged;
      });
      syncChangedCards(normalized);
    },
    [syncChangedCards]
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
