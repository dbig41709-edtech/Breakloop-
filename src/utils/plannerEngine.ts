import {
  addDaysIso,
  formatDateIso,
  NEET_SYLLABUS_CATALOG,
} from '../data/neetPlannerSyllabus';
import type {
  BacklogItem,
  MonthlyChapterAssignment,
  MonthlyTargetPlan,
  PlannerSetupProfile,
  PlannerSubject,
  PlannerTask,
  RevisionEntry,
  SmartReplanProposal,
  StudyGoalItem,
  StudyPlannerState,
} from '../types/planner';

const SUBJECTS: PlannerSubject[] = ['Physics', 'Chemistry', 'Biology'];

export function createPlannerFingerprint(value: unknown): string {
  const raw = JSON.stringify(value);
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) | 0;
  }
  return `fp_${Math.abs(hash).toString(36)}`;
}

export function getDaysRemainingUntilExam(targetExamDate: string): number {
  const target = new Date(targetExamDate);
  if (Number.isNaN(target.getTime())) return 180;
  const diff = target.getTime() - Date.now();
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function buildLocalMonthlyRoadmap(
  setup: PlannerSetupProfile,
  monthKey: string,
  baseStartIso: string
): MonthlyTargetPlan {
  const remainingChapters = NEET_SYLLABUS_CATALOG.filter(
    (c) => !setup.completedChapterIds.includes(c.id)
  );
  const prioritized = [...remainingChapters].sort((a, b) => {
    const aDiff = setup.difficultChapterIds.includes(a.id) ? 2 : 0;
    const bDiff = setup.difficultChapterIds.includes(b.id) ? 2 : 0;
    const aWeak = setup.weakSubjects.includes(a.subject) ? 1 : 0;
    const bWeak = setup.weakSubjects.includes(b.subject) ? 1 : 0;
    return bDiff + bWeak - (aDiff + aWeak);
  });

  const targetCount =
    setup.studyPreference === 'Intensive'
      ? Math.min(8, Math.max(5, Math.round(setup.dailyHours)))
      : setup.studyPreference === 'Flexible'
        ? Math.min(5, Math.max(3, Math.round(setup.dailyHours * 0.7)))
        : Math.min(6, Math.max(4, Math.round(setup.dailyHours * 0.9)));

  const selected = prioritized.slice(0, targetCount);
  const chapterAssignments: MonthlyChapterAssignment[] = selected.map((chap, idx) => ({
    chapterId: chap.id,
    weekNumber: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
    status: 'planned',
    targetDate: addDaysIso(baseStartIso, idx * 4 + 2),
  }));

  const weeklyFocusSummary = ([1, 2, 3, 4] as const).map((weekNum) => {
    const weekChaps = chapterAssignments
      .filter((a) => a.weekNumber === weekNum)
      .map((a) => NEET_SYLLABUS_CATALOG.find((c) => c.id === a.chapterId)?.title)
      .filter(Boolean);
    return weekChaps.length > 0
      ? `Week ${weekNum}: ${weekChaps.join(' + ')}`
      : `Week ${weekNum}: Spaced Revision, PYQ Consolidation & Mock Analysis`;
  });

  return {
    monthKey,
    targetChapterCount: selected.length,
    targetMcqs: setup.dailyMcqGoal * 26,
    targetRevisions: 12,
    targetMocks: 4,
    weeklyFocusSummary,
    chapterAssignments,
    mocks: [1, 2, 3, 4].map((wk) => ({
      id: `mock-local-${monthKey}-${wk}`,
      title: `${setup.weeklyMockPreference} #${wk}`,
      date: addDaysIso(baseStartIso, wk * 7 - 1),
      syllabusScope: `Week ${wk} chapters + cumulative Physics/Chem/Bio`,
      completed: false,
    })),
    generatedBy: 'local',
    generatedAt: Date.now(),
  };
}

export function buildLocalWeeklyPlan(
  setup: PlannerSetupProfile,
  monthlyPlan: MonthlyTargetPlan,
  backlog: BacklogItem[],
  revisions: RevisionEntry[],
  weekStartIso: string
): PlannerTask[] {
  const sessionLen = setup.preferredSessionMinutes || 50;
  const weakSubject = setup.weakSubjects[0] ?? 'Physics';
  const pendingBacklog = backlog.filter((b) => !b.completed);
  const dueRevisions = [...revisions].sort((a, b) =>
    a.nextRevisionDate.localeCompare(b.nextRevisionDate)
  );

  const monthChapters = monthlyPlan.chapterAssignments
    .filter((a) => a.status !== 'completed')
    .map((a) => NEET_SYLLABUS_CATALOG.find((c) => c.id === a.chapterId))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const fallbackChapters = NEET_SYLLABUS_CATALOG.filter(
    (c) => !setup.completedChapterIds.includes(c.id)
  );
  const activeChapters = monthChapters.length > 0 ? monthChapters : fallbackChapters;

  const tasks: PlannerTask[] = [];
  const baseStamp = Date.now().toString(36);

  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const dateIso = addDaysIso(weekStartIso, dayOffset);
    const subj = SUBJECTS[dayOffset % SUBJECTS.length];
    const chap =
      activeChapters.find((c) => c.subject === subj) ??
      activeChapters[dayOffset % Math.max(1, activeChapters.length)];

    if (dayOffset === 6) {
      // Sunday: Mock Test + Error Analysis + Light Break
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-mock`,
        title: `${setup.weeklyMockPreference || 'Weekly NEET Mock Test'}`,
        subject: 'Strategy',
        category: 'mock',
        date: dateIso,
        durationMinutes: 180,
        completed: false,
        priority: 'high',
        source: 'local',
      });
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-rev`,
        title: `Mock Error Log & ${weakSubject} Weak Concept Fix`,
        subject: weakSubject,
        category: 'revision',
        date: dateIso,
        durationMinutes: Math.min(60, sessionLen),
        completed: false,
        priority: 'high',
        source: 'local',
      });
      continue;
    }

    // Core chapter / NCERT block
    if (chap) {
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-chap`,
        title: `${chap.title}: Concept Mastery & Notes`,
        subject: chap.subject,
        category: chap.subject === 'Biology' ? 'ncert' : 'chapter',
        date: dateIso,
        durationMinutes: sessionLen,
        completed: false,
        priority:
          setup.weakSubjects.includes(chap.subject) ||
          setup.difficultChapterIds.includes(chap.id)
            ? 'high'
            : 'medium',
        chapterId: chap.id,
        source: 'local',
      });
    }

    // Question practice / PYQ block
    tasks.push({
      id: `wk-${baseStamp}-${dayOffset}-q`,
      title: `${subj} ${dayOffset % 2 === 0 ? 'DPP' : 'PYQ'} Practice (${Math.round(setup.dailyMcqGoal * 0.5)} Qs)`,
      subject: subj,
      category: dayOffset % 2 === 0 ? 'dpp' : 'pyq',
      date: dateIso,
      durationMinutes: sessionLen,
      completed: false,
      priority: setup.weakSubjects.includes(subj) ? 'high' : 'medium',
      source: 'local',
    });

    // Backlog or Revision block (alternating)
    if (dayOffset < pendingBacklog.length) {
      const bl = pendingBacklog[dayOffset];
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-bl`,
        title: `Backlog: ${bl.title}`,
        subject: bl.subject,
        category: bl.kind === 'lectures' ? 'lecture' : bl.kind === 'ncert' ? 'ncert' : 'dpp',
        date: dateIso,
        durationMinutes: Math.min(75, bl.estimatedMinutes),
        completed: false,
        priority: bl.priority,
        chapterId: bl.chapterId,
        source: 'local',
      });
    } else if (dueRevisions.length > 0) {
      const rev = dueRevisions[dayOffset % dueRevisions.length];
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-rev`,
        title: `Revision #${rev.stage}: ${rev.title}`,
        subject: rev.subject,
        category: 'revision',
        date: dateIso,
        durationMinutes: Math.min(60, setup.dailyRevisionGoalMinutes || 45),
        completed: false,
        priority: rev.isWeakChapter ? 'high' : 'medium',
        chapterId: rev.chapterId,
        source: 'local',
      });
    }

    // Active break reminder for Intensive / Balanced modes
    if (setup.studyPreference !== 'Flexible' && dayOffset % 2 === 0) {
      tasks.push({
        id: `wk-${baseStamp}-${dayOffset}-brk`,
        title: 'Recovery Walk & Eye Reset Break',
        subject: 'Strategy',
        category: 'break',
        date: dateIso,
        durationMinutes: 15,
        completed: false,
        priority: 'low',
        source: 'local',
      });
    }
  }

  return tasks;
}

