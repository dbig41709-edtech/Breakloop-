import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import {
  BarChart3,
  BookOpen,
  CalendarRange,
  HelpCircle,
  Home,
  Layers,
  MessageSquare,
  Settings,
  Trophy,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AnonAvatar } from './components/AnonAvatar';
import { SignInPage, SignUpPage } from './components/AuthPages';
import { BreakLoopWordmark } from './components/BreakLoopLogo';
import { HomeDashboard } from './components/HomeDashboard';
import type { SettingsSubsection } from './components/SettingsHub';

const AiStudyPlannerSection = lazy(() =>
  import('./components/AiStudyPlannerSection').then((m) => ({
    default: m.AiStudyPlannerSection,
  }))
);
const ChapterStudyScreen = lazy(() =>
  import('./components/ChapterStudyScreen').then((m) => ({
    default: m.ChapterStudyScreen,
  }))
);
const CommunitySection = lazy(() =>
  import('./components/CommunitySection').then((m) => ({
    default: m.CommunitySection,
  }))
);
const CommunityThreadScreen = lazy(() =>
  import('./components/CommunityThreadScreen').then((m) => ({
    default: m.CommunityThreadScreen,
  }))
);
const FlashcardsSection = lazy(() =>
  import('./components/FlashcardsSection').then((m) => ({
    default: m.FlashcardsSection,
  }))
);
const FlashcardStudyScreen = lazy(() =>
  import('./components/FlashcardStudyScreen').then((m) => ({
    default: m.FlashcardStudyScreen,
  }))
);
const LeaderboardRulesScreen = lazy(() =>
  import('./components/LeaderboardRulesScreen').then((m) => ({
    default: m.LeaderboardRulesScreen,
  }))
);
const LeaderboardSection = lazy(() =>
  import('./components/LeaderboardSection').then((m) => ({
    default: m.LeaderboardSection,
  }))
);
const ProgressSection = lazy(() =>
  import('./components/ProgressSection').then((m) => ({
    default: m.ProgressSection,
  }))
);
const QuestionBankSection = lazy(() =>
  import('./components/QuestionBankSection').then((m) => ({
    default: m.QuestionBankSection,
  }))
);
const SettingsHub = lazy(() =>
  import('./components/SettingsHub').then((m) => ({
    default: m.SettingsHub,
  }))
);
const StudySection = lazy(() =>
  import('./components/StudySection').then((m) => ({
    default: m.StudySection,
  }))
);
const WelcomeSheet = lazy(() =>
  import('./components/WelcomeSheet').then((m) => ({
    default: m.WelcomeSheet,
  }))
);
import {
  EMPTY_COMPETITION_PROGRESS,
  EMPTY_REWARD_CLAIMS,
  EMPTY_SUBSCRIPTION_STATE,
} from './data/leaderboardData';
import { getMonthKeyFromDate } from './data/neetPlannerSyllabus';
import { INITIAL_NEET_POSTS } from './data/neetSamplePosts';
import { deletePrivateFiles } from './services/supabaseStorage';
import {
  CloudSyncStatus,
  createCommunityPostRecord,
  createStudyNote,
  deleteCommunityPostRecord,
  deleteStudyNote,
  fetchStudentCloudSnapshot,
  loadRewardsState,
  loadStudyNotes,
  loadUserCommunityPosts,
  syncProfileAndPreferencesToCloud,
  updateCommunityPostRecord,
  updateStudyNote,
  upsertRewardsState,
} from './services/supabaseSync';
import {
  fetchUserStudyMetrics,
  recordStudySession,
  refreshProfileStudyStats,
  setChapterPreparationStatus,
} from './services/realAnalyticsService';
import { supabase } from './supabaseClient.js';
import {
  AppSettingsState,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  MainTab,
  ScreenRoute,
  StudentProfile,
  StudyNoteItem,
} from './types/appState';
import {
  AnonIdentity,
  CommunityPost,
  CommunityReply,
  NeetSubject,
  PostKind,
} from './types/community';
import { CardStatus, FlashcardProgressMap } from './types/flashcards';
import {
  CompetitionProgressState,
  RewardClaimRecord,
  StudentSubscriptionState,
} from './types/leaderboard';
import type { StoredAttachment } from './types/storage';
import { generateAnonIdentity, validateAnonymousContent } from './utils/anonymous';
import {
  hasDuplicateRefundKey,
  hasDuplicateRewardClaim,
} from './utils/leaderboardEligibility';

const STORAGE_PROFILE_KEY = 'breakloop_student_profile_v1';
const STORAGE_SETTINGS_KEY = 'breakloop_app_settings_v1';
const STORAGE_THEME_DARK_KEY = 'breakloop_dark_mode_v1';
const STORAGE_IDENTITY_KEY = 'breakloop_anon_identity_v1';
const STORAGE_POSTS_KEY = 'breakloop_community_posts_v1';
const STORAGE_REPORTED_KEY = 'breakloop_community_reported_v1';
const STORAGE_FLASHCARDS_KEY = 'breakloop_flashcard_progress_v1';
const STORAGE_REWARD_CLAIMS_KEY = 'breakloop_reward_claims_v1';
const STORAGE_COMPETITION_PROGRESS_KEY = 'breakloop_competition_progress_v2';
const STORAGE_SUBSCRIPTION_KEY = 'breakloop_subscription_state_v1';

const INITIAL_FLASHCARD_PROGRESS: FlashcardProgressMap = {
  'fc-el-1': 'known',
  'fc-gen-1': 'known',
  'fc-org-2': 'revision',
  'fc-phys-1': 'revision',
};

const COOLDOWN_MS = 10_000;

