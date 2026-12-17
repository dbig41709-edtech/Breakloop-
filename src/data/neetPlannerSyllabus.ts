import type {
  BacklogItem,
  MonthlyTargetPlan,
  NeetSyllabusChapter,
  PlannerSetupProfile,
  PlannerTask,
  RevisionEntry,
  StudyGoalItem,
  StudyPlannerState,
} from '../types/planner';

export const NEET_SYLLABUS_CATALOG: NeetSyllabusChapter[] = [
  // Physics (8 core NEET chapters)
  {
    id: 'phy-kinematics',
    subject: 'Physics',
    title: 'Motion in a Straight Line & Plane',
    ncertUnit: 'Class 11 · Mechanics',
    weightage: 'High',
    recommendedHours: 5,
  },
  {
    id: 'phy-laws-motion',
    subject: 'Physics',
    title: 'Laws of Motion & Friction',
    ncertUnit: 'Class 11 · Mechanics',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'phy-rotational',
    subject: 'Physics',
    title: 'System of Particles & Rotational Motion',
    ncertUnit: 'Class 11 · Mechanics',
    weightage: 'High',
    recommendedHours: 8,
  },
  {
    id: 'phy-thermodynamics',
    subject: 'Physics',
    title: 'Thermal Properties & Thermodynamics',
    ncertUnit: 'Class 11 · Heat',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'phy-electrostatics',
    subject: 'Physics',
    title: 'Electrostatics & Capacitance',
    ncertUnit: 'Class 12 · Electricity',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'phy-current-electricity',
    subject: 'Physics',
    title: 'Current Electricity & Circuits',
    ncertUnit: 'Class 12 · Electricity',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'phy-optics',
    subject: 'Physics',
    title: 'Ray & Wave Optics',
    ncertUnit: 'Class 12 · Optics',
    weightage: 'High',
    recommendedHours: 8,
  },
  {
    id: 'phy-modern',
    subject: 'Physics',
    title: 'Dual Nature, Atoms & Semiconductors',
    ncertUnit: 'Class 12 · Modern Physics',
    weightage: 'High',
    recommendedHours: 6,
  },

  // Chemistry (8 core NEET chapters)
  {
    id: 'chem-mole-atomic',
    subject: 'Chemistry',
    title: 'Mole Concept & Atomic Structure',
    ncertUnit: 'Class 11 · Physical',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'chem-bonding',
    subject: 'Chemistry',
    title: 'Chemical Bonding & Molecular Structure',
    ncertUnit: 'Class 11 · Inorganic',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'chem-equilibrium',
    subject: 'Chemistry',
    title: 'Chemical & Ionic Equilibrium',
    ncertUnit: 'Class 11 · Physical',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'chem-goc',
    subject: 'Chemistry',
    title: 'GOC & Reaction Mechanisms',
    ncertUnit: 'Class 11 · Organic',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'chem-electrochemistry',
    subject: 'Chemistry',
    title: 'Electrochemistry & Chemical Kinetics',
    ncertUnit: 'Class 12 · Physical',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'chem-coordination',
    subject: 'Chemistry',
    title: 'd/f-Block & Coordination Compounds',
    ncertUnit: 'Class 12 · Inorganic',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'chem-organic',
    subject: 'Chemistry',
    title: 'Haloalkanes, Alcohols & Carbonyls',
    ncertUnit: 'Class 12 · Organic',
    weightage: 'High',
    recommendedHours: 8,
  },
  {
    id: 'chem-biomolecules',
    subject: 'Chemistry',
    title: 'Amines & Biomolecules',
    ncertUnit: 'Class 12 · Organic',
    weightage: 'Medium',
    recommendedHours: 4,
  },

  // Biology (8 core NEET chapters)
  {
    id: 'bio-cell',
    subject: 'Biology',
    title: 'Cell: Unit of Life & Cell Cycle',
    ncertUnit: 'Class 11 · Cell Biology',
    weightage: 'High',
    recommendedHours: 5,
  },
  {
    id: 'bio-plant-phys',
    subject: 'Biology',
    title: 'Photosynthesis & Plant Respiration',
    ncertUnit: 'Class 11 · Plant Physiology',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'bio-physiology',
    subject: 'Biology',
    title: 'Breathing, Circulation & Neural Control',
    ncertUnit: 'Class 11 · Human Physiology',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'bio-reproduction',
    subject: 'Biology',
    title: 'Human Reproduction & Flowering Plants',
    ncertUnit: 'Class 12 · Reproduction',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'bio-inheritance',
    subject: 'Biology',
    title: 'Principles of Inheritance & Variation',
    ncertUnit: 'Class 12 · Genetics',
    weightage: 'High',
    recommendedHours: 6,
  },
  {
    id: 'bio-genetics',
    subject: 'Biology',
    title: 'Molecular Basis of Inheritance',
    ncertUnit: 'Class 12 · Genetics',
    weightage: 'High',
    recommendedHours: 7,
  },
  {
    id: 'bio-biotech',
    subject: 'Biology',
    title: 'Biotechnology: Principles & Applications',
    ncertUnit: 'Class 12 · Biotechnology',
    weightage: 'High',
    recommendedHours: 5,
  },
  {
    id: 'bio-ecology',
    subject: 'Biology',
    title: 'Organisms, Populations & Ecosystems',
    ncertUnit: 'Class 12 · Ecology',
    weightage: 'Medium',
    recommendedHours: 4,
  },
];

