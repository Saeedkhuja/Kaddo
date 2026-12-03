import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { AchievementsTab } from './components/AchievementsTab';
import { AddWordsTab } from './components/AddWordsTab';
import { BottomNav } from './components/BottomNav';
import { DictionaryTab } from './components/DictionaryTab';
import { Header } from './components/Header';
import { SettingsModal } from './components/SettingsModal';
import { SkillPathTab } from './components/SkillPathTab';
import { ToastContainer } from './components/ToastContainer';
import {
  applyProgressUpdate,
  getLevelInfo,
  ProgressMutationInput,
} from './lib/gamification';
import { applySm2Review, isCardDue, markCardLearned } from './lib/sm2';
import {
  createDefaultProgress,
  createUuid,
  DeletionTombstoneMap,
  ensureUuid,
  getTodayDateString,
  loadCardsFallbackIdb,
  loadCardsSync,
  loadDeletedTombstonesFallbackIdb,
  loadDeletedTombstonesSync,
  loadProgressFallbackIdb,
  loadProgressSync,
  loadSettingsSync,
  mergeCards,
  normalizeCard,
  normalizeGeminiModel,
  normalizeVoice,
  pruneConfirmedTombstones,
  requestPersistentStorage,
  saveCardsLocal,
  saveDeletedTombstones,
  saveProgressLocal,
  saveSettingsLocal,
  updateStreakOnReview,
} from './lib/storage';
import {
  deleteCloudCards,
  fetchCloudCards,
  fetchCloudSettings,
  getSupabaseClient,
  signInWithGoogle,
  signOutGoogle,
  upsertCloudCards,
  upsertCloudSettings,
} from './lib/supabase';
import { speakJapanese } from './lib/tts';
import {
  ActiveTab,
  Card,
  ReviewRating,
  SyncState,
  ToastItem,
  UserSettings,
  XpProgressState,
} from './types';