const NAV_ITEMS: Array<{
  id: MainTab;
  label: string;
  mobileLabel?: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', mobileLabel: 'Cards', icon: Layers },
  { id: 'planner', label: 'AI Study Planner', mobileLabel: 'Planner', icon: CalendarRange },
  { id: 'leaderboard', label: 'Leaderboard', mobileLabel: 'Ranks', icon: Trophy },
  { id: 'community', label: 'Community', mobileLabel: 'Forum', icon: MessageSquare },
  { id: 'progress', label: 'Progress', mobileLabel: 'Stats', icon: BarChart3 },
  { id: 'questions', label: 'Question Bank', mobileLabel: 'MCQs', icon: HelpCircle },
];

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenRoute>({ name: 'home' });
  const [screenStack, setScreenStack] = useState<ScreenRoute[]>([]);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_DARK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [profile, setProfile] = useState<StudentProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (saved) return { ...DEFAULT_PROFILE, ...(JSON.parse(saved) as Partial<StudentProfile>) };
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_PROFILE;
  });

  const [settings, setSettings] = useState<AppSettingsState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (saved) return { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<AppSettingsState>) };
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  const [identity, setIdentity] = useState<AnonIdentity>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_IDENTITY_KEY);
      if (saved) return JSON.parse(saved) as AnonIdentity;
    } catch {
      // Ignore storage errors
    }
    return generateAnonIdentity();
  });

  const [posts, setPosts] = useState<CommunityPost[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_POSTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CommunityPost[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return INITIAL_NEET_POSTS;
  });

  const [reportedIds, setReportedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_REPORTED_KEY);
      if (saved) return JSON.parse(saved) as string[];
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [lastReportedNotice, setLastReportedNotice] = useState<string | null>(null);
  const [lastActionAt, setLastActionAt] = useState<number>(0);
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  const [flashcardProgress, setFlashcardProgress] = useState<FlashcardProgressMap>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_FLASHCARDS_KEY);
      if (saved) return JSON.parse(saved) as FlashcardProgressMap;
    } catch {
      // Ignore storage errors
    }
    return INITIAL_FLASHCARD_PROGRESS;
  });

  const [competitionProgress, setCompetitionProgress] = useState<CompetitionProgressState>(
    EMPTY_COMPETITION_PROGRESS
  );

  const [subscriptionState, setSubscriptionState] = useState<StudentSubscriptionState>(
    EMPTY_SUBSCRIPTION_STATE
  );

  const [rewardClaims, setRewardClaims] = useState<RewardClaimRecord[]>(EMPTY_REWARD_CLAIMS);
  const [studyNotes, setStudyNotes] = useState<StudyNoteItem[]>([]);

  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authPage, setAuthPage] = useState<'signin' | 'signup'>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/signup'
      ? 'signup'
      : 'signin'
  );
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [cloudSyncNote, setCloudSyncNote] = useState<string | null>(null);
  const hydratedCloudUidRef = useRef<string | null>(null);
  const skipNextCloudProfilePushRef = useRef(false);

  const navigateAuthPage = (mode: 'signin' | 'signup') => {
    setAuthPage(mode);
    const targetPath = mode === 'signup' ? '/signup' : '/signin';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  };

  const redirectToHome = (session: Session) => {
    setAuthSession(session);
    setAuthUser(session.user);
    setScreenStack([]);
    setCurrentScreen({ name: 'home' });
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  };

  const hydrateFromCloud = async (userId: string) => {
    setCloudSyncStatus('syncing');
    const monthKey = getMonthKeyFromDate(new Date());
    const [res, userPostsRes, rewardsRes, studyNotesRes, realMetrics] = await Promise.all([
      fetchStudentCloudSnapshot(userId, monthKey),
      loadUserCommunityPosts(userId),
      loadRewardsState(userId),
      loadStudyNotes(userId),
      fetchUserStudyMetrics(userId),
    ]);

    setCloudSyncStatus(res.status);
    setCloudSyncNote(res.message);

    if (res.status === 'synced' && res.snapshot) {
      if (res.snapshot.hasRemoteProfile) {
        skipNextCloudProfilePushRef.current = true;
        if (res.snapshot.profile) {
          setProfile((prev) => ({
            ...prev,
            ...res.snapshot!.profile,
            completedHoursToday: realMetrics.todayHours,
            completedSessions: realMetrics.todaySessions,
            completedMcqsToday: realMetrics.todayMcqs,
            streakDays: realMetrics.streakDays,
          }));
        } else {
          setProfile((prev) => ({
            ...prev,
            completedHoursToday: realMetrics.todayHours,
            completedSessions: realMetrics.todaySessions,
            completedMcqsToday: realMetrics.todayMcqs,
            streakDays: realMetrics.streakDays,
          }));
        }
        if (res.snapshot.settings) {
          setSettings((prev) => ({ ...prev, ...res.snapshot!.settings }));
        }
        if (typeof res.snapshot.isDark === 'boolean') {
          setIsDark(res.snapshot.isDark);
        }
        if (res.snapshot.flashcardProgress) {
          setFlashcardProgress(res.snapshot.flashcardProgress);
        }
      } else {
        const seedRes = await syncProfileAndPreferencesToCloud(
          userId,
          profile,
          settings,
          isDark,
          flashcardProgress
        );
        setCloudSyncStatus(seedRes.status);
        setCloudSyncNote(seedRes.message);
      }
    }

    if (userPostsRes.ok && userPostsRes.data) {
      const remoteUserPosts = userPostsRes.data;
      const localUserPosts = posts.filter((p) => p.isCurrentUser);
      const remoteIds = new Set(remoteUserPosts.map((p) => p.id));
      const unsyncedLocalPosts = localUserPosts.filter((p) => !remoteIds.has(p.id));

      if (unsyncedLocalPosts.length > 0) {
        await Promise.all(
          unsyncedLocalPosts.map((p) => createCommunityPostRecord(userId, p))
        );
      }

      const mergedUserPosts = [...unsyncedLocalPosts, ...remoteUserPosts].sort(
        (a, b) => b.createdAt - a.createdAt
      );
      if (mergedUserPosts.length > 0) {
        const mergedIds = new Set(mergedUserPosts.map((p) => p.id));
        setPosts([
          ...mergedUserPosts,
          ...INITIAL_NEET_POSTS.filter((sp) => !mergedIds.has(sp.id)),
        ]);
      }
    }

    if (rewardsRes.ok) {
      if (rewardsRes.data) {
        if (rewardsRes.data.competitionProgress) {
          setCompetitionProgress({
            ...EMPTY_COMPETITION_PROGRESS,
            ...rewardsRes.data.competitionProgress,
          });
        }
        if (rewardsRes.data.subscriptionState) {
          setSubscriptionState({
            ...EMPTY_SUBSCRIPTION_STATE,
            ...rewardsRes.data.subscriptionState,
          });
        }
        setRewardClaims(rewardsRes.data.rewardClaims ?? EMPTY_REWARD_CLAIMS);
        if (rewardsRes.data.reportedPostIds) {
          setReportedIds(rewardsRes.data.reportedPostIds);
        }
      } else {
        await upsertRewardsState(userId, {
          competitionProgress: EMPTY_COMPETITION_PROGRESS,
          subscriptionState: EMPTY_SUBSCRIPTION_STATE,
          rewardClaims: EMPTY_REWARD_CLAIMS,
          reportedPostIds: reportedIds,
        });
      }
    }

    if (studyNotesRes.ok && studyNotesRes.data) {
      setStudyNotes(studyNotesRes.data);
    }

    hydratedCloudUidRef.current = userId;
  };

  useEffect(() => {
    const onPopState = () => {
      setAuthPage(window.location.pathname === '/signup' ? 'signup' : 'signin');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthSession(null);
          setAuthUser(null);
          setCloudSyncStatus('error');
          setCloudSyncNote(error.message);
        } else {
          const restored = data.session ?? null;
          setAuthSession(restored);
          setAuthUser(restored?.user ?? null);
          if (
            restored?.user &&
            (window.location.pathname === '/signin' || window.location.pathname === '/signup')
          ) {
            window.history.replaceState(null, '', '/');
          }
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      setAuthSession(session);
      setAuthUser(session?.user ?? null);
      if (event === 'SIGNED_IN' && session?.user) {
        setScreenStack([]);
        setCurrentScreen({ name: 'home' });
        if (window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
      }
      if (!session?.user) {
        hydratedCloudUidRef.current = null;
        setCompetitionProgress(EMPTY_COMPETITION_PROGRESS);
        setSubscriptionState(EMPTY_SUBSCRIPTION_STATE);
        setRewardClaims(EMPTY_REWARD_CLAIMS);
        setStudyNotes([]);
        setCloudSyncStatus('idle');
        setCloudSyncNote(null);
        setAuthPage(window.location.pathname === '/signup' ? 'signup' : 'signin');
        if (window.location.pathname !== '/signin' && window.location.pathname !== '/signup') {
          window.history.replaceState(null, '', '/signin');
        }
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authUser?.id) return;
    if (hydratedCloudUidRef.current === authUser.id) return;
    void hydrateFromCloud(authUser.id);
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser?.id || hydratedCloudUidRef.current !== authUser.id) return;
    if (skipNextCloudProfilePushRef.current) {
      skipNextCloudProfilePushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      setCloudSyncStatus('syncing');
      void syncProfileAndPreferencesToCloud(
        authUser.id,
        profile,
        settings,
        isDark,
        flashcardProgress
      ).then((res) => {
        setCloudSyncStatus(res.status);
        setCloudSyncNote(res.message);
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [authUser?.id, profile, settings, isDark, flashcardProgress]);

  const handleManualCloudSync = async () => {
    if (!authUser?.id) return;
    setCloudSyncStatus('syncing');
    const [pushRes] = await Promise.all([
      syncProfileAndPreferencesToCloud(
        authUser.id,
        profile,
        settings,
        isDark,
        flashcardProgress
      ),
      upsertRewardsState(authUser.id, {
        competitionProgress,
        subscriptionState,
        rewardClaims,
        reportedPostIds: reportedIds,
      }),
      ...posts
        .filter((p) => p.isCurrentUser)
        .map((p) => createCommunityPostRecord(authUser.id, p)),
    ]);
    setCloudSyncStatus(pushRes.status);
    setCloudSyncNote(pushRes.message);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_DARK_KEY, String(isDark));
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_IDENTITY_KEY, JSON.stringify(identity));
    } catch {
      // Ignore storage errors
    }
  }, [identity]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_POSTS_KEY, JSON.stringify(posts));
    } catch {
      // Ignore storage errors
    }
  }, [posts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REPORTED_KEY, JSON.stringify(reportedIds));
    } catch {
      // Ignore storage errors
    }
  }, [reportedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FLASHCARDS_KEY, JSON.stringify(flashcardProgress));
    } catch {
      // Ignore storage errors
    }
  }, [flashcardProgress]);

  // Clear any legacy localStorage reward/subscription caches so Supabase stays authoritative
  useEffect(() => {
    try {
      localStorage.removeItem(STORAGE_COMPETITION_PROGRESS_KEY);
      localStorage.removeItem(STORAGE_SUBSCRIPTION_KEY);
      localStorage.removeItem(STORAGE_REWARD_CLAIMS_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const pushScreen = (next: ScreenRoute) => {
    setScreenStack((prev) => [...prev.slice(-19), currentScreen]);
    setCurrentScreen(next);
  };

  const switchRootTab = (tab: MainTab) => {
    if (currentScreen.name === tab) return;
    setScreenStack((prev) => [...prev.slice(-19), currentScreen]);
    const nextRoute: ScreenRoute =
      tab === 'home'
        ? { name: 'home' }
        : tab === 'study'
          ? { name: 'study' }
          : tab === 'flashcards'
            ? { name: 'flashcards' }
            : tab === 'planner'
              ? { name: 'planner' }
              : tab === 'leaderboard'
                ? { name: 'leaderboard' }
                : tab === 'community'
                  ? { name: 'community' }
                  : tab === 'questions'
                    ? { name: 'questions' }
                    : { name: 'progress' };
    setCurrentScreen(nextRoute);
  };

  const goBack = () => {
    setScreenStack((prev) => {
      if (prev.length === 0) {
        setCurrentScreen({ name: 'home' });
        return prev;
      }
      const previous = prev[prev.length - 1];
      setCurrentScreen(previous);
      return prev.slice(0, -1);
    });
  };

  const openSettings = (subsection: SettingsSubsection = 'profile') => {
    if (currentScreen.name === 'settings') {
      setCurrentScreen({ name: 'settings', subsection });
      return;
    }
    pushScreen({ name: 'settings', subsection });
  };

  const handleCompleteStudySession = (minutes: number, subject: NeetSubject) => {
    setProfile((prev) => ({
      ...prev,
      focusSubject: subject,
      completedSessions: prev.completedSessions + 1,
      completedHoursToday: Number((prev.completedHoursToday + minutes / 60).toFixed(2)),
    }));
    if (authUser?.id) {
      void refreshProfileStudyStats(authUser.id);
    }
  };

  const handleMarkChapterRevised = (
    chapterId: string,
    minutes: number,
    subject: NeetSubject
  ) => {
    setProfile((prev) => ({
      ...prev,
      focusSubject: subject,
      completedSessions: prev.completedSessions + 1,
      completedHoursToday: Number((prev.completedHoursToday + minutes / 60).toFixed(2)),
      revisedChapterIds: prev.revisedChapterIds.includes(chapterId)
        ? prev.revisedChapterIds
        : [...prev.revisedChapterIds, chapterId],
    }));
    if (authUser?.id) {
      const cleanSubject = (subject === 'Strategy' ? 'Physics' : subject) as 'Physics' | 'Chemistry' | 'Biology';
      void setChapterPreparationStatus(
        authUser.id,
        chapterId,
        cleanSubject,
        'completed',
        true
      );
      void recordStudySession(authUser.id, {
        subject,
        chapterId,
        durationMinutes: minutes,
        startedAt: new Date(Date.now() - minutes * 60 * 1000).toISOString(),
        endedAt: new Date().toISOString(),
        sessionType: 'revision',
        notes: `Revised chapter ${chapterId}`,
      });
    }
  };

  const handleLogMcqs = (count: number) => {
    setProfile((prev) => ({
      ...prev,
      completedMcqsToday: prev.completedMcqsToday + count,
    }));
  };

  const handleSetFlashcardStatus = (cardId: string, status: CardStatus) => {
    setFlashcardProgress((prev) => ({ ...prev, [cardId]: status }));
  };

  const syncRewardsSnapshot = (patch: {
    competitionProgress?: CompetitionProgressState;
    subscriptionState?: StudentSubscriptionState;
    rewardClaims?: RewardClaimRecord[];
    reportedPostIds?: string[];
  }) => {
    if (!authUser?.id) return;
    void upsertRewardsState(authUser.id, {
      competitionProgress: patch.competitionProgress ?? competitionProgress,
      subscriptionState: patch.subscriptionState ?? subscriptionState,
      rewardClaims: patch.rewardClaims ?? rewardClaims,
      reportedPostIds: patch.reportedPostIds ?? reportedIds,
    }).then((res) => {
      if (!res.ok && !res.schemaPending && res.error) {
        setCloudSyncStatus('error');
        setCloudSyncNote(res.error);
      }
    });
  };

  const handleClaimReward = (rewardKey: string): boolean => {
    const target = rewardClaims.find((claim) => claim.rewardKey === rewardKey);
    if (!target || hasDuplicateRewardClaim(rewardClaims, rewardKey)) {
      return false;
    }

    const previousClaims = rewardClaims;
    const nextClaims = rewardClaims.map((claim) =>
      claim.rewardKey === rewardKey ? { ...claim, status: 'Claimed' as const } : claim
    );
    setRewardClaims(nextClaims);

    if (authSession?.access_token) {
      void fetch('/api/rewards/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.access_token}`,
        },
        body: JSON.stringify({ rewardKey }),
      })
        .then(async (res) => {
          const json = (await res.json()) as {
            ok?: boolean;
            rewardClaims?: RewardClaimRecord[];
            message?: string;
          };
          if (!res.ok || !json.ok) {
            setRewardClaims(previousClaims);
            setCloudSyncStatus('error');
            setCloudSyncNote(json.message ?? 'Reward claim verification failed.');
            return;
          }
          if (Array.isArray(json.rewardClaims)) {
            setRewardClaims(json.rewardClaims);
          }
        })
        .catch(() => {
          setRewardClaims(previousClaims);
        });
    }
    return true;
  };

  const handleUpdateSubscriptionPlan = (paidMonthsRemaining: number) => {
    if (authUser) return;
    const dayMs = 24 * 60 * 60 * 1000;
    const nextSub: StudentSubscriptionState = {
      ...subscriptionState,
      hasActiveSubscription: paidMonthsRemaining > 0,
      paidMonthsRemaining,
      currentPeriodEndsAt:
        paidMonthsRemaining > 0 ? Date.now() + paidMonthsRemaining * 30 * dayMs : Date.now(),
    };
    setSubscriptionState(nextSub);
  };

  const handleProcessRefund = (refundKey: string, refundMonths: number): boolean => {
    if (hasDuplicateRefundKey(subscriptionState, refundKey) || refundMonths <= 0) {
      return false;
    }

    const previousSub = subscriptionState;
    const nextSub: StudentSubscriptionState = {
      ...subscriptionState,
      refundedPaidMonths: subscriptionState.refundedPaidMonths + refundMonths,
      processedRefundKeys: [...subscriptionState.processedRefundKeys, refundKey],
    };
    setSubscriptionState(nextSub);

    if (authSession?.access_token) {
      void fetch('/api/rewards/refund', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.access_token}`,
        },
        body: JSON.stringify({ refundKey }),
      })
        .then(async (res) => {
          const json = (await res.json()) as {
            ok?: boolean;
            subscriptionState?: StudentSubscriptionState;
            message?: string;
          };
          if (!res.ok || !json.ok) {
            setSubscriptionState(previousSub);
            setCloudSyncStatus('error');
            setCloudSyncNote(json.message ?? 'Refund verification failed.');
            return;
          }
          if (json.subscriptionState) {
            setSubscriptionState(json.subscriptionState);
          }
        })
        .catch(() => {
          setSubscriptionState(previousSub);
        });
    }
    return true;
  };

  const handleResetLocalData = () => {
    setProfile(DEFAULT_PROFILE);
    setSettings(DEFAULT_SETTINGS);
    setFlashcardProgress(INITIAL_FLASHCARD_PROGRESS);
    setCompetitionProgress(EMPTY_COMPETITION_PROGRESS);
    setSubscriptionState(EMPTY_SUBSCRIPTION_STATE);
    setRewardClaims(EMPTY_REWARD_CLAIMS);
    setIsDark(false);
    try {
      localStorage.removeItem(STORAGE_PROFILE_KEY);
      localStorage.removeItem(STORAGE_SETTINGS_KEY);
      localStorage.removeItem(STORAGE_THEME_DARK_KEY);
      localStorage.removeItem(STORAGE_FLASHCARDS_KEY);
      localStorage.removeItem(STORAGE_COMPETITION_PROGRESS_KEY);
      localStorage.removeItem(STORAGE_SUBSCRIPTION_KEY);
      localStorage.removeItem(STORAGE_REWARD_CLAIMS_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCreateStudyNote = async (
    note: StudyNoteItem
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!authUser?.id) {
      return { ok: false, error: 'Please sign in to save study notes.' };
    }
    const res = await createStudyNote(authUser.id, note);
    if (!res.ok && !res.schemaPending) {
      const paths = (note.attachments ?? []).map((a) => a.path);
      if (paths.length > 0) {
        await deletePrivateFiles(authUser.id, paths);
      }
      return {
        ok: false,
        error: res.error ?? 'Failed to save study note to Supabase.',
      };
    }
    setStudyNotes((prev) => [note, ...prev]);
    if (res.schemaPending && res.error) {
      return { ok: true, error: res.error };
    }
    return { ok: true };
  };

  const handleDeleteStudyNote = async (note: StudyNoteItem): Promise<string | null> => {
    if (!authUser?.id) return null;
    const paths = (note.attachments ?? []).map((a) => a.path);
    const res = await deleteStudyNote(authUser.id, note.id, paths);
    if (!res.ok && !res.schemaPending) {
      return res.error ?? 'Failed to delete study note.';
    }
    setStudyNotes((prev) => prev.filter((n) => n.id !== note.id));
    return null;
  };

  const handleRemoveStudyNoteAttachment = async (
    note: StudyNoteItem,
    att: StoredAttachment
  ): Promise<string | null> => {
    if (!authUser?.id) return null;
    const nextAttachments = (note.attachments ?? []).filter((a) => a.id !== att.id);
    const res = await updateStudyNote(authUser.id, note.id, {
      attachments: nextAttachments,
    });
    if (!res.ok && !res.schemaPending) {
      return res.error ?? 'Failed to remove attachment reference.';
    }
    await deletePrivateFiles(authUser.id, [att.path]);
    setStudyNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, attachments: nextAttachments } : n))
    );
    return null;
  };

  const handleCreatePost = async (input: {
    id?: string;
    subject: NeetSubject;
    topic: string;
    kind: PostKind;
    title: string;
    body: string;
    attachments?: StoredAttachment[];
  }): Promise<{ error: string; attachmentsCleared?: boolean } | null> => {
    const now = Date.now();
    if (now - lastActionAt < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - (now - lastActionAt)) / 1000);
      return {
        error: `Anti-spam pause: please wait ${waitSec}s before posting again.`,
        attachmentsCleared: false,
      };
    }

    const createdPost: CommunityPost = {
      id: input.id ?? `post-${now.toString(36)}`,
      subject: input.subject,
      topic: input.topic,
      kind: input.kind,
      title: input.title,
      body: input.body,
      attachments: input.attachments ?? [],
      authorHandle: identity.handle,
      authorPalette: identity.paletteIndex,
      authorPattern: identity.patternIndex,
      isCurrentUser: true,
      createdAt: now,
      upvotes: 1,
      upvotedByMe: true,
      replies: [],
    };

    if (authUser?.id) {
      const res = await createCommunityPostRecord(authUser.id, createdPost);
      if (!res.ok && !res.schemaPending) {
        const paths = (createdPost.attachments ?? []).map((a) => a.path);
        if (paths.length > 0) {
          await deletePrivateFiles(authUser.id, paths);
        }
        const msg = res.error ?? 'Failed to publish post to Supabase.';
        setCloudSyncStatus('error');
        setCloudSyncNote(msg);
        return { error: msg, attachmentsCleared: paths.length > 0 };
      }
    }

    setPosts((prev) => [createdPost, ...prev]);
    setLastActionAt(now);
    return null;
  };

  const handleDeletePost = async (postId: string): Promise<string | null> => {
    const target = posts.find((p) => p.id === postId);
    if (!target || !target.isCurrentUser) {
      return 'Only your own posts can be deleted.';
    }
    const paths = [
      ...(target.attachments ?? []).map((a) => a.path),
      ...target.replies.flatMap((r) => (r.attachments ?? []).map((a) => a.path)),
    ];
    if (authUser?.id) {
      const res = await deleteCommunityPostRecord(authUser.id, postId, paths);
      if (!res.ok && !res.schemaPending) {
        return res.error ?? 'Failed to delete post from Supabase.';
      }
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    if (currentScreen.name === 'community-thread' && currentScreen.postId === postId) {
      goBack();
    }
    return null;
  };

  const handleRemovePostAttachment = async (
    postId: string,
    att: StoredAttachment
  ): Promise<string | null> => {
    const target = posts.find((p) => p.id === postId);
    if (!target || !target.isCurrentUser) return 'Permission denied.';
    const nextAttachments = (target.attachments ?? []).filter((a) => a.id !== att.id);

    if (authUser?.id) {
      const res = await updateCommunityPostRecord(authUser.id, postId, {
        attachments: nextAttachments,
      });
      if (!res.ok && !res.schemaPending) {
        return res.error ?? 'Failed to remove attachment.';
      }
      await deletePrivateFiles(authUser.id, [att.path]);
    }

    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, attachments: nextAttachments } : p))
    );
    return null;
  };

  const handleToggleUpvote = (postId: string) => {
    const target = posts.find((p) => p.id === postId);
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const nextActive = !post.upvotedByMe;
        return {
          ...post,
          upvotedByMe: nextActive,
          upvotes: post.upvotes + (nextActive ? 1 : -1),
        };
      })
    );
    if (authUser?.id && target?.isCurrentUser) {
      const nextActive = !target.upvotedByMe;
      void updateCommunityPostRecord(authUser.id, postId, {
        upvotedByMe: nextActive,
        upvotes: target.upvotes + (nextActive ? 1 : -1),
      });
    }
  };

  const handleToggleReplyHelpful = (postId: string, replyId: string) => {
    const target = posts.find((p) => p.id === postId);
    const nextReplies = target
      ? target.replies.map((reply) => {
          if (reply.id !== replyId) return reply;
          const nextActive = !reply.helpfulByMe;
          return {
            ...reply,
            helpfulByMe: nextActive,
            helpfulCount: reply.helpfulCount + (nextActive ? 1 : -1),
          };
        })
      : null;

    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        return {
          ...post,
          replies: post.replies.map((reply) => {
            if (reply.id !== replyId) return reply;
            const nextActive = !reply.helpfulByMe;
            return {
              ...reply,
              helpfulByMe: nextActive,
              helpfulCount: reply.helpfulCount + (nextActive ? 1 : -1),
            };
          }),
        };
      })
    );
    if (authUser?.id && target?.isCurrentUser && nextReplies) {
      void updateCommunityPostRecord(authUser.id, postId, { replies: nextReplies });
    }
  };

  const handleSubmitReply = async (
    postId: string,
    body: string,
    attachments: StoredAttachment[] = []
  ): Promise<{ error: string; attachmentsCleared?: boolean } | null> => {
    const now = Date.now();
    if (now - lastActionAt < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - (now - lastActionAt)) / 1000);
      return {
        error: `Anti-spam pause: wait ${waitSec}s before replying again.`,
        attachmentsCleared: false,
      };
    }

    const check = validateAnonymousContent(body);
    if (!check.ok) {
      return {
        error: check.reason ?? 'Unable to post reply.',
        attachmentsCleared: false,
      };
    }

    const newReply: CommunityReply = {
      id: `rep-${now.toString(36)}`,
      authorHandle: identity.handle,
      authorPalette: identity.paletteIndex,
      authorPattern: identity.patternIndex,
      isCurrentUser: true,
      body: body.trim().slice(0, 600),
      attachments,
      createdAt: now,
      helpfulCount: 0,
    };

    const target = posts.find((p) => p.id === postId);
    const nextReplies = target ? [...target.replies, newReply] : null;

    if (authUser?.id && target?.isCurrentUser && nextReplies) {
      const res = await updateCommunityPostRecord(authUser.id, postId, {
        replies: nextReplies,
      });
      if (!res.ok && !res.schemaPending) {
        if (attachments.length > 0) {
          await deletePrivateFiles(
            authUser.id,
            attachments.map((a) => a.path)
          );
        }
        return {
          error: res.error ?? 'Failed to save reply to Supabase.',
          attachmentsCleared: attachments.length > 0,
        };
      }
    }

    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId ? { ...post, replies: [...post.replies, newReply] } : post
      )
    );
    setLastActionAt(now);
    return null;
  };

  const handleDeleteReply = async (
    postId: string,
    replyId: string
  ): Promise<string | null> => {
    const target = posts.find((p) => p.id === postId);
    const reply = target?.replies.find((r) => r.id === replyId);
    if (!target || !reply || !reply.isCurrentUser) {
      return 'Only your own reply can be deleted.';
    }
    const nextReplies = target.replies.filter((r) => r.id !== replyId);
    const paths = (reply.attachments ?? []).map((a) => a.path);

    if (authUser?.id && target.isCurrentUser) {
      const res = await updateCommunityPostRecord(authUser.id, postId, {
        replies: nextReplies,
      });
      if (!res.ok && !res.schemaPending) {
        return res.error ?? 'Failed to delete reply.';
      }
    }
    if (authUser?.id && paths.length > 0) {
      await deletePrivateFiles(authUser.id, paths);
    }

    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, replies: nextReplies } : p))
    );
    return null;
  };

  const handleRemoveReplyAttachment = async (
    postId: string,
    replyId: string,
    att: StoredAttachment
  ): Promise<string | null> => {
    const target = posts.find((p) => p.id === postId);
    const reply = target?.replies.find((r) => r.id === replyId);
    if (!target || !reply || !reply.isCurrentUser) {
      return 'Permission denied.';
    }
    const nextReplies = target.replies.map((r) =>
      r.id === replyId
        ? { ...r, attachments: (r.attachments ?? []).filter((a) => a.id !== att.id) }
        : r
    );

    if (authUser?.id && target.isCurrentUser) {
      const res = await updateCommunityPostRecord(authUser.id, postId, {
        replies: nextReplies,
      });
      if (!res.ok && !res.schemaPending) {
        return res.error ?? 'Failed to remove reply attachment.';
      }
    }
    if (authUser?.id) {
      await deletePrivateFiles(authUser.id, [att.path]);
    }

    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, replies: nextReplies } : p))
    );
    return null;
  };

  const handleReportPost = (postId: string) => {
    const nextReported = reportedIds.includes(postId)
      ? reportedIds
      : [...reportedIds, postId];
    setReportedIds(nextReported);
    setLastReportedNotice(postId);
    syncRewardsSnapshot({ reportedPostIds: nextReported });
  };

  const handleUndoReport = (postId: string) => {
    const nextReported = reportedIds.filter((id) => id !== postId);
    setReportedIds(nextReported);
    setLastReportedNotice(null);
    syncRewardsSnapshot({ reportedPostIds: nextReported });
  };

  const activeRootTab: MainTab =
    currentScreen.name === 'home' ||
    currentScreen.name === 'study' ||
    currentScreen.name === 'flashcards' ||
    currentScreen.name === 'planner' ||
    currentScreen.name === 'leaderboard' ||
    currentScreen.name === 'community' ||
    currentScreen.name === 'progress' ||
    currentScreen.name === 'questions'
      ? currentScreen.name
      : currentScreen.name === 'chapter-study'
        ? 'study'
        : currentScreen.name === 'flashcard-deck'
          ? 'flashcards'
          : currentScreen.name === 'leaderboard-rules'
            ? 'leaderboard'
            : currentScreen.name === 'community-thread'
              ? 'community'
              : 'home';

  const visibleRecentPosts = posts.filter((p) => !reportedIds.includes(p.id));
  const screenKey =
    currentScreen.name === 'chapter-study'
      ? `chapter-${currentScreen.chapterId}`
      : currentScreen.name === 'flashcard-deck'
        ? `flashcard-${currentScreen.mode}-${currentScreen.deckId}`
        : currentScreen.name === 'community-thread'
          ? `thread-${currentScreen.postId}`
          : currentScreen.name;

  if (authLoading) {
    return (
      <div
        data-accent={settings.themeAccent}
        className="min-h-dvh bg-[#F8FAFC] dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center gap-4 px-4"
      >
        <BreakLoopWordmark size="lg" animatedBreak />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Restoring your session...
        </p>
      </div>
    );
  }

  if (!authSession || !authUser) {
    return (
      <div data-accent={settings.themeAccent}>
        {authPage === 'signup' ? (
          <SignUpPage
            onSwitchMode={() => navigateAuthPage('signin')}
            onAuthenticated={redirectToHome}
          />
        ) : (
          <SignInPage
            onSwitchMode={() => navigateAuthPage('signup')}
            onAuthenticated={redirectToHome}
          />
        )}
      </div>
    );
  }

  return (
    <div
      data-accent={settings.themeAccent}
      className="h-dvh overflow-hidden bg-[#F8FAFC] dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 transition-colors duration-200 flex flex-col lg:flex-row"
    >
      {/* Desktop Persistent App Navigation Rail */}
      <aside
        aria-label="Primary app navigation"
        className="hidden lg:flex lg:w-64 lg:flex-col lg:justify-between bg-white dark:bg-[#111726] border-r border-slate-200/80 dark:border-slate-800 p-5 shrink-0"
      >
        <div>
          <button
            type="button"
            onClick={() => switchRootTab('home')}
            className="px-2 py-1 inline-flex items-center cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <BreakLoopWordmark size="md" animatedBreak />
          </button>

          <nav className="mt-8 space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeRootTab === item.id && currentScreen.name !== 'settings';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchRootTab(item.id)}
                  className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-sm font-medium transition-all cursor-pointer ${
                    active
                      ? 'breakloop-gradient-bg text-white shadow-[0_10px_24px_-10px_rgba(79,70,229,0.5)]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <button
            type="button"
            onClick={() => openSettings('profile')}
            className={`w-full p-2.5 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
              currentScreen.name === 'settings'
                ? 'bg-indigo-50/90 dark:bg-indigo-950/50'
                : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
            }`}
          >
            <AnonAvatar
              paletteIndex={profile.avatarPalette}
              patternIndex={profile.avatarPattern}
              imagePath={profile.avatarPath}
              size={36}
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                {profile.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {profile.targetYear}
              </p>
            </div>
            <Settings className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main Dedicated Full-Screen Viewport */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={screenKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col min-h-0"
          >
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500 dark:text-slate-400">
                  Loading view...
                </div>
              }
            >
            {currentScreen.name === 'home' && (
              <HomeDashboard
                profile={profile}
                recentPosts={visibleRecentPosts}
                onStartStudy={() => switchRootTab('study')}
                onOpenChapter={(chapterId) =>
                  pushScreen({ name: 'chapter-study', chapterId })
                }
                onOpenCommunity={() => switchRootTab('community')}
                onOpenThread={(postId) =>
                  pushScreen({ name: 'community-thread', postId })
                }
                onOpenProgress={() => switchRootTab('progress')}
                onOpenSettings={() => openSettings('profile')}
                onQuickLogMcqs={handleLogMcqs}
                onOpenWelcome={() => setWelcomeOpen(true)}
              />
            )}

            {currentScreen.name === 'study' && (
              <StudySection
                focusSubject={profile.focusSubject}
                completedSessions={profile.completedSessions}
                revisedChapterIds={profile.revisedChapterIds}
                authUserId={authUser?.id}
                studyNotes={studyNotes}
                onCreateStudyNote={handleCreateStudyNote}
                onDeleteStudyNote={handleDeleteStudyNote}
                onRemoveStudyNoteAttachment={handleRemoveStudyNoteAttachment}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onCompleteSession={handleCompleteStudySession}
                onOpenChapter={(chapterId) =>
                  pushScreen({ name: 'chapter-study', chapterId })
                }
              />
            )}

            {currentScreen.name === 'flashcards' && (
              <FlashcardsSection
                progressMap={flashcardProgress}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onOpenDeck={(deckId) =>
                  pushScreen({ name: 'flashcard-deck', deckId, mode: 'deck' })
                }
                onStartRevisionSession={() =>
                  pushScreen({
                    name: 'flashcard-deck',
                    deckId: 'revision-queue',
                    mode: 'revision',
                  })
                }
                onSetCardStatus={handleSetFlashcardStatus}
              />
            )}

            {currentScreen.name === 'flashcard-deck' && (
              <FlashcardStudyScreen
                deckId={currentScreen.deckId}
                mode={currentScreen.mode}
                progressMap={flashcardProgress}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onSetCardStatus={handleSetFlashcardStatus}
              />
            )}

            {currentScreen.name === 'planner' && (
              <AiStudyPlannerSection
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                authUserId={authUser?.id}
                authAccessToken={authSession?.access_token}
                onCloudSyncUpdate={(status, message) => {
                  setCloudSyncStatus(status);
                  setCloudSyncNote(message);
                }}
              />
            )}

            {currentScreen.name === 'leaderboard' && (
              <LeaderboardSection
                profile={profile}
                identity={identity}
                flashcardProgress={flashcardProgress}
                competitionProgress={competitionProgress}
                rewardClaims={rewardClaims}
                authUserId={authUser?.id}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('leaderboard')}
                onOpenRules={() => pushScreen({ name: 'leaderboard-rules' })}
              />
            )}

            {currentScreen.name === 'leaderboard-rules' && (
              <LeaderboardRulesScreen
                competitionProgress={competitionProgress}
                subscriptionState={subscriptionState}
                claims={rewardClaims}
                onClaimReward={handleClaimReward}
                onUpdateSubscriptionPlan={authUser ? undefined : handleUpdateSubscriptionPlan}
                onProcessRefund={handleProcessRefund}
                onBack={goBack}
                onOpenSettings={() => openSettings('leaderboard')}
              />
            )}

            {currentScreen.name === 'chapter-study' && (
              <ChapterStudyScreen
                chapterId={currentScreen.chapterId}
                isRevised={profile.revisedChapterIds.includes(currentScreen.chapterId)}
                authUserId={authUser?.id}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onMarkRevised={handleMarkChapterRevised}
              />
            )}

            {currentScreen.name === 'community' && (
              <CommunitySection
                authUserId={authUser?.id}
                identity={identity}
                posts={posts}
                reportedIds={reportedIds}
                lastReportedNotice={lastReportedNotice}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onRefreshIdentity={() => setIdentity(generateAnonIdentity())}
                onCreatePost={handleCreatePost}
                onDeletePost={handleDeletePost}
                onRemovePostAttachment={handleRemovePostAttachment}
                onToggleUpvote={handleToggleUpvote}
                onOpenThread={(postId) =>
                  pushScreen({ name: 'community-thread', postId })
                }
                onReportPost={handleReportPost}
                onUndoReport={handleUndoReport}
              />
            )}

            {currentScreen.name === 'community-thread' && (
              <CommunityThreadScreen
                authUserId={authUser?.id}
                post={posts.find((p) => p.id === currentScreen.postId)}
                identity={identity}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onToggleUpvote={handleToggleUpvote}
                onToggleReplyHelpful={handleToggleReplyHelpful}
                onSubmitReply={handleSubmitReply}
                onDeletePost={handleDeletePost}
                onRemovePostAttachment={handleRemovePostAttachment}
                onDeleteReply={handleDeleteReply}
                onRemoveReplyAttachment={handleRemoveReplyAttachment}
                onReportPost={handleReportPost}
              />
            )}

            {currentScreen.name === 'progress' && (
              <ProgressSection
                profile={profile}
                authUserId={authUser?.id}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
                onLogMcqs={handleLogMcqs}
                onOpenGoalsInSettings={() => openSettings('profile')}
                onOpenChapter={(chapterId) =>
                  pushScreen({ name: 'chapter-study', chapterId })
                }
              />
            )}

            {currentScreen.name === 'questions' && (
              <QuestionBankSection
                authUserId={authUser?.id}
                showBack={screenStack.length > 0}
                onBack={goBack}
                onOpenSettings={() => openSettings('profile')}
              />
            )}

            {currentScreen.name === 'settings' && (
              <SettingsHub
                activeSubsection={currentScreen.subsection ?? 'profile'}
                onSelectSubsection={(subsection) =>
                  setCurrentScreen({ name: 'settings', subsection })
                }
                onBack={goBack}
                profile={profile}
                onUpdateProfile={setProfile}
                settings={settings}
                onUpdateSettings={setSettings}
                isDark={isDark}
                onToggleDark={() => setIsDark((prev) => !prev)}
                onResetLocalData={handleResetLocalData}
                competitionProgress={competitionProgress}
                subscriptionState={subscriptionState}
                rewardClaims={rewardClaims}
                onClaimReward={handleClaimReward}
                onUpdateSubscriptionPlan={authUser ? undefined : handleUpdateSubscriptionPlan}
                onProcessRefund={handleProcessRefund}
                authUser={authUser}
                authLoading={authLoading}
                cloudSyncStatus={cloudSyncStatus}
                cloudSyncNote={cloudSyncNote}
                onManualSync={handleManualCloudSync}
              />
            )}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Persistent Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden flex-none h-14 bg-white/95 dark:bg-[#111726]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-7 items-center px-1 z-30"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeRootTab === item.id && currentScreen.name !== 'settings';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchRootTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              {item.mobileLabel ? (
                <>
                  <span className="sm:hidden">{item.mobileLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </>
              ) : (
                <span>{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      <Suspense fallback={null}>
        <WelcomeSheet open={welcomeOpen} onClose={() => setWelcomeOpen(false)} />
      </Suspense>
    </div>
  );
}