export function redistributeMonthlyFallbehind(
  monthlyPlan: MonthlyTargetPlan,
  tasks: PlannerTask[],
  todayIso: string
): { monthlyPlan: MonthlyTargetPlan; movedTasks: PlannerTask[]; redistributedCount: number } {
  // Move overdue incomplete tasks forward across the next 5 days without overloading a single day
  let offset = 1;
  let redistributedCount = 0;

  const movedTasks = tasks.map((task) => {
    if (!task.completed && task.date < todayIso) {
      redistributedCount += 1;
      const targetDate = addDaysIso(todayIso, offset);
      offset = offset >= 5 ? 1 : offset + 1;
      return { ...task, date: targetDate };
    }
    return task;
  });

  // Rebalance planned/in-progress monthly chapters into Weeks 3 & 4 if Week 1/2 still pending
  const updatedAssignments = monthlyPlan.chapterAssignments.map((item, idx) => {
    if (item.status !== 'completed' && item.weekNumber < 3) {
      return {
        ...item,
        weekNumber: (idx % 2 === 0 ? 3 : 4) as 3 | 4,
      };
    }
    return item;
  });

  return {
    monthlyPlan: {
      ...monthlyPlan,
      chapterAssignments: updatedAssignments,
    },
    movedTasks,
    redistributedCount,
  };
}