export function formatDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKeyFromDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return formatDateIso(dt);
}

export function getStartOfWeekIso(reference: Date = new Date()): string {
  const day = reference.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() + diffToMon
  );
  return formatDateIso(monday);
}

export const DEFAULT_PLANNER_SETUP: PlannerSetupProfile = {
  onboardingCompleted: false,
  targetExam: 'NEET',
  targetExamDate: '2027-05-02',
  dailyHours: 6,
  coachingTiming: 'Morning 8:00 AM – 1:00 PM',
  wakeTime: '06:00',
  sleepTime: '23:00',
  syllabusCompletionPct: 48,
  completedChapterIds: ['phy-kinematics', 'chem-mole-atomic', 'bio-cell'],
  weakSubjects: ['Physics'],
  difficultChapterIds: ['phy-rotational', 'chem-equilibrium'],
  lectureBacklogCount: 4,
  preferredSessionMinutes: 50,
  dailyRevisionGoalMinutes: 60,
  dailyMcqGoal: 90,
  weeklyMockPreference: 'Sunday Part Syllabus Test',
  studyPreference: 'Balanced',
};

export function createInitialPlannerState(studentId: string): StudyPlannerState {
  const today = new Date();
  const mondayIso = getStartOfWeekIso(today);
  const todayIso = formatDateIso(today);
  const monthKey = getMonthKeyFromDate(today);

  const initialTasks: PlannerTask[] = [
    {
      id: 'pt-1',
      title: 'Rotational Motion: Rolling & Torque Numericals',
      subject: 'Physics',
      category: 'chapter',
      date: mondayIso,
      durationMinutes: 60,
      completed: true,
      priority: 'high',
      chapterId: 'phy-rotational',
      source: 'local',
    },
    {
      id: 'pt-2',
      title: 'Molecular Basis of Inheritance NCERT Line Reading',
      subject: 'Biology',
      category: 'ncert',
      date: mondayIso,
      durationMinutes: 45,
      completed: true,
      priority: 'medium',
      chapterId: 'bio-genetics',
      source: 'local',
    },
    {
      id: 'pt-3',
      title: 'Chemical Equilibrium DPP Set (45 Qs)',
      subject: 'Chemistry',
      category: 'dpp',
      date: addDaysIso(mondayIso, 1),
      durationMinutes: 50,
      completed: true,
      priority: 'high',
      chapterId: 'chem-equilibrium',
      source: 'local',
    },
    {
      id: 'pt-4',
      title: 'Electrostatics Recorded Lecture #4 (Backlog)',
      subject: 'Physics',
      category: 'lecture',
      date: addDaysIso(mondayIso, 1),
      durationMinutes: 60,
      completed: false,
      priority: 'high',
      chapterId: 'phy-electrostatics',
      source: 'local',
    },
    {
      id: 'pt-5',
      title: '1st Revision: Laws of Motion Formulas & FBD',
      subject: 'Physics',
      category: 'revision',
      date: addDaysIso(mondayIso, 2),
      durationMinutes: 45,
      completed: false,
      priority: 'high',
      chapterId: 'phy-laws-motion',
      source: 'local',
    },
    {
      id: 'pt-6',
      title: 'Haloalkanes SN1/SN2 PYQ Practice (2015–2025)',
      subject: 'Chemistry',
      category: 'pyq',
      date: addDaysIso(mondayIso, 3),
      durationMinutes: 50,
      completed: false,
      priority: 'medium',
      chapterId: 'chem-organic',
      source: 'local',
    },
    {
      id: 'pt-7',
      title: 'Human Physiology Spaced Recall + Diagrams',
      subject: 'Biology',
      category: 'revision',
      date: addDaysIso(mondayIso, 4),
      durationMinutes: 45,
      completed: false,
      priority: 'medium',
      chapterId: 'bio-physiology',
      source: 'local',
    },
    {
      id: 'pt-8',
      title: 'GOC Stability & Resonance Practice Sheet',
      subject: 'Chemistry',
      category: 'dpp',
      date: addDaysIso(mondayIso, 5),
      durationMinutes: 50,
      completed: false,
      priority: 'medium',
      chapterId: 'chem-goc',
      source: 'local',
    },
    {
      id: 'pt-9',
      title: 'Sunday NEET Part-Syllabus Mock Test & Analysis',
      subject: 'Strategy',
      category: 'mock',
      date: addDaysIso(mondayIso, 6),
      durationMinutes: 180,
      completed: false,
      priority: 'high',
      source: 'local',
    },
  ];

  const initialMonthlyPlan: MonthlyTargetPlan = {
    monthKey,
    targetChapterCount: 6,
    targetMcqs: 2400,
    targetRevisions: 12,
    targetMocks: 4,
    weeklyFocusSummary: [
      'Week 1: Rotational Motion + Chemical Equilibrium + Molecular Genetics',
      'Week 2: Electrostatics + Haloalkanes + Human Physiology Revision',
      'Week 3: Current Electricity + GOC Mechanisms + Inheritance',
      'Week 4: Consolidation PYQs, Weak Chapter Drills & Full Mock Review',
    ],
    chapterAssignments: [
      { chapterId: 'phy-rotational', weekNumber: 1, status: 'in-progress', targetDate: addDaysIso(mondayIso, 2) },
      { chapterId: 'chem-equilibrium', weekNumber: 1, status: 'completed', targetDate: addDaysIso(mondayIso, 1) },
      { chapterId: 'bio-genetics', weekNumber: 1, status: 'in-progress', targetDate: addDaysIso(mondayIso, 4) },
      { chapterId: 'phy-electrostatics', weekNumber: 2, status: 'planned' },
      { chapterId: 'chem-organic', weekNumber: 2, status: 'planned' },
      { chapterId: 'bio-physiology', weekNumber: 3, status: 'planned' },
    ],
    mocks: [
      {
        id: 'mock-1',
        title: 'Part Test #1 · Mechanics & Genetics',
        date: addDaysIso(mondayIso, 6),
        syllabusScope: 'Physics Mechanics + Molecular Genetics',
        completed: false,
      },
      {
        id: 'mock-2',
        title: 'Part Test #2 · Equilibrium & Organic',
        date: addDaysIso(mondayIso, 13),
        syllabusScope: 'Equilibrium + Haloalkanes + Human Physiology',
        completed: false,
      },
      {
        id: 'mock-3',
        title: 'Part Test #3 · Electrostatics & Inheritance',
        date: addDaysIso(mondayIso, 20),
        syllabusScope: 'Electrostatics + GOC + Genetics',
        completed: false,
      },
    ],
    generatedBy: 'local',
    generatedAt: Date.now(),
  };

  const initialGoals: StudyGoalItem[] = [
    {
      id: 'goal-chapters',
      kind: 'monthly-chapters',
      title: 'Monthly Chapter Completion',
      target: 6,
      unit: 'chapters',
    },
    {
      id: 'goal-weekly-hours',
      kind: 'weekly-hours',
      title: 'Weekly Focus Time',
      target: 36,
      unit: 'hours',
    },
    {
      id: 'goal-questions',
      kind: 'questions',
      title: 'Weekly MCQ & PYQ Practice',
      target: 500,
      unit: 'questions',
    },
    {
      id: 'goal-revisions',
      kind: 'revisions',
      title: 'Monthly Spaced Revisions',
      target: 12,
      unit: 'sessions',
    },
    {
      id: 'goal-mocks',
      kind: 'mocks',
      title: 'Monthly Mock Tests',
      target: 4,
      unit: 'tests',
    },
    {
      id: 'goal-backlog',
      kind: 'backlog',
      title: 'Clear Pending Backlog Items',
      target: 5,
      unit: 'items',
    },
  ];

  const initialBacklog: BacklogItem[] = [
    {
      id: 'bl-1',
      title: 'Electrostatics Gauss Law Lecture #4',
      subject: 'Physics',
      kind: 'lectures',
      priority: 'high',
      estimatedMinutes: 60,
      dueDate: addDaysIso(todayIso, 2),
      chapterId: 'phy-electrostatics',
      completed: false,
    },
    {
      id: 'bl-2',
      title: 'Rotational Motion Short Notes & Formula Sheet',
      subject: 'Physics',
      kind: 'notes',
      priority: 'high',
      estimatedMinutes: 40,
      dueDate: addDaysIso(todayIso, 3),
      chapterId: 'phy-rotational',
      completed: false,
    },
    {
      id: 'bl-3',
      title: 'Ionic Equilibrium Buffer DPP #2 (35 Qs)',
      subject: 'Chemistry',
      kind: 'dpp',
      priority: 'medium',
      estimatedMinutes: 45,
      dueDate: addDaysIso(todayIso, 4),
      chapterId: 'chem-equilibrium',
      completed: false,
    },
    {
      id: 'bl-4',
      title: 'Molecular Basis NCERT Summary & Diagrams',
      subject: 'Biology',
      kind: 'ncert',
      priority: 'medium',
      estimatedMinutes: 35,
      dueDate: addDaysIso(todayIso, 5),
      chapterId: 'bio-genetics',
      completed: false,
    },
    {
      id: 'bl-5',
      title: 'Laws of Motion PYQ Archive (30 Qs)',
      subject: 'Physics',
      kind: 'questions',
      priority: 'low',
      estimatedMinutes: 45,
      dueDate: addDaysIso(todayIso, 6),
      chapterId: 'phy-laws-motion',
      completed: false,
    },
  ];

  const initialRevisions: RevisionEntry[] = [
    {
      id: 'rev-1',
      chapterId: 'phy-laws-motion',
      title: 'Laws of Motion & Friction',
      subject: 'Physics',
      stage: 1,
      nextRevisionDate: todayIso,
      isWeakChapter: true,
      completedCount: 0,
    },
    {
      id: 'rev-2',
      chapterId: 'chem-equilibrium',
      title: 'Chemical & Ionic Equilibrium',
      subject: 'Chemistry',
      stage: 2,
      nextRevisionDate: addDaysIso(todayIso, 2),
      lastRevisedDate: addDaysIso(todayIso, -5),
      isWeakChapter: true,
      completedCount: 1,
    },
    {
      id: 'rev-3',
      chapterId: 'bio-genetics',
      title: 'Molecular Basis of Inheritance',
      subject: 'Biology',
      stage: 2,
      nextRevisionDate: addDaysIso(todayIso, 3),
      lastRevisedDate: addDaysIso(todayIso, -4),
      isWeakChapter: false,
      completedCount: 1,
    },
    {
      id: 'rev-4',
      chapterId: 'phy-kinematics',
      title: 'Motion in a Straight Line & Plane',
      subject: 'Physics',
      stage: 3,
      nextRevisionDate: addDaysIso(todayIso, 6),
      lastRevisedDate: addDaysIso(todayIso, -10),
      isWeakChapter: false,
      completedCount: 2,
    },
  ];

  return {
    studentId,
    setup: DEFAULT_PLANNER_SETUP,
    tasks: initialTasks,
    monthlyPlan: initialMonthlyPlan,
    goals: initialGoals,
    backlog: initialBacklog,
    revisions: initialRevisions,
    recommendations: [],
    weeklyTargets: {
      hours: 36,
      mcqs: 500,
      chapters: 2,
      revisions: 3,
    },
    aiPlanMeta: {
      weeklyGeneratedMonthKey: monthKey,
      weeklyGeneratedCountThisMonth: 0,
      monthlyGeneratedMonthKey: monthKey,
    },
  };
}
