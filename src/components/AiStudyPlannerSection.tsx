import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  RotateCcw,
  SlidersHorizontal,
  Target,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  createInitialPlannerState,
  formatDateIso,
  getMonthKeyFromDate,
  getStartOfWeekIso,
  NEET_SYLLABUS_CATALOG,
} from '../data/neetPlannerSyllabus';
import { deletePrivateFiles } from '../services/supabaseStorage';
import {
  CloudSyncStatus,
  CrudResult,
  createBacklogItem,
  createWeeklyTask,
  deleteBacklogItem,
  deleteWeeklyTask,
  fetchStudentCloudSnapshot,
  loadAiUsageRecords,
  syncPlannerStateToCloud,
  updateBacklogItem,
  updateWeeklyTask,
  upsertRevisionEntry,
  upsertStudyGoal,
} from '../services/supabaseSync';
import type {
  AiUsageLedgerSummary,
  AiUsageRecordRow,
  BacklogItem,
  MonthlyTargetPlan,
  PlannerSetupProfile,
  PlannerSubTab,
  PlannerTask,
  SmartReplanProposal,
  StudyPlannerState,
  TaskPriority,
} from '../types/planner';
import type { StoredAttachment } from '../types/storage';
import {
  buildCompactMonthlyContext,
  buildCompactWeeklyContext,
  fetchPlannerAiStatus,
  requestGeminiMonthlyPlan,
  requestGeminiRecommendation,
  requestGeminiSmartReplan,
  requestGeminiWeeklyPlan,
} from '../utils/plannerAiClient';
import {
  autoSlotBacklogTasks,
  buildLocalMonthlyRoadmap,
  buildLocalWeeklyPlan,
  buildSmartReplanProposal,
  createPlannerFingerprint,
  redistributeMonthlyFallbehind,
  scheduleNextRevision,
} from '../utils/plannerEngine';
import { PlannerAnalyticsView } from './planner/PlannerAnalyticsView';
import {
  PlannerBacklogView,
  PlannerGoalsView,
  PlannerRevisionView,
} from './planner/PlannerGoalsBacklogRevision';
import { PlannerMonthlyView } from './planner/PlannerMonthlyView';
import { PlannerOnboardingModal } from './planner/PlannerOnboardingModal';
import { PlannerWeeklyView } from './planner/PlannerWeeklyView';
import { ScreenHeader } from './ScreenHeader';

interface AiStudyPlannerSectionProps {
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  authUserId?: string;
  authAccessToken?: string;
  onCloudSyncUpdate?: (status: CloudSyncStatus, message: string) => void;
}

interface PlannerBanner {
  tone: 'info' | 'warning' | 'success';
  message: string;
  fallbackLabel?: string;
  onFallback?: () => void;
}

const STORAGE_PLANNER_STATE_KEY = 'breakloop_ai_planner_state_v1';
const STORAGE_PLANNER_STUDENT_ID_KEY = 'breakloop_planner_student_id_v1';

const PLANNER_SUBTABS: Array<{
  id: PlannerSubTab;
  label: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'weekly', label: 'Weekly', icon: CalendarDays },
  { id: 'monthly', label: 'Monthly', icon: Calendar },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'backlog', label: 'Backlog', icon: ClipboardList },
  { id: 'revision', label: 'Revision', icon: RotateCcw },
  { id: 'analytics', label: 'Analytics & AI', icon: BarChart3 },
];

function getOrCreatePlannerStudentId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_PLANNER_STUDENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{3,64}$/.test(existing)) {
      return existing;
    }
    const created = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem(STORAGE_PLANNER_STUDENT_ID_KEY, created);
    return created;
  } catch {
    return 'stu_local_default';
  }
}

function loadPlannerState(studentId: string): StudyPlannerState {
  const currentMonthKey = getMonthKeyFromDate(new Date());
  try {
    const saved = localStorage.getItem(STORAGE_PLANNER_STATE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<StudyPlannerState>;
      const base = createInitialPlannerState(studentId);
      const merged: StudyPlannerState = {
        ...base,
        ...parsed,
        studentId,
        setup: { ...base.setup, ...(parsed.setup ?? {}) },
        monthlyPlan: { ...base.monthlyPlan, ...(parsed.monthlyPlan ?? {}) },
        weeklyTargets: { ...base.weeklyTargets, ...(parsed.weeklyTargets ?? {}) },
        aiPlanMeta: { ...base.aiPlanMeta, ...(parsed.aiPlanMeta ?? {}) },
      };

      if (merged.aiPlanMeta.weeklyGeneratedMonthKey !== currentMonthKey) {
        merged.aiPlanMeta.weeklyGeneratedMonthKey = currentMonthKey;
        merged.aiPlanMeta.weeklyGeneratedCountThisMonth = 0;
        merged.aiPlanMeta.lastWeeklyFingerprint = undefined;
      }
      if (merged.monthlyPlan.monthKey !== currentMonthKey) {
        merged.monthlyPlan.monthKey = currentMonthKey;
      }
      return merged;
    }
  } catch {
    // Ignore storage read errors
  }
  return createInitialPlannerState(studentId);
}