export function App() {
  const [cards, setCards] = useState<Card[]>(() => loadCardsSync());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettingsSync());
  const [progress, setProgress] = useState<XpProgressState>(() =>
    loadProgressSync(loadCardsSync(), loadSettingsSync().streakCount)
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('path');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const cardsRef = useRef<Card[]>(cards);
  const settingsRef = useRef<UserSettings>(settings);
  const progressRef = useRef<XpProgressState>(progress);
  const tombstonesRef = useRef<DeletionTombstoneMap>(loadDeletedTombstonesSync());
  const syncInFlightRef = useRef(false);
  const pendingResyncUserRef = useRef<User | null>(null);

  cardsRef.current = cards;
  settingsRef.current = settings;
  progressRef.current = progress;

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

  // Apply Calm Zen Garden Dark (#0E1311) / Light (#F6F4EE) theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0E1311' : '#F6F4EE');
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

  // Recover cards/tombstones/progress from IndexedDB if localStorage was cleared
  useEffect(() => {
    requestPersistentStorage();
    void Promise.all([
      loadCardsFallbackIdb(),
      loadDeletedTombstonesFallbackIdb(),
      loadProgressFallbackIdb(),
    ]).then(([recoveredCards, recoveredTombstones, recoveredProgress]) => {
      if (Object.keys(recoveredTombstones).length > 0) {
        tombstonesRef.current = { ...recoveredTombstones, ...tombstonesRef.current };
        saveDeletedTombstones(tombstonesRef.current);
      }
      if (cardsRef.current.length === 0 && recoveredCards.length > 0) {
        const filtered = mergeCards(recoveredCards, [], tombstonesRef.current);
        cardsRef.current = filtered;
        setCards(filtered);
      }
      if (recoveredProgress && progressRef.current.totalXp === 0 && recoveredProgress.totalXp > 0) {
        progressRef.current = recoveredProgress;
        setProgress(recoveredProgress);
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
      if (syncInFlightRef.current) {
        pendingResyncUserRef.current = signedInUser;
        return;
      }
      syncInFlightRef.current = true;
      setSyncState('syncing');
      setSyncError(null);
      try {
        const pendingDeleteIds = Object.entries(tombstonesRef.current)
          .filter(([, entry]) => !entry.cloudDeleted)
          .map(([id]) => id);
        if (pendingDeleteIds.length > 0) {
          await deleteCloudCards(signedInUser, pendingDeleteIds);
          const nextTombs: DeletionTombstoneMap = { ...tombstonesRef.current };
          for (const id of pendingDeleteIds) {
            if (nextTombs[id]) {
              nextTombs[id] = { ...nextTombs[id], cloudDeleted: true };
            }
          }
          tombstonesRef.current = nextTombs;
          saveDeletedTombstones(nextTombs);
        }

        const [cloudCards, cloudSettings] = await Promise.all([
          fetchCloudCards(signedInUser),
          fetchCloudSettings(signedInUser),
        ]);

        const latestTombstones = tombstonesRef.current;
        const latestLocalCards = cardsRef.current.length > 0 ? cardsRef.current : loadCardsSync();

        const stillInCloudTombstoneIds: string[] = [];
        for (const c of cloudCards) {
          const tomb = latestTombstones[c.id];
          if (tomb) {
            const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
            const cloudTime = new Date(c.updatedAt).getTime() || 0;
            if (deletedTime >= cloudTime) {
              stillInCloudTombstoneIds.push(c.id);
            }
          }
        }
        if (stillInCloudTombstoneIds.length > 0) {
          await deleteCloudCards(signedInUser, stillInCloudTombstoneIds);
        }

        const merged = mergeCards(latestLocalCards, cloudCards, latestTombstones);
        cardsRef.current = merged;
        setCards(merged);
        saveCardsLocal(merged);

        const cloudCardIdSet = new Set(
          cloudCards.map((c) => c.id).filter((id) => !stillInCloudTombstoneIds.includes(id))
        );
        const prunedTombstones = pruneConfirmedTombstones(latestTombstones, cloudCardIdSet);
        tombstonesRef.current = prunedTombstones;
        saveDeletedTombstones(prunedTombstones);

        const cloudMap = new Map(cloudCards.map((c) => [c.id, c]));
        const toPush = merged.filter((c) => {
          const tomb = prunedTombstones[c.id];
          if (tomb) {
            const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
            const cardTime = new Date(c.updatedAt).getTime() || 0;
            if (deletedTime >= cardTime) return false;
          }
          const existing = cloudMap.get(c.id);
          if (!existing) return true;
          return new Date(c.updatedAt).getTime() > new Date(existing.updatedAt).getTime();
        });
        if (toPush.length > 0) {
          await upsertCloudCards(signedInUser, toPush);
        }

        const localSettings = settingsRef.current;
        let resolvedStreak = localSettings.streakCount;
        if (cloudSettings) {
          const cloudTime = new Date(cloudSettings.updatedAt || 0).getTime();
          const localTime = new Date(localSettings.updatedAt || 0).getTime();
          const mergedSettings: UserSettings =
            cloudTime >= localTime
              ? {
                  ...localSettings,
                  ...cloudSettings,
                  geminiModel: normalizeGeminiModel(cloudSettings.geminiModel),
                  ttsVoice: normalizeVoice(cloudSettings.ttsVoice),
                  geminiApiKey: cloudSettings.geminiApiKey || localSettings.geminiApiKey,
                }
              : localSettings;
          resolvedStreak = mergedSettings.streakCount;
          settingsRef.current = mergedSettings;
          setSettings(mergedSettings);
          saveSettingsLocal(mergedSettings);
          if (localTime > cloudTime) {
            await upsertCloudSettings(signedInUser, mergedSettings);
          }
        } else {
          await upsertCloudSettings(signedInUser, localSettings);
        }

        // Seed XP baseline cleanly if device had 0 XP before cloud cards synced
        if (progressRef.current.totalXp === 0 && merged.length > 0) {
          const seeded = createDefaultProgress(merged, resolvedStreak);
          if (seeded.totalXp > 0) {
            progressRef.current = seeded;
            setProgress(seeded);
            saveProgressLocal(seeded);
          }
        }

        setSyncState('synced');
      } catch (err) {
        handleCloudSyncError(err, true);
      } finally {
        syncInFlightRef.current = false;
        const queuedUser = pendingResyncUserRef.current;
        pendingResyncUserRef.current = null;
        if (queuedUser) {
          void syncWithCloud(queuedUser);
        }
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
      const safeToUpload = changedCards.filter((c) => {
        const tomb = tombstonesRef.current[c.id];
        if (!tomb) return true;
        const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
        const cardTime = new Date(c.updatedAt).getTime() || 0;
        return cardTime > deletedTime;
      });
      if (safeToUpload.length === 0) return;

      setSyncState('syncing');
      upsertCloudCards(user, safeToUpload)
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

  const todayReviewsCount = useMemo(() => {
    return settings.lastStudyDate === getTodayDateString() ? settings.dailyReviews : 0;
  }, [settings.lastStudyDate, settings.dailyReviews]);

  const handleRecordProgress = useCallback(
    (input: ProgressMutationInput) => {
      const todayCount =
        settingsRef.current.lastStudyDate === getTodayDateString()
          ? settingsRef.current.dailyReviews
          : 0;
      const result = applyProgressUpdate(progressRef.current, input, {
        cards: cardsRef.current,
        streakCount: settingsRef.current.streakCount,
        todayReviews: todayCount,
      });
      progressRef.current = result.nextProgress;
      setProgress(result.nextProgress);
      saveProgressLocal(result.nextProgress);

      for (const q of result.newlyClaimedQuests) {
        notify('humor', `Kunlik missiya bajarildi: ${q.title} (+${q.rewardXp} XP)!`);
      }
      for (const b of result.newlyUnlockedBadges) {
        notify('success', `Yangi yutuq ochildi: ${b.title} (+${b.xpReward} XP)!`);
      }
    },
    [notify]
  );

  const handleToggleFreePath = useCallback((enabled: boolean) => {
    const next: XpProgressState = { ...progressRef.current, freePathMode: enabled };
    progressRef.current = next;
    setProgress(next);
    saveProgressLocal(next);
  }, []);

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
      const nextTombs = { ...tombstonesRef.current };
      let changedTombs = false;
      for (const c of normalized) {
        if (nextTombs[c.id]) {
          delete nextTombs[c.id];
          changedTombs = true;
        }
      }
      if (changedTombs) {
        tombstonesRef.current = nextTombs;
        saveDeletedTombstones(nextTombs);
      }

      const existingIds = new Set(cardsRef.current.map((c) => c.id));
      const dedupedNew: Card[] = [];
      for (const c of normalized) {
        if (!existingIds.has(c.id)) {
          existingIds.add(c.id);
          dedupedNew.push(c);
        }
      }
      if (dedupedNew.length === 0) return;

      const nextCards = [...dedupedNew, ...cardsRef.current];
      commitCards(nextCards, dedupedNew);
    },
    [commitCards]
  );

  const handleQuickAddPack = useCallback(
    (packCards: Card[], packTitle: string) => {
      handleAddCards(packCards);
      setActiveTab('path');
      notify('success', `«${packTitle}» (${packCards.length} ta so‘z) yo‘lga qo‘shildi!`);
    },
    [handleAddCards, notify]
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

  const handleDeleteCards = useCallback(
    (cardIds: string[]) => {
      if (cardIds.length === 0) return;
      const normalizedIds = Array.from(new Set(cardIds.map((id) => ensureUuid(id))));
      const idSet = new Set(normalizedIds);
      const deletedAt = new Date().toISOString();

      const nextTombs: DeletionTombstoneMap = { ...tombstonesRef.current };
      for (const id of normalizedIds) {
        nextTombs[id] = { deletedAt, cloudDeleted: false };
      }
      tombstonesRef.current = nextTombs;
      saveDeletedTombstones(nextTombs);

      const nextCards = cardsRef.current.filter((c) => !idSet.has(c.id));
      cardsRef.current = nextCards;
      setCards(nextCards);
      saveCardsLocal(nextCards);

      if (user) {
        setSyncState('syncing');
        deleteCloudCards(user, normalizedIds)
          .then(() => {
            const confirmedTombs: DeletionTombstoneMap = { ...tombstonesRef.current };
            for (const id of normalizedIds) {
              if (confirmedTombs[id] && confirmedTombs[id].deletedAt === deletedAt) {
                confirmedTombs[id] = { ...confirmedTombs[id], cloudDeleted: true };
              }
            }
            tombstonesRef.current = confirmedTombs;
            saveDeletedTombstones(confirmedTombs);
            setSyncState('synced');
            setSyncError(null);
          })
          .catch((err) => handleCloudSyncError(err, true));
      }
      notify(
        'info',
        normalizedIds.length === 1
          ? 'Karta o‘chirildi.'
          : `${normalizedIds.length} ta karta o‘chirildi.`
      );
    },
    [user, notify, handleCloudSyncError]
  );

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      handleDeleteCards([cardId]);
    },
    [handleDeleteCards]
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
      const nowIso = new Date().toISOString();
      const normalized = imported.map((c) =>
        normalizeCard({
          ...c,
          id: ensureUuid(c.id || createUuid()),
          updatedAt: c.updatedAt || nowIso,
          createdAt: c.createdAt || nowIso,
        })
      );
      const nextTombs = { ...tombstonesRef.current };
      let changedTombs = false;
      for (const c of normalized) {
        if (nextTombs[c.id]) {
          delete nextTombs[c.id];
          changedTombs = true;
        }
      }
      if (changedTombs) {
        tombstonesRef.current = nextTombs;
        saveDeletedTombstones(nextTombs);
      }

      const merged = mergeCards(normalized, cardsRef.current, tombstonesRef.current);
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

  const levelInfo = useMemo(() => getLevelInfo(progress.totalXp), [progress.totalXp]);

  return (
    <div className="min-h-screen flex flex-col pb-28 md:pb-10 zen-ambient">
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
        totalXp={progress.totalXp}
        levelNumber={levelInfo.current.level}
        onSignIn={() => void handleGoogleSignIn()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <main className="flex-1 w-full max-w-4xl mx-auto px-3.5 sm:px-6 pt-5 pb-6">
        {activeTab === 'path' && (
          <SkillPathTab
            cards={cards}
            settings={settings}
            progress={progress}
            todayReviews={todayReviewsCount}
            onUpdateSettings={handleUpdateSettings}
            onToggleFreePath={handleToggleFreePath}
            onMarkLearned={handleMarkLearned}
            onReviewCard={handleReviewCard}
            onRecordProgress={handleRecordProgress}
            onSpeak={handleSpeak}
            onQuickAddPack={handleQuickAddPack}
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
            onDeleteCards={handleDeleteCards}
            onResetAllProgress={handleResetAllProgress}
            onQuickAddPack={handleQuickAddPack}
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
            onGoStudy={() => setActiveTab('path')}
            onNotify={notify}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {activeTab === 'achievements' && (
          <AchievementsTab
            cards={cards}
            progress={progress}
            streakCount={settings.streakCount}
            todayReviews={todayReviewsCount}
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
          onTestVoice={() => void handleSpeak('おはようございます。今日も一歩ずつ頑張りましょう。')}
          onImportCards={handleImportCards}
          onNotify={notify}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
