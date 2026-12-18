import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  HelpCircle,
  ImagePlus,
  Info,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Palette,
  Paperclip,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  Trophy,
  User,
} from 'lucide-react';
import { formatSupabaseError } from '../lib/supabaseClient';
import {
  ATTACHMENT_ACCEPT,
  AVATAR_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../services/supabaseStorage';
import {
  type CloudSyncStatus,
  createSupportSubmission,
  deleteSupportSubmission,
  loadSupportSubmissions,
  updateProfileAvatarPath,
  updateSupportSubmissionAttachments,
} from '../services/supabaseSync';
import { supabase } from '../supabaseClient.js';
import {
  AppLanguage,
  AppSettingsState,
  AppThemeAccent,
  StudentProfile,
  SupportSubmission,
} from '../types/appState';
import { NeetSubject } from '../types/community';
import {
  CompetitionProgressState,
  RewardClaimRecord,
  StudentSubscriptionState,
} from '../types/leaderboard';
import type { StoredAttachment } from '../types/storage';
import { safeParseStoredArray, sanitizePlainText, validateSignupPassword } from '../utils/sanitize';
import { AnonAvatar } from './AnonAvatar';
import { BreakLoopMark } from './BreakLoopLogo';
import { LeaderboardRulesContent } from './LeaderboardRulesContent';
import { PrivateAttachmentList } from './PrivateAttachmentPreview';
import { ScreenHeader } from './ScreenHeader';

export type SettingsSubsection =
  | 'profile'
  | 'appearance'
  | 'notifications'
  | 'leaderboard'
  | 'privacy'
  | 'help';

interface SettingsHubProps {
  activeSubsection: SettingsSubsection;
  onSelectSubsection: (sub: SettingsSubsection) => void;
  onBack: () => void;
  profile: StudentProfile;
  onUpdateProfile: (next: StudentProfile) => void;
  settings: AppSettingsState;
  onUpdateSettings: (next: AppSettingsState) => void;
  isDark: boolean;
  onToggleDark: () => void;
  onResetLocalData: () => void;
  competitionProgress: CompetitionProgressState;
  subscriptionState: StudentSubscriptionState;
  rewardClaims: RewardClaimRecord[];
  onClaimReward: (rewardKey: string) => boolean;
  onUpdateSubscriptionPlan?: (paidMonthsRemaining: number) => void;
  onProcessRefund?: (refundKey: string, refundMonths: number) => boolean;
  authUser?: SupabaseUser | null;
  authLoading?: boolean;
  cloudSyncStatus?: CloudSyncStatus;
  cloudSyncNote?: string | null;
  onManualSync?: () => Promise<void> | void;
}

const MENU_ITEMS: Array<{
  id: SettingsSubsection;
  label: string;
  subtitle: string;
  icon: typeof User;
}> = [
  {
    id: 'profile',
    label: 'My Profile',
    subtitle: 'Identity, NEET badge & goals',
    icon: User,
  },
  {
    id: 'appearance',
    label: 'Appearance & Language',
    subtitle: 'Theme, colors & display',
    icon: Palette,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    subtitle: 'Reminders & quiet hours',
    icon: Bell,
  },
  {
    id: 'leaderboard',
    label: 'Leaderboard Rules & Rewards',
    subtitle: 'Eligibility, prizes & history',
    icon: Trophy,
  },
  {
    id: 'privacy',
    label: 'Privacy & About',
    subtitle: 'Anonymity & BreakLoop info',
    icon: Shield,
  },
  {
    id: 'help',
    label: 'Help & Support',
    subtitle: 'FAQs, feedback & contact',
    icon: HelpCircle,
  },
];

const FAQS = [
  {
    q: 'How does BreakLoop protect my identity in the NEET Community?',
    a: 'Your Community alias and geometric avatar are completely separate from your personal profile name. Emails, phone numbers, and external links are automatically blocked before posting.',
  },
  {
    q: 'Where are my study goals, profile, and preferences stored right now?',
    a: 'All profile details, goals, and preferences are saved locally in your browser so everything works smoothly today and stays ready for future cloud sync.',
  },
  {
    q: 'Can I customize my daily NEET hours and MCQ goals?',
    a: 'Yes. Open My Profile inside Settings to adjust your daily study hours, target MCQs, priority subject, and target exam year at any time.',
  },
  {
    q: 'What does Evening mode do?',
    a: 'Evening mode switches BreakLoop to low-glare deep obsidian surfaces with balanced contrast for late-night revision sessions.',
  },
];

const SUPPORT_EMAIL = 'support@breakloop.app';
const STORAGE_SUPPORT_KEY = 'breakloop_support_submissions_v1';

export function SettingsHub({
  activeSubsection,
  onSelectSubsection,
  onBack,
  profile,
  onUpdateProfile,
  settings,
  onUpdateSettings,
  isDark,
  onToggleDark,
  onResetLocalData,
  competitionProgress,
  subscriptionState,
  rewardClaims,
  onClaimReward,
  onUpdateSubscriptionPlan,
  onProcessRefund,
  authUser,
  authLoading = false,
  cloudSyncStatus = 'idle',
  cloudSyncNote,
  onManualSync,
}: SettingsHubProps) {
  const [profileSaved, setProfileSaved] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [supportTab, setSupportTab] = useState<'problem' | 'feedback'>('problem');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportHistory, setSupportHistory] = useState<SupportSubmission[]>(() => {
    try {
      const parsed = safeParseStoredArray<SupportSubmission>(
        localStorage.getItem(STORAGE_SUPPORT_KEY)
      );
      if (parsed) return parsed;
    } catch {
      // Ignore storage read errors
    }
    return [];
  });
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportSaving, setSupportSaving] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSuccess, setSupportSuccess] = useState<string | null>(null);
  const [supportPendingAttachments, setSupportPendingAttachments] = useState<StoredAttachment[]>([]);
  const [supportUploading, setSupportUploading] = useState(false);
  const [removingSupportAttId, setRemovingSupportAttId] = useState<string | null>(null);
  const supportFileInputRef = useRef<HTMLInputElement>(null);
  const draftSupportIdRef = useRef<string>(`sup_${Date.now().toString(36)}`);

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const [copiedEmail, setCopiedEmail] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = sanitizePlainText(authEmail, 254).toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthNotice({ tone: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (authMode === 'signup') {
      const pwIssue = validateSignupPassword(authPassword);
      if (pwIssue) {
        setAuthNotice({ tone: 'error', text: pwIssue });
        return;
      }
    } else if (!authPassword) {
      setAuthNotice({ tone: 'error', text: 'Please enter your password.' });
      return;
    }

    setAuthBusy(true);
    setAuthNotice(null);
    try {
      if (authMode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: authPassword,
        });
        if (error) {
          setAuthNotice({
            tone: 'error',
            text: formatSupabaseError(error, 'Sign in failed. Check your email and password.'),
          });
          return;
        }
        if (data.session) {
          setAuthPassword('');
          setAuthNotice({
            tone: 'success',
            text: 'Signed in. Syncing your NEET profile and planner with Supabase...',
          });
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: authPassword,
          options: {
            data: {
              full_name: profile.name,
              target_year: profile.targetYear,
            },
          },
        });
        if (error) {
          setAuthNotice({
            tone: 'error',
            text: formatSupabaseError(error, 'Could not create student account.'),
          });
          return;
        }
        setAuthPassword('');
        if (data.session) {
          setAuthNotice({
            tone: 'success',
            text: 'Account created and signed in. Syncing your local study progress to Supabase...',
          });
        } else {
          setAuthNotice({
            tone: 'info',
            text: 'Account created! Check your email inbox to confirm your address before signing in.',
          });
        }
      }
    } catch (err) {
      setAuthNotice({
        tone: 'error',
        text: formatSupabaseError(err, 'Unable to reach Supabase Auth right now.'),
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setAuthNotice({ tone: 'error', text: formatSupabaseError(error, 'Sign out failed.') });
      } else {
        setAuthNotice({
          tone: 'info',
          text: 'Signed out cleanly. Local guest mode remains available on this browser.',
        });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizePlainText(profile.name, 50) || 'Student';
    const cleanNickname = sanitizePlainText(profile.nickname, 32) || 'FocusedLearner';
    if (cleanName !== profile.name || cleanNickname !== profile.nickname) {
      onUpdateProfile({
        ...profile,
        name: cleanName,
        nickname: cleanNickname,
      });
    }
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 1800);
  };

  const handleCycleAvatar = () => {
    onUpdateProfile({
      ...profile,
      avatarPalette: (profile.avatarPalette + 1) % 6,
      avatarPattern: (profile.avatarPattern + 1) % 4,
    });
  };

  const handleAvatarUploadChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!authUser?.id) {
      setAvatarError('Please sign in to upload a profile photo.');
      return;
    }

    setAvatarUploading(true);
    setAvatarError(null);
    setAvatarNotice(null);

    const uploadRes = await uploadPrivateFile({
      userId: authUser.id,
      featureName: 'profile',
      itemId: 'avatar',
      file,
      kind: 'avatar',
    });

    if (!uploadRes.ok || !uploadRes.attachment) {
      setAvatarUploading(false);
      setAvatarError(uploadRes.error ?? 'Failed to upload profile photo.');
      return;
    }

    const newPath = uploadRes.attachment.path;
    const oldPath = profile.avatarPath;
    const dbRes = await updateProfileAvatarPath(authUser.id, newPath);

    if (!dbRes.ok && !dbRes.schemaPending) {
      await deletePrivateFiles(authUser.id, [newPath]);
      setAvatarUploading(false);
      setAvatarError(dbRes.error ?? 'Could not save profile photo reference.');
      return;
    }

    onUpdateProfile({
      ...profile,
      avatarPath: newPath,
    });

    if (oldPath && oldPath !== newPath) {
      await deletePrivateFiles(authUser.id, [oldPath]);
    }

    setAvatarUploading(false);
    setAvatarNotice(
      dbRes.schemaPending
        ? 'Photo uploaded to Storage. Run the new SQL migration to sync avatar_path in Supabase.'
        : 'Profile photo saved privately to Supabase Storage.'
    );
    window.setTimeout(() => setAvatarNotice(null), 3500);
  };

  const handleRemoveAvatar = async () => {
    if (!profile.avatarPath || avatarUploading) return;
    const oldPath = profile.avatarPath;
    setAvatarUploading(true);
    setAvatarError(null);
    setAvatarNotice(null);

    if (authUser?.id) {
      const dbRes = await updateProfileAvatarPath(authUser.id, null);
      if (!dbRes.ok && !dbRes.schemaPending) {
        setAvatarUploading(false);
        setAvatarError(dbRes.error ?? 'Could not clear profile photo in database.');
        return;
      }
      const delRes = await deletePrivateFiles(authUser.id, [oldPath]);
      if (!delRes.ok) {
        setAvatarError(delRes.error ?? 'Could not delete old photo from Storage.');
      }
    }

    onUpdateProfile({
      ...profile,
      avatarPath: undefined,
    });
    setAvatarUploading(false);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SUPPORT_KEY, JSON.stringify(supportHistory));
    } catch {
      // Ignore storage write errors
    }
  }, [supportHistory]);

  useEffect(() => {
    if (!authUser?.id) return;
    let active = true;
    setSupportLoading(true);
    setSupportError(null);
    loadSupportSubmissions(authUser.id).then(async (res) => {
      if (!active) return;
      setSupportLoading(false);
      if (!res.ok) {
        if (!res.schemaPending && res.error) {
          setSupportError(res.error);
        }
        return;
      }
      const remoteItems = res.data ?? [];
      const remoteIds = new Set(remoteItems.map((i) => i.id));
      const localUnsynced = supportHistory.filter((i) => !remoteIds.has(i.id));
      if (localUnsynced.length > 0) {
        await Promise.all(
          localUnsynced.map((item) => createSupportSubmission(authUser.id, item))
        );
      }
      if (!active) return;
      const merged = [...localUnsynced, ...remoteItems].sort(
        (a, b) => b.createdAt - a.createdAt
      );
      setSupportHistory(merged);
    });
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  const handleSupportFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUser?.id) {
      setSupportError('Sign in required to upload support screenshots or files.');
      return;
    }

    setSupportError(null);
    setSupportUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUser.id,
        featureName: 'support',
        itemId: draftSupportIdRef.current,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setSupportError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      uploaded.push(res.attachment);
    }

    if (uploaded.length > 0) {
      setSupportPendingAttachments((prev) => [...prev, ...uploaded]);
    }
    setSupportUploading(false);
  };

  const handleRemovePendingSupportAttachment = async (att: StoredAttachment) => {
    setRemovingSupportAttId(att.id);
    setSupportPendingAttachments((prev) => prev.filter((item) => item.id !== att.id));
    if (authUser?.id) {
      const delRes = await deletePrivateFiles(authUser.id, [att.path]);
      if (!delRes.ok && delRes.error) {
        setSupportError(delRes.error);
      }
    }
    setRemovingSupportAttId(null);
  };

  const handleSupportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanMessage = sanitizePlainText(supportMessage, 500, true);
    if (!cleanMessage || supportSaving || supportUploading) return;
    const cleanSubject = sanitizePlainText(supportSubject, 80);
    const submissionId = draftSupportIdRef.current;
    const item: SupportSubmission = {
      id: submissionId,
      type: supportTab,
      subject:
        cleanSubject ||
        (supportTab === 'problem' ? 'App Issue' : 'Product Feedback'),
      message: cleanMessage,
      attachments: supportPendingAttachments,
      createdAt: Date.now(),
    };

    setSupportError(null);
    setSupportSaving(true);

    if (authUser?.id) {
      const res = await createSupportSubmission(authUser.id, item);
      setSupportSaving(false);
      if (!res.ok && !res.schemaPending) {
        if (supportPendingAttachments.length > 0) {
          await deletePrivateFiles(
            authUser.id,
            supportPendingAttachments.map((a) => a.path)
          );
          setSupportPendingAttachments([]);
          draftSupportIdRef.current = `sup_${Date.now().toString(36)}`;
        }
        setSupportError(
          res.error ?? 'Failed to save support submission. Uploaded attachments were cleaned up.'
        );
        return;
      }
      setSupportHistory((prev) => [item, ...prev]);
      setSupportSubject('');
      setSupportMessage('');
      setSupportPendingAttachments([]);
      draftSupportIdRef.current = `sup_${Date.now().toString(36)}`;
      setSupportSuccess(
        res.schemaPending
          ? 'Saved locally. Run the latest SQL migration to sync support tickets to Supabase.'
          : supportTab === 'problem'
            ? 'Issue saved to your BreakLoop account.'
            : 'Feedback saved to your BreakLoop account.'
      );
      window.setTimeout(() => setSupportSuccess(null), 3500);
      return;
    }

    setSupportSaving(false);
    setSupportHistory((prev) => [item, ...prev]);
    setSupportSubject('');
    setSupportMessage('');
    setSupportPendingAttachments([]);
    draftSupportIdRef.current = `sup_${Date.now().toString(36)}`;
    setSupportSuccess(
      supportTab === 'problem'
        ? 'Issue recorded locally on this device.'
        : 'Thank you for sharing feedback with BreakLoop.'
    );
    window.setTimeout(() => setSupportSuccess(null), 3000);
  };

  const handleRemoveSavedSupportAttachment = async (
    submission: SupportSubmission,
    att: StoredAttachment
  ) => {
    const nextAttachments = (submission.attachments ?? []).filter((a) => a.id !== att.id);
    setRemovingSupportAttId(att.id);
    setSupportError(null);

    if (authUser?.id) {
      const dbRes = await updateSupportSubmissionAttachments(
        authUser.id,
        submission.id,
        nextAttachments
      );
      if (!dbRes.ok && !dbRes.schemaPending) {
        setRemovingSupportAttId(null);
        setSupportError(dbRes.error ?? 'Failed to remove attachment reference.');
        return;
      }
      const delRes = await deletePrivateFiles(authUser.id, [att.path]);
      if (!delRes.ok && delRes.error) {
        setSupportError(delRes.error);
      }
    }

    setSupportHistory((prev) =>
      prev.map((item) =>
        item.id === submission.id ? { ...item, attachments: nextAttachments } : item
      )
    );
    setRemovingSupportAttId(null);
  };

  const handleDeleteSupport = async (submission: SupportSubmission) => {
    const attachmentPaths = (submission.attachments ?? []).map((a) => a.path);
    if (authUser?.id) {
      const res = await deleteSupportSubmission(authUser.id, submission.id, attachmentPaths);
      if (!res.ok && !res.schemaPending && res.error) {
        setSupportError(res.error);
        return;
      }
    }
    setSupportHistory((prev) => prev.filter((item) => item.id !== submission.id));
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
    } catch {
      // Clipboard fallback ignored if restricted
    }
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1600);
  };

  const hoursPct = Math.min(
    100,
    Math.round((profile.completedHoursToday / Math.max(1, profile.dailyHoursGoal)) * 100)
  );
  const mcqPct = Math.min(
    100,
    Math.round((profile.completedMcqsToday / Math.max(1, profile.dailyMcqGoal)) * 100)
  );

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Settings & Account"
        subtitle="Profile, preferences, privacy & support"
        showBack
        onBack={onBack}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-10">
          {/* Unified Menu + Active Subsection Content */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Clean Menu */}
        <nav
          aria-label="Settings subsections"
          className="lg:col-span-4 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1"
        >
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSubsection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSubsection(item.id)}
                className={`w-full min-h-[56px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/50 text-slate-950 dark:text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                      active
                        ? 'breakloop-gradient-bg text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{item.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Right Subsection Panel */}
        <section className="lg:col-span-8 space-y-6">
          {/* 1. MY PROFILE */}
          {activeSubsection === 'profile' && (
            <div className="space-y-6">
              {/* Supabase Student Account & Cloud Sync */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center shrink-0">
                      <Cloud className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                        Student Account & Cloud Sync
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {authUser
                          ? `Signed in as ${authUser.email ?? 'Student'}`
                          : 'Sign in or create an account to back up your NEET goals & study planner to Supabase'}
                      </p>
                    </div>
                  </div>

                  {authUser && (
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold self-start sm:self-auto ${
                        cloudSyncStatus === 'synced'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70'
                          : cloudSyncStatus === 'schema-pending'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70'
                            : cloudSyncStatus === 'error'
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/70'
                              : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70'
                      }`}
                    >
                      {cloudSyncStatus === 'synced'
                        ? 'Cloud Synced'
                        : cloudSyncStatus === 'syncing'
                          ? 'Syncing...'
                          : cloudSyncStatus === 'schema-pending'
                            ? 'SQL Schema Pending'
                            : cloudSyncStatus === 'error'
                              ? 'Sync Error'
                              : 'Connected'}
                    </span>
                  )}
                </div>

                {authNotice && (
                  <div
                    className={`mt-4 rounded-2xl border px-3.5 py-2.5 text-xs ${
                      authNotice.tone === 'error'
                        ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : authNotice.tone === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200'
                    }`}
                  >
                    {authNotice.text}
                  </div>
                )}

                {authLoading ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                    Checking saved student session...
                  </p>
                ) : authUser ? (
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Account ID: <span className="font-mono text-slate-700 dark:text-slate-200">{authUser.id}</span>
                      </p>
                      {cloudSyncNote && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {cloudSyncNote}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onManualSync && (
                        <button
                          type="button"
                          disabled={authBusy || cloudSyncStatus === 'syncing'}
                          onClick={() => void onManualSync()}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                          <span>Sync Now</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void handleSignOut()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3.5">
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signin');
                          setAuthNotice(null);
                        }}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          authMode === 'signin'
                            ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signup');
                          setAuthNotice(null);
                        }}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          authMode === 'signup'
                            ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Create Account
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="student@example.com"
                        aria-label="Student email"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                      />
                      <input
                        type="password"
                        required
                        minLength={authMode === 'signup' ? 8 : 1}
                        maxLength={128}
                        autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder={
                          authMode === 'signup'
                            ? 'Min 8 chars (letters + numbers)'
                            : 'Enter your password'
                        }
                        aria-label="Password"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Guest mode works offline without signing in
                      </span>
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="min-h-[42px] px-5 py-2 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                      >
                        {authBusy
                          ? authMode === 'signin'
                            ? 'Signing in...'
                            : 'Creating account...'
                          : authMode === 'signin'
                            ? 'Sign In & Sync'
                            : 'Create Student Account'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7"
              >
                <div className="pb-6 border-b border-slate-100 dark:border-slate-800/80 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <AnonAvatar
                        paletteIndex={profile.avatarPalette}
                        patternIndex={profile.avatarPattern}
                        imagePath={profile.avatarPath}
                        size={64}
                        label="Student profile avatar"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                            {profile.name || 'Student'}
                          </h2>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/80 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                            NEET Aspirant · {profile.targetYear}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Nickname: {profile.nickname} · Private profile (never shown in Community)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept={AVATAR_ACCEPT}
                        onChange={(e) => void handleAvatarUploadChange(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={avatarUploading || !authUser}
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {avatarUploading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        <span>{profile.avatarPath ? 'Replace Photo' : 'Upload Photo'}</span>
                      </button>

                      {profile.avatarPath && (
                        <button
                          type="button"
                          disabled={avatarUploading}
                          onClick={() => void handleRemoveAvatar()}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleCycleAvatar}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Change Avatar</span>
                      </button>
                    </div>
                  </div>

                  {avatarError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{avatarError}</p>
                  )}
                  {avatarNotice && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400">{avatarNotice}</p>
                  )}
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      maxLength={50}
                      value={profile.name}
                      onChange={(e) => onUpdateProfile({ ...profile, name: e.target.value })}
                      onBlur={(e) =>
                        onUpdateProfile({
                          ...profile,
                          name: sanitizePlainText(e.target.value, 50) || 'Student',
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-nickname"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Nickname
                    </label>
                    <input
                      id="profile-nickname"
                      type="text"
                      maxLength={32}
                      value={profile.nickname}
                      onChange={(e) => onUpdateProfile({ ...profile, nickname: e.target.value })}
                      onBlur={(e) =>
                        onUpdateProfile({
                          ...profile,
                          nickname: sanitizePlainText(e.target.value, 32) || 'FocusedLearner',
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-target-year"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Target Exam
                    </label>
                    <select
                      id="profile-target-year"
                      value={profile.targetYear}
                      onChange={(e) => onUpdateProfile({ ...profile, targetYear: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    >
                      <option value="NEET 2026">NEET 2026</option>
                      <option value="NEET 2027">NEET 2027</option>
                      <option value="NEET 2028">NEET 2028</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-focus-subject"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Priority Subject
                    </label>
                    <select
                      id="profile-focus-subject"
                      value={profile.focusSubject}
                      onChange={(e) =>
                        onUpdateProfile({
                          ...profile,
                          focusSubject: e.target.value as NeetSubject,
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    >
                      <option value="Physics">Physics</option>
                      <option value="Chemistry">Chemistry</option>
                      <option value="Biology">Biology</option>
                      <option value="Strategy">Strategy</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="goal-hours"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Daily Study Goal (Hours)
                    </label>
                    <input
                      id="goal-hours"
                      type="number"
                      min={1}
                      max={16}
                      value={profile.dailyHoursGoal}
                      onChange={(e) =>
                        onUpdateProfile({
                          ...profile,
                          dailyHoursGoal: Math.max(1, Math.min(16, Number(e.target.value) || 1)),
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="goal-mcqs"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Daily MCQ Target
                    </label>
                    <input
                      id="goal-mcqs"
                      type="number"
                      min={10}
                      max={500}
                      step={5}
                      value={profile.dailyMcqGoal}
                      onChange={(e) =>
                        onUpdateProfile({
                          ...profile,
                          dailyMcqGoal: Math.max(10, Math.min(500, Number(e.target.value) || 10)),
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                    />
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {authUser
                      ? 'Changes save locally and sync to your Supabase account'
                      : 'Changes save automatically to this device'}
                  </span>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    {profileSaved && <Check className="w-4 h-4" />}
                    <span>{profileSaved ? 'Saved' : 'Save Profile'}</span>
                  </button>
                </div>
              </form>

              {/* Personal Study Goals & Progress UI */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  Personal Study Goals & Progress
                </h3>
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-600 dark:text-slate-300">Daily Focus Hours</span>
                      <span className="tabular-nums text-slate-900 dark:text-white">
                        {profile.completedHoursToday.toFixed(1)} / {profile.dailyHoursGoal}h
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${hoursPct}%` }}
                        className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-600 dark:text-slate-300">Daily NEET MCQs</span>
                      <span className="tabular-nums text-slate-900 dark:text-white">
                        {profile.completedMcqsToday} / {profile.dailyMcqGoal}
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${mcqPct}%` }}
                        className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. APPEARANCE, THEME & LANGUAGE */}
          {activeSubsection === 'appearance' && (
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7 space-y-7">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                  Appearance & Language
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Customize daylight or evening contrast, BreakLoop theme tone, and language.
                </p>
              </div>

              {/* Dark / Light Mode */}
              <div className="flex items-center justify-between gap-4 py-4 border-y border-slate-100 dark:border-slate-800/80">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Color Mode
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Switch between Daylight Paper and Evening Focus mode
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleDark}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isDark ? (
                    <>
                      <Moon className="w-4 h-4 text-indigo-400" />
                      <span>Dark Mode On</span>
                    </>
                  ) : (
                    <>
                      <Sun className="w-4 h-4 text-amber-500" />
                      <span>Light Mode On</span>
                    </>
                  )}
                </button>
              </div>

              {/* App Theme Settings */}
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  App Theme Style
                </p>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: 'blue-violet',
                        label: 'Blue-Violet Classic',
                        swatch: 'from-[#2563EB] to-[#7C3AED]',
                      },
                      {
                        id: 'cobalt',
                        label: 'Electric Cobalt',
                        swatch: 'from-[#1D4ED8] to-[#3B82F6]',
                      },
                      {
                        id: 'indigo',
                        label: 'Calm Iris',
                        swatch: 'from-[#4338CA] to-[#6366F1]',
                      },
                    ] as Array<{ id: AppThemeAccent; label: string; swatch: string }>
                  ).map((theme) => {
                    const active = settings.themeAccent === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ ...settings, themeAccent: theme.id })
                        }
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/50'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                        }`}
                      >
                        <div className={`h-8 w-full rounded-xl bg-gradient-to-r ${theme.swatch}`} />
                        <p className="mt-2.5 text-xs font-semibold text-slate-900 dark:text-white">
                          {theme.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language Selection */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    App Language
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Preferred language for study prompts and labels
                  </p>
                </div>
                <select
                  aria-label="Select app language"
                  value={settings.language}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      language: e.target.value as AppLanguage,
                    })
                  }
                  className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                >
                  <option value="English">English</option>
                  <option value="English (India)">English (India)</option>
                  <option value="Hinglish">Hinglish (Study Friendly)</option>
                </select>
              </div>
            </div>
          )}

          {/* 3. NOTIFICATIONS */}
          {activeSubsection === 'notifications' && (
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Notification Preferences
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Choose gentle nudges that keep you consistent without breaking focus.
              </p>

              <div className="mt-6 divide-y divide-slate-100 dark:divide-slate-800/80">
                {(
                  [
                    {
                      key: 'studyReminders',
                      title: 'Daily Study Reminders',
                      desc: 'Gentle reminder to start your scheduled Physics, Chemistry, or Biology block.',
                    },
                    {
                      key: 'communityReplies',
                      title: 'Anonymous Community Replies',
                      desc: 'Alert when a peer responds to your anonymous NEET doubt.',
                    },
                    {
                      key: 'mockReviewNudges',
                      title: 'Mock Mistake Review Nudges',
                      desc: '48-hour follow-up reminder to revisit missed mock test concepts.',
                    },
                    {
                      key: 'quietFocusHours',
                      title: 'Quiet Focus Hours',
                      desc: 'Mute all non-urgent alerts during active study timer intervals.',
                    },
                  ] as const
                ).map((item) => {
                  const enabled = settings.notifications[item.key];
                  return (
                    <div
                      key={item.key}
                      className="py-4 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            notifications: {
                              ...settings.notifications,
                              [item.key]: !enabled,
                            },
                          })
                        }
                        className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                          enabled
                            ? 'breakloop-gradient-bg'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                            enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. LEADERBOARD RULES & REWARDS */}
          {activeSubsection === 'leaderboard' && (
            <LeaderboardRulesContent
              competitionProgress={competitionProgress}
              subscriptionState={subscriptionState}
              claims={rewardClaims}
              onClaimReward={onClaimReward}
              onUpdateSubscriptionPlan={onUpdateSubscriptionPlan}
              onProcessRefund={onProcessRefund}
            />
          )}

          {/* 5. PRIVACY & ABOUT BREAKLOOP */}
          {activeSubsection === 'privacy' && (
            <div className="space-y-6">
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                  Privacy Settings
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Control how your study data and anonymous Community identity behave.
                </p>

                <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(
                    [
                      {
                        key: 'keepCommunityAnonymous',
                        title: 'Strict Community Anonymity',
                        desc: 'Always use a generated alias and geometric avatar in NEET Community threads.',
                      },
                      {
                        key: 'hideActivityStatus',
                        title: 'Hide Active Study Status',
                        desc: 'Keep your active study timer and streak metrics completely private to your device.',
                      },
                      {
                        key: 'allowDiagnostics',
                        title: 'Anonymous Crash Diagnostics',
                        desc: 'Share non-identifying performance metrics to help improve stability.',
                      },
                    ] as const
                  ).map((item) => {
                    const enabled = settings.privacy[item.key];
                    return (
                      <div
                        key={item.key}
                        className="py-4 flex items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {item.desc}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              privacy: {
                                ...settings.privacy,
                                [item.key]: !enabled,
                              },
                            })
                          }
                          className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                            enabled
                              ? 'breakloop-gradient-bg'
                              : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                              enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Reset local profile, progress, and preferences on this browser
                  </span>
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      Reset Local Data
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onResetLocalData();
                          setConfirmReset(false);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* About BreakLoop */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <div className="flex items-center gap-3.5">
                  <BreakLoopMark size={36} variant="gradient" animatedBreak />
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white inline-flex items-center gap-2">
                      <span>About BreakLoop</span>
                      <Info className="w-4 h-4 text-indigo-500" />
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Student-Focused EdTech · Active Recall & Peer Support
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  BreakLoop was created to help students step out of passive cramming loops and build calm, measurable confidence—combining structured focus blocks with an anonymous NEET peer community.
                </p>
              </div>
            </div>
          )}

          {/* 5. HELP & SUPPORT */}
          {activeSubsection === 'help' && (
            <div className="space-y-6">
              {/* FAQs */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                  Frequently Asked Questions
                </h2>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {FAQS.map((faq, idx) => {
                    const isOpen = openFaqIdx === idx;
                    return (
                      <div key={faq.q} className="py-3.5">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                          className="w-full min-h-[40px] flex items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 dark:text-white cursor-pointer"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {faq.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Report a Problem & Send Feedback */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    {supportTab === 'problem' ? 'Report a Problem' : 'Send Feedback'}
                  </h3>

                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setSupportTab('problem')}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        supportTab === 'problem'
                          ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Report Problem
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupportTab('feedback')}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        supportTab === 'feedback'
                          ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Send Feedback
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSupportSubmit} className="mt-4 space-y-3.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    placeholder={
                      supportTab === 'problem'
                        ? 'Summary (e.g. Timer froze on mobile)'
                        : 'Topic (e.g. Physics topic tags idea)'
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                  <textarea
                    required
                    rows={3}
                    maxLength={500}
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    placeholder={
                      supportTab === 'problem'
                        ? 'Describe what happened so our team can fix it quickly...'
                        : 'Tell us what feels helpful or what BreakLoop should improve next...'
                    }
                    className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70 resize-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      ref={supportFileInputRef}
                      type="file"
                      multiple
                      accept={ATTACHMENT_ACCEPT}
                      onChange={(e) => void handleSupportFilesSelected(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={supportUploading || supportSaving || !authUser}
                      onClick={() => supportFileInputRef.current?.click()}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {supportUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Paperclip className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {supportUploading ? 'Uploading...' : 'Attach Screenshot / File'}
                      </span>
                    </button>
                    <span className="text-[11px] text-slate-400">
                      JPG, PNG, WebP, GIF, PDF, TXT · Max 5 MB
                    </span>
                  </div>

                  <PrivateAttachmentList
                    attachments={supportPendingAttachments}
                    onRemove={(att) => void handleRemovePendingSupportAttachment(att)}
                    removingId={removingSupportAttId}
                    compact
                  />

                  {supportError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{supportError}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {supportSuccess ? (
                      <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        {supportSuccess}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {authUser
                          ? 'Submissions save to your BreakLoop Supabase account'
                          : 'Saved locally on this device'}
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={supportSaving || supportUploading}
                      className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                    >
                      {supportSaving
                        ? 'Saving...'
                        : supportTab === 'problem'
                          ? 'Submit Report'
                          : 'Send Feedback'}
                    </button>
                  </div>
                </form>

                {supportLoading ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                    Loading recent submissions...
                  </p>
                ) : (
                  supportHistory.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Recent submissions
                      </p>
                      {supportHistory.slice(0, 5).map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#0B0F1A]/70 p-2.5 space-y-2"
                        >
                          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{item.subject}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-slate-400 capitalize">{item.type}</span>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSupport(item)}
                                aria-label={`Delete ${item.subject}`}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <PrivateAttachmentList
                            attachments={item.attachments}
                            onRemove={(att) =>
                              void handleRemoveSavedSupportAttachment(item, att)
                            }
                            removingId={removingSupportAttId}
                            compact
                          />
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>

              {/* Contact Support */}
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <span className="h-10 w-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">
                      Contact Support
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {SUPPORT_EMAIL} · Typical response within 24 hours
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
                >
                  {copiedEmail ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedEmail ? 'Email Copied' : 'Copy Email'}</span>
                </button>
              </div>
            </div>
          )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