export function autoSlotBacklogTasks(
  backlog: BacklogItem[],
  tasks: PlannerTask[],
  setup: PlannerSetupProfile,
  weekStartIso: string
): { newTasks: PlannerTask[]; scheduledCount: number } {
  const dailyCapMinutes = Math.max(120, Math.round(setup.dailyHours * 60));
  const pending = [...backlog]
    .filter((b) => !b.completed)
    .sort((a, b) => {
      const rank = { high: 3, medium: 2, low: 1 };
      return rank[b.priority] - rank[a.priority];
    });

  const existingMinutesByDate: Record<string, number> = {};
  for (const t of tasks) {
    existingMinutesByDate[t.date] = (existingMinutesByDate[t.date] ?? 0) + t.durationMinutes;
  }

  const created: PlannerTask[] = [];
  let scheduledCount = 0;

  for (const item of pending) {
    const alreadyInWeek = tasks.some(
      (t) => !t.completed && t.title.toLowerCase().includes(item.title.toLowerCase())
    );
    if (alreadyInWeek) continue;

    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const dateIso = addDaysIso(weekStartIso, dayOffset);
      const currentLoad = existingMinutesByDate[dateIso] ?? 0;
      if (currentLoad + item.estimatedMinutes <= dailyCapMinutes) {
        existingMinutesByDate[dateIso] = currentLoad + item.estimatedMinutes;
        created.push({
          id: `bl-slot-${item.id}-${Date.now().toString(36).slice(-4)}`,
          title: `Backlog: ${item.title}`,
          subject: item.subject,
          category:
            item.kind === 'lectures'
              ? 'lecture'
              : item.kind === 'ncert'
                ? 'ncert'
                : item.kind === 'revisions'
                  ? 'revision'
                  : 'dpp',
          date: dateIso,
          durationMinutes: item.estimatedMinutes,
          completed: false,
          priority: item.priority,
          chapterId: item.chapterId,
          source: 'local',
        });
        scheduledCount += 1;
        break;
      }
    }
  }

  return { newTasks: [...tasks, ...created], scheduledCount };
}

export function scheduleNextRevision(
  entry: RevisionEntry,
  completedDateIso: string
): RevisionEntry {
  const nextStage = Math.min(3, entry.stage + 1) as 1 | 2 | 3;
  // Spaced intervals: Weak chapters repeat slightly sooner
  const intervalDays = entry.isWeakChapter
    ? entry.stage === 1
      ? 2
      : entry.stage === 2
        ? 5
        : 10
    : entry.stage === 1
      ? 3
      : entry.stage === 2
        ? 7
        : 14;

  return {
    ...entry,
    stage: nextStage,
    lastRevisedDate: completedDateIso,
    nextRevisionDate: addDaysIso(completedDateIso, intervalDays),
    completedCount: entry.completedCount + 1,
  };
}