export function AiStudyPlannerSection({
  showBack = false,
  onBack,
  onOpenSettings,
  authUserId,
  authAccessToken,
  onCloudSyncUpdate,
}: AiStudyPlannerSectionProps) {
  const [guestStudentId] = useState<string>(() => getOrCreatePlannerStudentId());
  const studentId = authUserId || guestStudentId;
  const [state, setState] = useState<StudyPlannerState>(() => loadPlannerState(studentId));
  const [activeSubTab, setActiveSubTab] = useState<PlannerSubTab>('weekly');
  const [weekStartIso, setWeekStartIso] = useState<string>(() => getStartOfWeekIso(new Date()));
  const [personalizeOpen, setPersonalizeOpen] = useState<boolean>(
    () => !loadPlannerState(studentId).setup.onboardingCompleted
  );
  const [usage, setUsage] = useState<AiUsageLedgerSummary | null>(null);
  const [usageRecords, setUsageRecords] = useState<AiUsageRecordRow[]>([]);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const aiRequestLockRef = useRef(false);
  const cloudHydratedUserRef = useRef<string | null>(null);
  const skipNextCloudPushRef = useRef(false);
  const [replanProposal, setReplanProposal] = useState<SmartReplanProposal | null>(null);
  const [banner, setBanner] = useState<PlannerBanner | null>(null);

  const currentMonthKey = getMonthKeyFromDate(new Date());
  const todayIso = formatDateIso(new Date());

  const refreshAiUsage = async () => {
    if (!authUserId) {
      setUsage(null);
      setUsageRecords([]);
      setUsageError(null);
      return;
    }

    setUsageLoading(true);
    setUsageError(null);
    try {
      const [dbRes, serverSummary] = await Promise.all([
        loadAiUsageRecords(authUserId, currentMonthKey),
        fetchPlannerAiStatus(currentMonthKey, authAccessToken),
      ]);

      if (!dbRes.ok && !serverSummary) {
        setUsageError(
          dbRes.schemaPending
            ? 'AI usage table SQL migration is pending in Supabase.'
            : dbRes.error ?? 'Unable to load AI usage records from Supabase.'
        );
        return;
      }

      const dbSummary = dbRes.ok && dbRes.data ? dbRes.data.summary : null;
      const dbRecords = dbRes.ok && dbRes.data ? dbRes.data.records : [];
      const serverRecords = serverSummary?.records ?? [];

      const mergedRecords =
        serverRecords.length >= dbRecords.length ? serverRecords : dbRecords;

      if (serverSummary && dbSummary) {
        const useServerTotals = serverSummary.apiCalls >= dbSummary.apiCalls;
        setUsage({
          ...(useServerTotals ? serverSummary : dbSummary),
          geminiConfigured: serverSummary.geminiConfigured,
          model: serverSummary.model || dbSummary.model,
          records: mergedRecords,
        });
      } else if (serverSummary) {
        setUsage({ ...serverSummary, records: mergedRecords });
      } else if (dbSummary) {
        setUsage({ ...dbSummary, records: mergedRecords });
      }

      setUsageRecords(mergedRecords);
      if (!dbRes.ok && dbRes.error) {
        setUsageError(dbRes.error);
      }
    } finally {
      setUsageLoading(false);
    }
  };

  useEffect(() => {
    setState((prev) => (prev.studentId === studentId ? prev : { ...prev, studentId }));
  }, [studentId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLANNER_STATE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage write errors
    }
  }, [state]);

  // Load Supabase cloud planner state when authenticated
  useEffect(() => {
    if (!authUserId) {
      cloudHydratedUserRef.current = null;
      return;
    }
    let active = true;
    fetchStudentCloudSnapshot(authUserId, currentMonthKey).then((res) => {
      if (!active) return;
      onCloudSyncUpdate?.(res.status, res.message);
      if (res.status === 'synced' && res.snapshot) {
        if (res.snapshot.hasRemotePlanner && res.snapshot.planner) {
          skipNextCloudPushRef.current = true;
          setState((prev) => ({
            ...prev,
            ...res.snapshot!.planner,
            studentId: authUserId,
          }));
          if (res.snapshot.planner.setup?.onboardingCompleted) {
            setPersonalizeOpen(false);
          }
        } else {
          // Seed initial cloud planner rows from local state for newly authenticated user
          void syncPlannerStateToCloud(authUserId, {
            ...state,
            studentId: authUserId,
          }).then((pushRes) => {
            if (active) {
              onCloudSyncUpdate?.(pushRes.status, pushRes.message);
            }
          });
        }
        if (res.snapshot.aiUsage) {
          setUsage((prev) => prev ?? res.snapshot!.aiUsage ?? null);
          if (res.snapshot.aiUsage.records) {
            setUsageRecords((prev) =>
              prev.length > 0 ? prev : (res.snapshot!.aiUsage?.records ?? [])
            );
          }
        }
      }
      cloudHydratedUserRef.current = authUserId;
    });
    return () => {
      active = false;
    };
  }, [authUserId, currentMonthKey]);

  // Debounced cloud sync on planner state edits when authenticated
  useEffect(() => {
    if (!authUserId || cloudHydratedUserRef.current !== authUserId) return;
    if (skipNextCloudPushRef.current) {
      skipNextCloudPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void syncPlannerStateToCloud(authUserId, state).then((res) => {
        onCloudSyncUpdate?.(res.status, res.message);
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [authUserId, state]);

  useEffect(() => {
    void refreshAiUsage();
  }, [authUserId, currentMonthKey, authAccessToken]);

  const weeklyAiRemaining = useMemo(() => {
    const limit = usage?.limitsByAction.weekly_plan ?? 4;
    const serverUsed = usage?.countsByAction.weekly_plan ?? 0;
    return Math.max(0, limit - serverUsed);
  }, [usage]);

  const monthlyAiRemaining = useMemo(() => {
    const limit = usage?.limitsByAction.monthly_plan ?? 1;
    const serverUsed = usage?.countsByAction.monthly_plan ?? 0;
    return Math.max(0, limit - serverUsed);
  }, [usage]);

  const strategyRemaining = useMemo(() => {
    const limit = usage?.limitsByAction.backlog_revision_strategy ?? 3;
    const used = usage?.countsByAction.backlog_revision_strategy ?? 0;
    return Math.max(0, limit - used);
  }, [usage]);

  const handleSaveOnboarding = (
    nextSetup: PlannerSetupProfile,
    generateInitialPlan: boolean
  ) => {
    const weeklyHours = Math.max(10, Math.round(nextSetup.dailyHours * 6));
    const weeklyMcqs = Math.max(100, nextSetup.dailyMcqGoal * 6);
    const weeklyRevs = Math.max(3, Math.round((nextSetup.dailyRevisionGoalMinutes * 5) / 45));

    setState((prev) => {
      const nextMonthly = generateInitialPlan
        ? buildLocalMonthlyRoadmap(nextSetup, currentMonthKey, weekStartIso)
        : prev.monthlyPlan;
      const nextWeekTasks = generateInitialPlan
        ? buildLocalWeeklyPlan(
            nextSetup,
            nextMonthly,
            prev.backlog,
            prev.revisions,
            weekStartIso
          )
        : prev.tasks;

      return {
        ...prev,
        setup: nextSetup,
        monthlyPlan: nextMonthly,
        tasks: nextWeekTasks,
        weeklyTargets: {
          hours: weeklyHours,
          mcqs: weeklyMcqs,
          chapters: Math.max(1, Math.round(nextMonthly.targetChapterCount / 4)),
          revisions: weeklyRevs,
        },
        goals: prev.goals.map((g) => {
          if (g.kind === 'weekly-hours') return { ...g, target: weeklyHours };
          if (g.kind === 'questions') return { ...g, target: weeklyMcqs };
          if (g.kind === 'monthly-chapters') {
            return { ...g, target: nextMonthly.targetChapterCount };
          }
          return g;
        }),
      };
    });

    setPersonalizeOpen(false);
    setBanner({
      tone: 'success',
      message: generateInitialPlan
        ? 'Your personalized weekly & monthly NEET schedule is ready (generated locally with zero AI cost).'
        : 'Study preferences updated.',
    });
  };

  const applyLocalWeeklyFallback = () => {
    setState((prev) => {
      const weekEndIso = addDaysIso(weekStartIso, 6);
      const preserved = prev.tasks.filter(
        (t) => t.completed || t.date < weekStartIso || t.date > weekEndIso
      );
      const generated = buildLocalWeeklyPlan(
        prev.setup,
        prev.monthlyPlan,
        prev.backlog,
        prev.revisions,
        weekStartIso
      );
      return {
        ...prev,
        tasks: [...preserved, ...generated],
      };
    });
    setBanner({
      tone: 'info',
      message:
        'Applied Local Rule Engine (Demo) weekly schedule across Mon–Sun with zero AI spend.',
    });
  };

  const applyLocalMonthlyFallback = () => {
    setState((prev) => ({
      ...prev,
      monthlyPlan: buildLocalMonthlyRoadmap(prev.setup, currentMonthKey, weekStartIso),
    }));
    setBanner({
      tone: 'info',
      message:
        'Applied Local Rule Engine (Demo) monthly roadmap based on your weak subjects and syllabus.',
    });
  };

  const handleGenerateAiWeeklyPlan = async () => {
    const fingerprint = createPlannerFingerprint(buildCompactWeeklyContext(state, weekStartIso));
    const hasAiForWeek = state.tasks.some(
      (t) =>
        t.source === 'ai' &&
        t.date >= weekStartIso &&
        t.date <= addDaysIso(weekStartIso, 6)
    );
    if (state.aiPlanMeta.lastWeeklyFingerprint === fingerprint && hasAiForWeek) {
      setBanner({
        tone: 'info',
        message:
          'Your inputs have not changed since the last weekly AI plan. Reusing cached schedule to save AI budget.',
      });
      return;
    }

    if (weeklyAiRemaining <= 0) {
      setBanner({
        tone: 'warning',
        message:
          'Monthly limit of 4 AI weekly plans reached to keep costs under ₹5/month. You can edit tasks manually or apply the local balanced schedule.',
        fallbackLabel: 'Apply Local Weekly Schedule (Demo)',
        onFallback: applyLocalWeeklyFallback,
      });
      return;
    }

    if (aiRequestLockRef.current) return;
    aiRequestLockRef.current = true;
    setAiLoading(true);
    let res;
    try {
      res = await requestGeminiWeeklyPlan(state, weekStartIso, authAccessToken);
    } finally {
      aiRequestLockRef.current = false;
      setAiLoading(false);
    }

    if (res.usage) {
      setUsage(res.usage);
      if (res.usage.records) setUsageRecords(res.usage.records);
    }

    if (!res.ok || !res.data) {
      setBanner({
        tone: 'warning',
        message:
          res.message ??
          'Gemini AI weekly plan unavailable right now. Your existing schedule is untouched.',
        fallbackLabel: 'Retry Gemini',
        onFallback: () => {
          void handleGenerateAiWeeklyPlan();
        },
      });
      return;
    }

    const { tasks: aiTasks, recommendation } = res.data;
    const weekEndIso = addDaysIso(weekStartIso, 6);

    setState((prev) => {
      const preserved = prev.tasks.filter(
        (t) => t.completed || t.date < weekStartIso || t.date > weekEndIso
      );
      const prevCount =
        prev.aiPlanMeta.weeklyGeneratedMonthKey === currentMonthKey
          ? prev.aiPlanMeta.weeklyGeneratedCountThisMonth
          : 0;

      return {
        ...prev,
        tasks: [...preserved, ...aiTasks],
        recommendations: [recommendation, ...prev.recommendations].slice(0, 8),
        aiPlanMeta: {
          ...prev.aiPlanMeta,
          weeklyGeneratedMonthKey: currentMonthKey,
          weeklyGeneratedCountThisMonth: res.cached ? prevCount : prevCount + 1,
          lastWeeklyFingerprint: fingerprint,
        },
      };
    });

    void refreshAiUsage();
    const baseMsg = res.cached
      ? 'Loaded cached Gemini weekly schedule (₹0.0000 spent).'
      : `Generated Gemini AI weekly schedule (${aiTasks.length} tasks · est. ₹${(res.costInr ?? 0).toFixed(4)}).`;
    setBanner({
      tone: res.usageRecordWarning ? 'warning' : 'success',
      message: res.usageRecordWarning ? `${baseMsg} (${res.usageRecordWarning})` : baseMsg,
    });
  };

  const handleGenerateAiMonthlyPlan = async () => {
    const fingerprint = createPlannerFingerprint(buildCompactMonthlyContext(state));
    if (
      state.aiPlanMeta.lastMonthlyFingerprint === fingerprint &&
      state.monthlyPlan.generatedBy === 'gemini' &&
      state.monthlyPlan.monthKey === currentMonthKey
    ) {
      setBanner({
        tone: 'info',
        message:
          'Monthly targets have not changed. Reusing cached Gemini monthly roadmap to protect your budget.',
      });
      return;
    }

    if (monthlyAiRemaining <= 0) {
      setBanner({
        tone: 'warning',
        message:
          'Monthly limit of 1 AI monthly roadmap reached. Adjust chapters directly below or apply the local roadmap.',
        fallbackLabel: 'Apply Local Monthly Roadmap (Demo)',
        onFallback: applyLocalMonthlyFallback,
      });
      return;
    }

    if (aiRequestLockRef.current) return;
    aiRequestLockRef.current = true;
    setAiLoading(true);
    let res;
    try {
      res = await requestGeminiMonthlyPlan(state, weekStartIso, authAccessToken);
    } finally {
      aiRequestLockRef.current = false;
      setAiLoading(false);
    }

    if (res.usage) {
      setUsage(res.usage);
      if (res.usage.records) setUsageRecords(res.usage.records);
    }

    if (!res.ok || !res.data) {
      setBanner({
        tone: 'warning',
        message:
          res.message ??
          'Gemini AI monthly roadmap unavailable right now. Existing targets were kept unchanged.',
        fallbackLabel: 'Retry Gemini',
        onFallback: () => {
          void handleGenerateAiMonthlyPlan();
        },
      });
      return;
    }

    const { plan, recommendation } = res.data;
    setState((prev) => ({
      ...prev,
      monthlyPlan: plan,
      recommendations: [recommendation, ...prev.recommendations].slice(0, 8),
      aiPlanMeta: {
        ...prev.aiPlanMeta,
        monthlyGeneratedMonthKey: currentMonthKey,
        lastMonthlyFingerprint: fingerprint,
      },
    }));

    void refreshAiUsage();
    const baseMsg = res.cached
      ? 'Loaded cached Gemini monthly roadmap (₹0.0000 spent).'
      : `Generated Gemini AI monthly roadmap (est. ₹${(res.costInr ?? 0).toFixed(4)}).`;
    setBanner({
      tone: res.usageRecordWarning ? 'warning' : 'success',
      message: res.usageRecordWarning ? `${baseMsg} (${res.usageRecordWarning})` : baseMsg,
    });
  };

  const handleOpenSmartReplan = () => {
    const proposal = buildSmartReplanProposal(
      state.tasks,
      state.setup,
      weekStartIso,
      todayIso
    );
    setReplanProposal(proposal);
  };

  const handleEnhanceReplanWithAi = async () => {
    if (aiRequestLockRef.current) return;
    aiRequestLockRef.current = true;
    setAiLoading(true);
    let res;
    try {
      res = await requestGeminiSmartReplan(state, weekStartIso, todayIso, authAccessToken);
    } finally {
      aiRequestLockRef.current = false;
      setAiLoading(false);
    }

    if (res.usage) {
      setUsage(res.usage);
      if (res.usage.records) setUsageRecords(res.usage.records);
    }

    if (!res.ok || !res.data) {
      setBanner({
        tone: 'warning',
        message:
          res.message ??
          'Gemini Smart Replan could not complete. Retry or apply the local preview below.',
        fallbackLabel: 'Retry Gemini',
        onFallback: () => {
          void handleEnhanceReplanWithAi();
        },
      });
      return;
    }

    setReplanProposal(res.data.proposal);
    setState((prev) => ({
      ...prev,
      recommendations: [res.data!.recommendation, ...prev.recommendations].slice(0, 8),
    }));
    void refreshAiUsage();
  };

  const handleConfirmSmartReplan = () => {
    if (!replanProposal) return;
    setState((prev) => ({
      ...prev,
      tasks: replanProposal.updatedTasks,
    }));
    setReplanProposal(null);
    setBanner({
      tone: 'success',
      message: `Smart Replan applied: ${replanProposal.movedTasksCount} task(s) balanced without overload.`,
    });
  };

  const handleRequestRecommendation = async (
    actionType: 'backlog_revision_strategy' | 'progress_insights'
  ) => {
    if (aiRequestLockRef.current) return;
    aiRequestLockRef.current = true;
    setAiLoading(true);
    let res;
    try {
      res = await requestGeminiRecommendation(
        actionType,
        state,
        weekStartIso,
        authAccessToken
      );
    } finally {
      aiRequestLockRef.current = false;
      setAiLoading(false);
    }

    if (res.usage) {
      setUsage(res.usage);
      if (res.usage.records) setUsageRecords(res.usage.records);
    }

    if (!res.ok || !res.data) {
      setBanner({
        tone: 'warning',
        message:
          res.message ??
          'Unable to get Gemini AI insights right now. No fake response was saved.',
        fallbackLabel: 'Retry Gemini',
        onFallback: () => {
          void handleRequestRecommendation(actionType);
        },
      });
      return;
    }

    setState((prev) => ({
      ...prev,
      recommendations: [res.data!, ...prev.recommendations].slice(0, 8),
    }));
    setActiveSubTab('analytics');
    void refreshAiUsage();
    const baseMsg = res.cached
      ? 'Loaded cached Gemini advisory (₹0.0000 spent).'
      : `Gemini advisory ready (est. ₹${(res.costInr ?? 0).toFixed(4)}).`;
    setBanner({
      tone: res.usageRecordWarning ? 'warning' : 'success',
      message: res.usageRecordWarning ? `${baseMsg} (${res.usageRecordWarning})` : baseMsg,
    });
  };

  const reportCrudResult = (res: CrudResult<unknown>) => {
    if (!res.ok) {
      if (res.schemaPending) {
        onCloudSyncUpdate?.(
          'schema-pending',
          res.error ?? 'Run the SQL migration in Supabase SQL Editor to activate cloud table sync.'
        );
        return;
      }
      const errMsg = res.error ?? 'Failed to save change to Supabase.';
      onCloudSyncUpdate?.('error', errMsg);
      setBanner({
        tone: 'warning',
        message: `${errMsg} Your change is kept locally in the meantime.`,
      });
      return;
    }
    onCloudSyncUpdate?.('synced', 'AI Study Planner synced with Supabase.');
  };

  const handleToggleTask = (taskId: string) => {
    const existing = state.tasks.find((t) => t.id === taskId);
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      ),
    }));
    if (authUserId && existing) {
      void updateWeeklyTask(authUserId, taskId, {
        completed: !existing.completed,
      }).then(reportCrudResult);
    }
  };

  const handleSaveTask = async (
    task: PlannerTask,
    newUploadPaths: string[] = []
  ): Promise<string | null> => {
    if (authUserId) {
      const res = await createWeeklyTask(authUserId, task);
      reportCrudResult(res);
      if (!res.ok && !res.schemaPending) {
        if (newUploadPaths.length > 0) {
          await deletePrivateFiles(authUserId, newUploadPaths);
        }
        return res.error ?? 'Failed to save study task.';
      }
    }

    setState((prev) => {
      const exists = prev.tasks.some((t) => t.id === task.id);
      return {
        ...prev,
        tasks: exists
          ? prev.tasks.map((t) => (t.id === task.id ? task : t))
          : [...prev.tasks, task],
      };
    });
    return null;
  };

  const handleDeleteTask = (taskId: string) => {
    const target = state.tasks.find((t) => t.id === taskId);
    const attachmentPaths = (target?.attachments ?? []).map((a) => a.path);
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
    if (authUserId) {
      void deleteWeeklyTask(authUserId, taskId, attachmentPaths).then(reportCrudResult);
    }
  };

  const handleRemoveTaskAttachment = async (
    task: PlannerTask,
    att: StoredAttachment
  ): Promise<string | null> => {
    const nextAttachments = (task.attachments ?? []).filter((a) => a.id !== att.id);
    if (authUserId) {
      const res = await updateWeeklyTask(authUserId, task.id, {
        attachments: nextAttachments,
      });
      reportCrudResult(res);
      if (!res.ok && !res.schemaPending) {
        return res.error ?? 'Failed to remove attachment.';
      }
      await deletePrivateFiles(authUserId, [att.path]);
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === task.id ? { ...t, attachments: nextAttachments } : t
      ),
    }));
    return null;
  };

  const handleMoveTaskToDate = (taskId: string, nextDate: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, date: nextDate } : t)),
    }));
    if (authUserId) {
      void updateWeeklyTask(authUserId, taskId, { date: nextDate }).then(reportCrudResult);
    }
  };

  const handleRedistributeBehind = () => {
    const result = redistributeMonthlyFallbehind(state.monthlyPlan, state.tasks, todayIso);
    setState((prev) => ({
      ...prev,
      monthlyPlan: result.monthlyPlan,
      tasks: result.movedTasks,
    }));
    setBanner({
      tone: 'success',
      message:
        result.redistributedCount > 0
          ? `Rebalanced ${result.redistributedCount} overdue task(s) and updated weekly chapter milestones locally.`
          : 'No overdue tasks found — monthly chapter milestones aligned across remaining weeks.',
    });
  };

  const handleAutoSlotBacklog = () => {
    const { newTasks, scheduledCount } = autoSlotBacklogTasks(
      state.backlog,
      state.tasks,
      state.setup,
      weekStartIso
    );
    setState((prev) => ({ ...prev, tasks: newTasks }));
    setBanner({
      tone: scheduledCount > 0 ? 'success' : 'info',
      message:
        scheduledCount > 0
          ? `Slotted ${scheduledCount} pending backlog item(s) into open weekly capacity.`
          : 'All pending backlog items are already slotted or daily study hours are full this week.',
    });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="AI Study Planner"
        subtitle="NEET weekly & monthly planning with ₹5/mo AI cost control"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        rightSlot={
          <button
            type="button"
            onClick={() => setPersonalizeOpen((prev) => !prev)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden sm:inline">Personalize</span>
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Status / Fallback / Budget Notice */}
          {banner && (
            <div
              role="status"
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                banner.tone === 'warning'
                  ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : banner.tone === 'success'
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-indigo-50/90 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {banner.tone === 'warning' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{banner.message}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {banner.onFallback && banner.fallbackLabel && (
                  <button
                    type="button"
                    onClick={banner.onFallback}
                    className="min-h-[34px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#111726] border border-current/20 font-semibold cursor-pointer"
                  >
                    {banner.fallbackLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  aria-label="Dismiss notice"
                  className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Onboarding & Personalization Drawer */}
          {personalizeOpen && (
            <PlannerOnboardingModal
              initialSetup={state.setup}
              isFirstRun={!state.setup.onboardingCompleted}
              onSave={handleSaveOnboarding}
              onClose={() => setPersonalizeOpen(false)}
            />
          )}

          {/* Planner Sub-Navigation (Weekly, Monthly, Goals, Backlog, Revision, Analytics) */}
          <div
            role="tablist"
            aria-label="AI Study Planner sections"
            className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto"
          >
            {PLANNER_SUBTABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeSubTab === 'weekly' && (
            <PlannerWeeklyView
              authUserId={authUserId}
              state={state}
              weekStartIso={weekStartIso}
              aiLoading={aiLoading}
              weeklyAiRemaining={weeklyAiRemaining}
              onShiftWeek={(delta) => setWeekStartIso((prev) => addDaysIso(prev, delta))}
              onToggleTask={handleToggleTask}
              onSaveTask={handleSaveTask}
              onDeleteTask={handleDeleteTask}
              onRemoveTaskAttachment={handleRemoveTaskAttachment}
              onMoveTaskToDate={handleMoveTaskToDate}
              onUpdateWeeklyTargets={(weeklyTargets) =>
                setState((prev) => ({ ...prev, weeklyTargets }))
              }
              onGenerateAiWeeklyPlan={handleGenerateAiWeeklyPlan}
              onOpenSmartReplan={handleOpenSmartReplan}
              replanProposal={replanProposal}
              onConfirmSmartReplan={handleConfirmSmartReplan}
              onEnhanceReplanWithAi={handleEnhanceReplanWithAi}
              onDismissSmartReplan={() => setReplanProposal(null)}
            />
          )}

          {activeSubTab === 'monthly' && (
            <PlannerMonthlyView
              state={state}
              aiLoading={aiLoading}
              monthlyAiRemaining={monthlyAiRemaining}
              onUpdateMonthlyPlan={(monthlyPlan: MonthlyTargetPlan) =>
                setState((prev) => ({ ...prev, monthlyPlan }))
              }
              onRedistributeBehind={handleRedistributeBehind}
              onGenerateAiMonthlyPlan={handleGenerateAiMonthlyPlan}
              onToggleTask={handleToggleTask}
            />
          )}

          {activeSubTab === 'goals' && (
            <PlannerGoalsView
              state={state}
              weekStartIso={weekStartIso}
              aiLoading={aiLoading}
              onUpdateGoalTarget={(goalId, target) => {
                const existing = state.goals.find((g) => g.id === goalId);
                setState((prev) => ({
                  ...prev,
                  goals: prev.goals.map((g) => (g.id === goalId ? { ...g, target } : g)),
                }));
                if (authUserId && existing) {
                  void upsertStudyGoal(authUserId, { ...existing, target }).then(
                    reportCrudResult
                  );
                }
              }}
              onRequestAiGoalAdvice={() => handleRequestRecommendation('progress_insights')}
            />
          )}

          {activeSubTab === 'backlog' && (
            <PlannerBacklogView
              authUserId={authUserId}
              backlog={state.backlog}
              aiLoading={aiLoading}
              strategyRemaining={strategyRemaining}
              onAddBacklog={async (item: BacklogItem) => {
                if (authUserId) {
                  const res = await createBacklogItem(authUserId, item);
                  reportCrudResult(res);
                  if (!res.ok && !res.schemaPending) {
                    const paths = (item.attachments ?? []).map((a) => a.path);
                    if (paths.length > 0) {
                      await deletePrivateFiles(authUserId, paths);
                    }
                    return res.error ?? 'Failed to save backlog item.';
                  }
                }
                setState((prev) => ({ ...prev, backlog: [item, ...prev.backlog] }));
                return null;
              }}
              onToggleBacklog={(id) => {
                const existing = state.backlog.find((b) => b.id === id);
                setState((prev) => ({
                  ...prev,
                  backlog: prev.backlog.map((b) =>
                    b.id === id ? { ...b, completed: !b.completed } : b
                  ),
                }));
                if (authUserId && existing) {
                  void updateBacklogItem(authUserId, id, {
                    completed: !existing.completed,
                  }).then(reportCrudResult);
                }
              }}
              onUpdatePriority={(id: string, priority: TaskPriority) => {
                setState((prev) => ({
                  ...prev,
                  backlog: prev.backlog.map((b) =>
                    b.id === id ? { ...b, priority } : b
                  ),
                }));
                if (authUserId) {
                  void updateBacklogItem(authUserId, id, { priority }).then(
                    reportCrudResult
                  );
                }
              }}
              onRescheduleBacklog={(id, dueDate) => {
                setState((prev) => ({
                  ...prev,
                  backlog: prev.backlog.map((b) => (b.id === id ? { ...b, dueDate } : b)),
                }));
                if (authUserId) {
                  void updateBacklogItem(authUserId, id, { dueDate }).then(
                    reportCrudResult
                  );
                }
              }}
              onDeleteBacklog={(id) => {
                const target = state.backlog.find((b) => b.id === id);
                const attachmentPaths = (target?.attachments ?? []).map((a) => a.path);
                setState((prev) => ({
                  ...prev,
                  backlog: prev.backlog.filter((b) => b.id !== id),
                }));
                if (authUserId) {
                  void deleteBacklogItem(authUserId, id, attachmentPaths).then(
                    reportCrudResult
                  );
                }
              }}
              onRemoveBacklogAttachment={async (item, att) => {
                const nextAttachments = (item.attachments ?? []).filter(
                  (a) => a.id !== att.id
                );
                if (authUserId) {
                  const res = await updateBacklogItem(authUserId, item.id, {
                    attachments: nextAttachments,
                  });
                  reportCrudResult(res);
                  if (!res.ok && !res.schemaPending) {
                    return res.error ?? 'Failed to remove attachment.';
                  }
                  await deletePrivateFiles(authUserId, [att.path]);
                }
                setState((prev) => ({
                  ...prev,
                  backlog: prev.backlog.map((b) =>
                    b.id === item.id ? { ...b, attachments: nextAttachments } : b
                  ),
                }));
                return null;
              }}
              onAutoSlotWeek={handleAutoSlotBacklog}
              onAnalyzeBacklogAi={() =>
                handleRequestRecommendation('backlog_revision_strategy')
              }
            />
          )}

          {activeSubTab === 'revision' && (
            <PlannerRevisionView
              revisions={state.revisions}
              aiLoading={aiLoading}
              strategyRemaining={strategyRemaining}
              onCompleteRevision={(id) => {
                const existing = state.revisions.find((r) => r.id === id);
                const nextEntry = existing ? scheduleNextRevision(existing, todayIso) : null;
                setState((prev) => ({
                  ...prev,
                  revisions: prev.revisions.map((r) =>
                    r.id === id ? nextEntry ?? scheduleNextRevision(r, todayIso) : r
                  ),
                }));
                if (authUserId && nextEntry) {
                  void upsertRevisionEntry(authUserId, nextEntry).then(reportCrudResult);
                }
              }}
              onAddRevisionChapter={(chapterId, isWeak) => {
                const chap = NEET_SYLLABUS_CATALOG.find((c) => c.id === chapterId);
                if (!chap) return;
                const existing = state.revisions.find((r) => r.chapterId === chapterId);
                const nextEntry = existing
                  ? {
                      ...existing,
                      nextRevisionDate: todayIso,
                      isWeakChapter: isWeak,
                    }
                  : {
                      id: `rev-${Date.now().toString(36)}`,
                      chapterId: chap.id,
                      title: chap.title,
                      subject: chap.subject,
                      stage: 1 as const,
                      nextRevisionDate: todayIso,
                      isWeakChapter: isWeak,
                      completedCount: 0,
                    };

                setState((prev) => {
                  const hasChapter = prev.revisions.some((r) => r.chapterId === chapterId);
                  if (hasChapter) {
                    return {
                      ...prev,
                      revisions: prev.revisions.map((r) =>
                        r.chapterId === chapterId ? nextEntry : r
                      ),
                    };
                  }
                  return {
                    ...prev,
                    revisions: [nextEntry, ...prev.revisions],
                  };
                });

                if (authUserId) {
                  void upsertRevisionEntry(authUserId, nextEntry).then(reportCrudResult);
                }
              }}
              onToggleWeakRevision={(id) => {
                const existing = state.revisions.find((r) => r.id === id);
                const nextEntry = existing
                  ? { ...existing, isWeakChapter: !existing.isWeakChapter }
                  : null;
                setState((prev) => ({
                  ...prev,
                  revisions: prev.revisions.map((r) =>
                    r.id === id ? { ...r, isWeakChapter: !r.isWeakChapter } : r
                  ),
                }));
                if (authUserId && nextEntry) {
                  void upsertRevisionEntry(authUserId, nextEntry).then(reportCrudResult);
                }
              }}
              onRequestAiRevisionStrategy={() =>
                handleRequestRecommendation('backlog_revision_strategy')
              }
            />
          )}

          {activeSubTab === 'analytics' && (
            <PlannerAnalyticsView
              state={state}
              weekStartIso={weekStartIso}
              usage={usage}
              usageRecords={usageRecords}
              usageLoading={usageLoading}
              usageError={usageError}
              aiLoading={aiLoading}
              onGenerateInsights={() => handleRequestRecommendation('progress_insights')}
            />
          )}
        </div>
      </div>
    </div>
  );
}