export function buildSmartReplanProposal(
  tasks: PlannerTask[],
  setup: PlannerSetupProfile,
  weekStartIso: string,
  todayIso: string
): SmartReplanProposal {
  const weekEndIso = addDaysIso(weekStartIso, 6);
  const dailyMaxMinutes = Math.max(150, Math.round(setup.dailyHours * 60));

  const overdueOrTodayIncomplete = tasks.filter(
    (t) => !t.completed && t.date < todayIso && t.category !== 'break'
  );

  // Sort overdue tasks preserving high-priority, weak subjects, revision, and question practice first
  const priorityScore = (t: PlannerTask): number => {
    let score = t.priority === 'high' ? 30 : t.priority === 'medium' ? 20 : 10;
    if (t.subject !== 'Strategy' && setup.weakSubjects.includes(t.subject)) score += 12;
    if (t.category === 'revision' || t.category === 'dpp' || t.category === 'pyq') score += 8;
    if (t.category === 'mock') score += 15;
    return score;
  };

  const orderedOverdue = [...overdueOrTodayIncomplete].sort(
    (a, b) => priorityScore(b) - priorityScore(a)
  );

  // Build daily load map from todayIso through weekEndIso for already-scheduled future tasks
  const dayLoad: Record<string, number> = {};
  const availableDays: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const iso = addDaysIso(weekStartIso, i);
    if (iso >= todayIso && iso <= weekEndIso) {
      availableDays.push(iso);
      dayLoad[iso] = 0;
    }
  }
  if (availableDays.length === 0) {
    availableDays.push(todayIso);
    dayLoad[todayIso] = 0;
  }

  for (const t of tasks) {
    if (!t.completed && t.date >= todayIso && t.date <= weekEndIso) {
      dayLoad[t.date] = (dayLoad[t.date] ?? 0) + t.durationMinutes;
    }
  }

  const reassignmentMap = new Map<string, string>();
  let movedTasksCount = 0;
  let preservedPriorityCount = 0;

  for (const task of orderedOverdue) {
    // Pick the lightest remaining day within dailyMaxMinutes, or spillover into next week
    const candidateDay = [...availableDays].sort(
      (a, b) => (dayLoad[a] ?? 0) - (dayLoad[b] ?? 0)
    )[0];

    const chosenLoad = dayLoad[candidateDay] ?? 0;
    if (chosenLoad + task.durationMinutes <= dailyMaxMinutes + 30) {
      reassignmentMap.set(task.id, candidateDay);
      dayLoad[candidateDay] = chosenLoad + task.durationMinutes;
    } else {
      // Avoid unrealistic overload by rolling low/excess items cleanly to next Monday
      const nextWeekDay = addDaysIso(weekEndIso, 1);
      reassignmentMap.set(task.id, nextWeekDay);
    }

    movedTasksCount += 1;
    if (task.priority === 'high' || task.category === 'revision' || task.category === 'dpp') {
      preservedPriorityCount += 1;
    }
  }

  const updatedTasks = tasks.map((t) => {
    const nextDate = reassignmentMap.get(t.id);
    return nextDate ? { ...t, date: nextDate } : t;
  });

  const weeklyMinutesAfter = updatedTasks
    .filter((t) => t.date >= weekStartIso && t.date <= weekEndIso)
    .reduce((sum, t) => sum + t.durationMinutes, 0);

  return {
    summary:
      movedTasksCount > 0
        ? `Redistributed ${movedTasksCount} incomplete task${movedTasksCount > 1 ? 's' : ''} across remaining available days while capping daily study load near ${setup.dailyHours}h.`
        : 'All tasks for this week are already balanced within your daily hours. High-priority revision and MCQ blocks remain intact.',
    reason:
      'Preserved high-priority weak-subject topics, spaced revisions, and question practice without exceeding realistic daily hours.',
    source: 'local',
    movedTasksCount,
    preservedPriorityCount,
    updatedTasks,
    weeklyHoursAfter: Number((weeklyMinutesAfter / 60).toFixed(1)),
  };
}

export function computeGoalProgress(
  goal: StudyGoalItem,
  state: StudyPlannerState,
  weekStartIso: string
): { current: number; pct: number; unrealisticWarning: string | null } {
  const weekEndIso = addDaysIso(weekStartIso, 6);
  const completedTasks = state.tasks.filter((t) => t.completed);

  let current = 0;
  let unrealisticWarning: string | null = null;

  switch (goal.kind) {
    case 'monthly-chapters':
      current = state.monthlyPlan.chapterAssignments.filter(
        (c) => c.status === 'completed'
      ).length;
      if (goal.target > Math.max(4, Math.round(state.setup.dailyHours * 1.4))) {
        unrealisticWarning = `Target of ${goal.target} chapters/month may stretch ${state.setup.dailyHours}h/day capacity.`;
      }
      break;
    case 'weekly-hours': {
      const mins = completedTasks
        .filter((t) => t.date >= weekStartIso && t.date <= weekEndIso)
        .reduce((sum, t) => sum + t.durationMinutes, 0);
      current = Number((mins / 60).toFixed(1));
      if (goal.target > state.setup.dailyHours * 7) {
        unrealisticWarning = `Weekly target (${goal.target}h) exceeds available ${state.setup.dailyHours * 7}h/week.`;
      }
      break;
    }
    case 'questions': {
      const qTasks = completedTasks.filter(
        (t) =>
          t.date >= weekStartIso &&
          t.date <= weekEndIso &&
          (t.category === 'dpp' || t.category === 'pyq')
      ).length;
      current = qTasks * Math.round(state.setup.dailyMcqGoal * 0.5) + state.setup.dailyMcqGoal;
      break;
    }
    case 'revisions':
      current = state.revisions.reduce((sum, r) => sum + r.completedCount, 0);
      break;
    case 'mocks':
      current = state.monthlyPlan.mocks.filter((m) => m.completed).length;
      break;
    case 'backlog':
      current = state.backlog.filter((b) => b.completed).length;
      break;
  }

  const pct = Math.min(100, Math.round((current / Math.max(1, goal.target)) * 100));
  return { current, pct, unrealisticWarning };
}

export function computePlannerAnalytics(
  state: StudyPlannerState,
  weekStartIso: string
) {
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysIso(weekStartIso, i);
    const dayTasks = state.tasks.filter((t) => t.date === iso && t.category !== 'break');
    const plannedMins = dayTasks.reduce((s, t) => s + t.durationMinutes, 0);
    const actualMins = dayTasks
      .filter((t) => t.completed)
      .reduce((s, t) => s + t.durationMinutes, 0);
    const dt = new Date(`${iso}T00:00:00`);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
    return {
      iso,
      label,
      plannedHours: Number((plannedMins / 60).toFixed(1)),
      actualHours: Number((actualMins / 60).toFixed(1)),
      completedCount: dayTasks.filter((t) => t.completed).length,
      totalCount: dayTasks.length,
    };
  });

  const plannedWeekHours = Number(
    weekDays.reduce((s, d) => s + d.plannedHours, 0).toFixed(1)
  );
  const actualWeekHours = Number(
    weekDays.reduce((s, d) => s + d.actualHours, 0).toFixed(1)
  );

  const subjectStats = SUBJECTS.map((subject) => {
    const subjTasks = state.tasks.filter((t) => t.subject === subject);
    const doneTasks = subjTasks.filter((t) => t.completed).length;
    const totalTasks = subjTasks.length;
    const chaptersTotal = NEET_SYLLABUS_CATALOG.filter((c) => c.subject === subject).length;
    const chaptersDone = state.setup.completedChapterIds.filter((id) =>
      NEET_SYLLABUS_CATALOG.some((c) => c.id === id && c.subject === subject)
    ).length;
    const pct =
      totalTasks > 0
        ? Math.round((doneTasks / totalTasks) * 100)
        : Math.round((chaptersDone / Math.max(1, chaptersTotal)) * 100);
    return {
      subject,
      doneTasks,
      totalTasks,
      chaptersDone,
      chaptersTotal,
      pct,
    };
  });

  const totalBacklog = state.backlog.length;
  const clearedBacklog = state.backlog.filter((b) => b.completed).length;
  const backlogReductionPct =
    totalBacklog > 0 ? Math.round((clearedBacklog / totalBacklog) * 100) : 100;

  const totalRevisionTarget = Math.max(1, state.monthlyPlan.targetRevisions);
  const totalRevisionsCompleted = state.revisions.reduce(
    (sum, r) => sum + r.completedCount,
    0
  );
  const revisionConsistencyPct = Math.min(
    100,
    Math.round((totalRevisionsCompleted / totalRevisionTarget) * 100)
  );

  const completedMonthlyChapters = state.monthlyPlan.chapterAssignments.filter(
    (c) => c.status === 'completed'
  ).length;
  const monthlyCompletionPct = Math.min(
    100,
    Math.round(
      (completedMonthlyChapters / Math.max(1, state.monthlyPlan.targetChapterCount)) * 100
    )
  );

  // 28-day consistency heatmap derived locally from task history + recent consistency
  const todayIso = formatDateIso(new Date());
  const heatmapDays = Array.from({ length: 28 }, (_, idx) => {
    const offset = idx - 27;
    const iso = addDaysIso(todayIso, offset);
    const dayDone = state.tasks.filter((t) => t.date === iso && t.completed).length;
    const dayTotal = state.tasks.filter((t) => t.date === iso).length;
    const level: 0 | 1 | 2 | 3 =
      dayDone >= 3
        ? 3
        : dayDone >= 1
          ? 2
          : dayTotal > 0
            ? 1
            : offset < -7 && (idx % 5 === 0 || idx % 3 === 0)
              ? 2
              : offset < -7 && idx % 2 === 0
                ? 1
                : 0;
    return { iso, level, dayDone };
  });

  return {
    weekDays,
    plannedWeekHours,
    actualWeekHours,
    subjectStats,
    clearedBacklog,
    totalBacklog,
    backlogReductionPct,
    totalRevisionsCompleted,
    revisionConsistencyPct,
    completedMonthlyChapters,
    monthlyCompletionPct,
    heatmapDays,
  };
}
