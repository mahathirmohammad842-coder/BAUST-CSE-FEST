import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BellOff,
  Building2,
  Clock,
  Eye,
  Mail,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserRound,
  UserX,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { RejectedTrashPage } from './RejectedTrashPage';
import type {
  Announcement,
  RecycleBinRetentionPolicy,
  RegistrationRequest,
  RetentionDaysOption,
  RetentionLogEntry,
  RetentionScope,
  StaffNotificationAlert,
  UserProfile,
  WorkspaceRole,
} from '../types';
import { formatDhakaDateTime } from '../utils/formatters';
import {
  RETENTION_OPTIONS,
  computeRetentionCountdown,
  formatRetentionPeriodLabel,
} from '../utils/retentionUtils';

export type RecycleBinTab =
  | 'notifications'
  | 'rejected'
  | 'deleted'
  | 'archived'
  | 'retention';

interface RecycleBinPageProps {
  initialTab?: RecycleBinTab;
  activeRole: WorkspaceRole;
  announcements: Announcement[];
  personalNotifications?: StaffNotificationAlert[];
  requests: RegistrationRequest[];
  deletedProfiles: UserProfile[];
  archivedProfiles: UserProfile[];
  retentionPolicies?: RecycleBinRetentionPolicy[];
  retentionLogs?: RetentionLogEntry[];
  onInspectAnnouncement: (id: string) => void;
  onRestoreAnnouncement: (id: string) => void;
  onPermanentDeleteAnnouncement: (id: string) => void;
  onEmptyAnnouncementTrash: () => void;
  onRestorePersonalNotification?: (id: string) => Promise<void> | void;
  onPermanentDeletePersonalNotification?: (
    id: string
  ) => Promise<string | null> | void;
  onEmptyNotificationTrash?: () => Promise<string | null> | void;
  onTrashRejectedUser: (userId: string) => Promise<string | null>;
  onRestoreTrashedRejectedUser: (userId: string) => Promise<string | null>;
  onBulkTrashRejectedUsers?: (userIds: string[]) => Promise<string | null>;
  onBulkRestoreTrashedRejectedUsers?: (
    userIds: string[]
  ) => Promise<string | null>;
  onReapproveRejectedUser?: (userId: string) => Promise<void> | void;
  onRestoreLifecycleUser: (
    userId: string,
    notes?: string
  ) => Promise<string | null>;
  onPermanentDeleteUser: (
    userId: string,
    notes?: string
  ) => Promise<string | null>;
  onMoveArchivedToDeleted?: (
    userId: string,
    notes?: string
  ) => Promise<string | null>;
  onUpdateRetentionPolicy?: (
    scope: RetentionScope,
    days: RetentionDaysOption
  ) => Promise<string | null>;
  onRunRetentionCleanup?: () => Promise<string | null>;
  onRefreshProfiles?: () => Promise<string | null>;
  onNotify?: (message: string) => void;
}

function formatDhaka(value?: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-BD', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dhaka',
  }).format(parsed);
}

export function RecycleBinPage({
  initialTab = 'deleted',
  activeRole,
  announcements,
  personalNotifications = [],
  requests,
  deletedProfiles,
  archivedProfiles,
  retentionPolicies = [],
  retentionLogs = [],
  onInspectAnnouncement,
  onRestoreAnnouncement,
  onPermanentDeleteAnnouncement,
  onEmptyAnnouncementTrash,
  onRestorePersonalNotification,
  onPermanentDeletePersonalNotification,
  onEmptyNotificationTrash,
  onTrashRejectedUser,
  onRestoreTrashedRejectedUser,
  onBulkTrashRejectedUsers,
  onBulkRestoreTrashedRejectedUsers,
  onReapproveRejectedUser,
  onRestoreLifecycleUser,
  onPermanentDeleteUser,
  onMoveArchivedToDeleted,
  onUpdateRetentionPolicy,
  onRunRetentionCleanup,
  onRefreshProfiles,
  onNotify,
}: RecycleBinPageProps) {
  const [activeTab, setActiveTab] = useState<RecycleBinTab>(initialTab);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [savingScope, setSavingScope] = useState<RetentionScope | null>(null);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [retentionLogFilter, setRetentionLogFilter] = useState<
    'all' | 'cleanup' | 'restore' | 'policy_updated'
  >('all');
  const [detailProfile, setDetailProfile] = useState<UserProfile | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<UserProfile | null>(
    null
  );
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmEmailInput, setConfirmEmailInput] = useState('');
  const [deleteReasonNote, setDeleteReasonNote] = useState('');
  const [noticePermanentTarget, setNoticePermanentTarget] =
    useState<Announcement | null>(null);
  const [emptyNoticeTrashOpen, setEmptyNoticeTrashOpen] = useState(false);
  const [personalNotifPermanentTarget, setPersonalNotifPermanentTarget] = useState<{
    representative: StaffNotificationAlert;
    ids: string[];
    recipientCount: number;
  } | null>(null);
  const [emptyPersonalNotifTrashOpen, setEmptyPersonalNotifTrashOpen] =
    useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const isSuperAdmin = activeRole === 'Super Admin';
  const isStaffManager =
    activeRole === 'Super Admin' || activeRole === 'Organizer';

  const retentionDaysByScope = useMemo(() => {
    const map: Record<RetentionScope, RetentionDaysOption> = {
      notifications: 30,
      announcements: 30,
      users: 30,
      requests: 30,
    };
    for (const p of retentionPolicies) {
      map[p.scope] = p.retentionDays;
    }
    return map;
  }, [retentionPolicies]);

  const trashedNotices = useMemo(
    () => announcements.filter((item) => Boolean(item.trashedAt)),
    [announcements]
  );

  const trashedPersonalNotifications = useMemo(() => {
    const trashedNoticeIdSet = new Set(trashedNotices.map((n) => n.id));
    return personalNotifications.filter((item) => {
      if (!item.isDeleted) return false;
      if (
        !isSuperAdmin &&
        (item.deletedBySuperAdmin || item.deletedByRole === 'Super Admin')
      ) {
        return false;
      }
      if (item.announcementId && trashedNoticeIdSet.has(item.announcementId)) {
        return false;
      }
      return true;
    });
  }, [isSuperAdmin, personalNotifications, trashedNotices]);

  const groupedTrashedNotifications = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        representative: StaffNotificationAlert;
        ids: string[];
        recipientCount: number;
        lockedBySuperAdmin: boolean;
      }
    >();
    const q = query.trim().toLowerCase();
    for (const item of trashedPersonalNotifications) {
      if (q) {
        const hay = `${item.title} ${item.body} ${item.category ?? ''} ${item.senderName ?? ''} ${item.deletedByName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const deletedMinute = (item.deletedAt ?? item.createdAt).slice(0, 16);
      const groupKey = item.announcementId
        ? `ann:${item.announcementId}`
        : `standalone:${item.title.trim()}|${item.body.trim()}|${item.category ?? ''}|${deletedMinute}`;
      const locked =
        !isSuperAdmin &&
        Boolean(item.deletedBySuperAdmin || item.deletedByRole === 'Super Admin');
      const existing = groups.get(groupKey);
      if (existing) {
        existing.ids.push(item.id);
        existing.recipientCount += 1;
        existing.lockedBySuperAdmin = existing.lockedBySuperAdmin || locked;
      } else {
        groups.set(groupKey, {
          key: groupKey,
          representative: item,
          ids: [item.id],
          recipientCount: 1,
          lockedBySuperAdmin: locked,
        });
      }
    }
    return Array.from(groups.values());
  }, [isSuperAdmin, query, trashedPersonalNotifications]);

  const purgableNoticeCount = useMemo(
    () =>
      trashedNotices.filter(
        (n) =>
          isSuperAdmin ||
          (n.trashedByRole !== 'Super Admin' && n.senderRole !== 'Super Admin')
      ).length,
    [isSuperAdmin, trashedNotices]
  );

  const trashedRejectedCount = useMemo(
    () => requests.filter((item) => Boolean(item.trashedAt)).length,
    [requests]
  );

  const filteredNotices = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return trashedNotices;
    return trashedNotices.filter((item) =>
      [item.title, item.summary, item.category, item.senderName]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [query, trashedNotices]);

  const filteredDeletedProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...deletedProfiles].sort(
      (a, b) =>
        Date.parse(b.deletedAt ?? b.createdAt) -
        Date.parse(a.deletedAt ?? a.createdAt)
    );
    if (!q) return sorted;
    return sorted.filter((p) =>
      [p.fullName, p.email, p.phone, p.role, p.deletedByName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [deletedProfiles, query]);

  const filteredArchivedProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...archivedProfiles].sort(
      (a, b) =>
        Date.parse(b.archivedAt ?? b.createdAt) -
        Date.parse(a.archivedAt ?? a.createdAt)
    );
    if (!q) return sorted;
    return sorted.filter((p) =>
      [p.fullName, p.email, p.phone, p.role, p.archivedByName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [archivedProfiles, query]);

  const handleRefresh = async () => {
    if (!onRefreshProfiles || refreshing) return;
    setRefreshing(true);
    try {
      const err = await onRefreshProfiles();
      onNotify?.(err ?? 'Recycle Bin records synchronized.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRestoreUser = async (profile: UserProfile) => {
    if (!isSuperAdmin) {
      onNotify?.('Only a Super Admin can restore deleted or archived users.');
      return;
    }
    setBusyId(profile.userId);
    try {
      const err = await onRestoreLifecycleUser(
        profile.userId,
        `Restored from Recycle Bin (${profile.accountStatus})`
      );
      if (err) {
        onNotify?.(err);
      } else if (detailProfile?.userId === profile.userId) {
        setDetailProfile(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const openPermanentDeleteModal = (profile: UserProfile) => {
    setPermanentTarget(profile);
    setConfirmChecked(false);
    setConfirmEmailInput('');
    setDeleteReasonNote('');
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentTarget || !isSuperAdmin) return;
    const expected = permanentTarget.email.trim().toLowerCase();
    if (!confirmChecked || confirmEmailInput.trim().toLowerCase() !== expected) {
      return;
    }
    setBusyId(permanentTarget.userId);
    try {
      const err = await onPermanentDeleteUser(
        permanentTarget.userId,
        deleteReasonNote.trim()
      );
      if (err) {
        onNotify?.(err);
        return;
      }
      if (detailProfile?.userId === permanentTarget.userId) {
        setDetailProfile(null);
      }
      setPermanentTarget(null);
      setConfirmChecked(false);
      setConfirmEmailInput('');
      setDeleteReasonNote('');
    } finally {
      setBusyId(null);
    }
  };

  const filteredRetentionLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return retentionLogs.filter((entry) => {
      if (retentionLogFilter !== 'all' && entry.logType !== retentionLogFilter) {
        return false;
      }
      if (!q) return true;
      return [
        entry.logType,
        entry.scope,
        entry.targetLabel,
        entry.actorName,
        entry.details,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [query, retentionLogFilter, retentionLogs]);

  const handlePolicyChange = async (
    scope: RetentionScope,
    rawVal: string
  ) => {
    if (!onUpdateRetentionPolicy || !isSuperAdmin) return;
    const days: RetentionDaysOption =
      rawVal === 'never' ? null : (Number(rawVal) as RetentionDaysOption);
    setSavingScope(scope);
    try {
      const err = await onUpdateRetentionPolicy(scope, days);
      if (err) onNotify?.(err);
    } finally {
      setSavingScope(null);
    }
  };

  const handleRunCleanupNow = async () => {
    if (!onRunRetentionCleanup || !isSuperAdmin || runningCleanup) return;
    setRunningCleanup(true);
    try {
      const err = await onRunRetentionCleanup();
      if (err) onNotify?.(err);
    } finally {
      setRunningCleanup(false);
    }
  };

  const totalItems =
    trashedNotices.length +
    groupedTrashedNotifications.length +
    trashedRejectedCount +
    deletedProfiles.length +
    archivedProfiles.length;

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Trash2 className="h-5 w-5 text-red-700 dark:text-red-400" />
            <h1 className="font-display text-xl font-bold text-emerald-950 dark:text-emerald-50">
              Recycle Bin
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200 tabular-nums">
              {totalItems} total items
            </span>
          </div>
          <p className="mt-1 text-xs text-emerald-900/60 dark:text-emerald-300/65">
            Centralized recovery vault for trashed notifications, rejected registrations, soft-deleted accounts, and archived users.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefreshProfiles && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-800/70 dark:bg-[#061D15] dark:text-emerald-100 dark:hover:bg-emerald-950/50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              Sync Vault
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-[#061D15] dark:text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            {isSuperAdmin ? 'Full Restore & Purge Access' : 'Organizer Notice & Alert Trash'}
          </span>
        </div>
      </header>

      <section
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Recycle bin summary"
      >
        <StatCard
          label="Deleted Users"
          value={deletedProfiles.length.toLocaleString()}
          sublabel="Soft-deleted awaiting restore or purge"
          icon={UserX}
          tone="danger"
        />
        <StatCard
          label="Archived Users"
          value={archivedProfiles.length.toLocaleString()}
          sublabel="Inactive archived accounts"
          icon={Archive}
          tone="amber"
        />
        <StatCard
          label="Rejected Trash"
          value={trashedRejectedCount.toLocaleString()}
          sublabel="Isolated rejected registrations"
          icon={Trash2}
        />
        <StatCard
          label="Trashed Notices"
          value={trashedNotices.length.toLocaleString()}
          sublabel="Announcements in notice trash"
          icon={BellOff}
        />
      </section>

      {/* Unified Tabs */}
      <div
        role="tablist"
        aria-label="Recycle Bin categories"
        className="flex flex-wrap gap-1.5 rounded-xl border border-emerald-200/70 bg-white p-1.5 dark:border-emerald-800/60 dark:bg-[#061D15]"
      >
        {[
          {
            id: 'notifications' as const,
            label: 'Notices & Notifications',
            count: trashedNotices.length + groupedTrashedNotifications.length,
          },
          {
            id: 'rejected' as const,
            label: 'Rejected Requests',
            count: trashedRejectedCount,
          },
          {
            id: 'deleted' as const,
            label: 'Deleted Users',
            count: deletedProfiles.length,
          },
          {
            id: 'archived' as const,
            label: 'Archived Users',
            count: archivedProfiles.length,
          },
          {
            id: 'retention' as const,
            label: 'Retention Policy & Logs',
            count: retentionLogs.length,
          },
        ].map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setActiveTab(tab.id);
                setQuery('');
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                selected
                  ? 'bg-[#042419] text-white dark:bg-emerald-700'
                  : 'text-emerald-900/75 hover:bg-emerald-50 hover:text-emerald-950 dark:text-emerald-200/75 dark:hover:bg-emerald-950/50 dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  selected
                    ? 'bg-emerald-800/80 text-emerald-100'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Notifications Trash */}
      {activeTab === 'notifications' && (
        <section className="overflow-hidden rounded-xl border border-emerald-200/70 bg-white dark:border-emerald-800/60 dark:bg-[#061D15]">
          <div className="flex flex-col gap-3 border-b border-emerald-100 p-4 dark:border-emerald-800/60 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-50">
                Trashed Notifications &amp; Announcements
              </h2>
              <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                {filteredNotices.length} of {trashedNotices.length} notice
                {trashedNotices.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative block">
                <span className="sr-only">Search trashed notifications</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-800/45 dark:text-emerald-200/45" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search trashed notices…"
                  className="h-9 rounded-lg border border-emerald-200 bg-white pl-8 pr-3 text-xs text-emerald-950 outline-none focus:border-emerald-600 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
                />
              </label>
              {purgableNoticeCount > 0 && (
                <button
                  type="button"
                  onClick={() => setEmptyNoticeTrashOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Empty Notice Trash
                </button>
              )}
            </div>
          </div>

          {filteredNotices.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <BellOff className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                No trashed notifications
              </h3>
              <p className="mt-1 text-xs text-emerald-900/60 dark:text-emerald-300/65">
                Deleted announcements appear here for restoration or permanent removal.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left">
                <thead className="bg-emerald-50/70 text-[10px] font-semibold uppercase tracking-wide text-emerald-900/65 dark:bg-emerald-950/30 dark:text-emerald-200/65">
                  <tr>
                    <th className="px-4 py-3">Announcement</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Sender</th>
                    <th className="px-4 py-3">Trashed At</th>
                    <th className="px-4 py-3">Retention</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/50">
                  {filteredNotices.map((notice) => {
                    const countdown = computeRetentionCountdown(
                      notice.trashedAt ?? notice.updatedAt,
                      retentionDaysByScope.announcements
                    );
                    return (
                      <tr
                        key={notice.id}
                        className="text-xs text-emerald-950 dark:text-emerald-50"
                      >
                        <td className="px-4 py-3.5">
                          <p className="font-semibold">{notice.title}</p>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                            {notice.summary}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">{notice.category}</td>
                        <td className="px-4 py-3.5">{notice.senderName}</td>
                        <td className="px-4 py-3.5 tabular-nums text-emerald-900/70 dark:text-emerald-300/70">
                          {formatDhakaDateTime(notice.trashedAt ?? notice.updatedAt)}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-[11px] font-medium tabular-nums ${
                            countdown.isExpiringSoon
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-emerald-900/70 dark:text-emerald-200/75'
                          }`}
                        >
                          {countdown.label}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex justify-end gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectAnnouncement(notice.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Inspect
                            </button>
                            {!isSuperAdmin &&
                            (notice.trashedByRole === 'Super Admin' ||
                              notice.senderRole === 'Super Admin') ? (
                              <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                                Super Admin Only
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onRestoreAnnouncement(notice.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-600"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setNoticePermanentTarget(notice)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete Forever
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {groupedTrashedNotifications.length > 0 && (
            <div className="border-t border-emerald-100 dark:border-emerald-800/60">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/50 px-4 py-3 dark:bg-emerald-950/30">
                <div>
                  <h3 className="font-display text-xs font-bold text-emerald-950 dark:text-emerald-50">
                    Deleted Notifications ({groupedTrashedNotifications.length})
                  </h3>
                  <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                    {trashedPersonalNotifications.length >
                    groupedTrashedNotifications.length
                      ? `${trashedPersonalNotifications.length} recipient entries grouped by notification · retained for ${formatRetentionPeriodLabel(retentionDaysByScope.notifications)}.`
                      : `Soft-deleted notifications automatically retained for ${formatRetentionPeriodLabel(retentionDaysByScope.notifications)}.`}
                  </p>
                </div>
                {isStaffManager && onEmptyNotificationTrash && (
                  <button
                    type="button"
                    onClick={() => setEmptyPersonalNotifTrashOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Empty Notification Trash
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left">
                  <thead className="bg-emerald-50/40 text-[10px] font-semibold uppercase tracking-wide text-emerald-900/65 dark:bg-emerald-950/20 dark:text-emerald-200/65">
                    <tr>
                      <th className="px-4 py-2.5">Notification</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5">Deleted At</th>
                      <th className="px-4 py-2.5">Retention</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/50">
                    {groupedTrashedNotifications.map((group) => {
                      const item = group.representative;
                      const countdown = computeRetentionCountdown(
                        item.deletedAt ?? item.createdAt,
                        retentionDaysByScope.notifications
                      );
                      return (
                        <tr
                          key={group.key}
                          className="text-xs text-emerald-950 dark:text-emerald-50"
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold">{item.title}</p>
                              {group.recipientCount > 1 && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 tabular-nums">
                                  {group.recipientCount} recipients
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                              {item.body}
                              {item.deletedByName
                                ? ` · Deleted by ${item.deletedByName}`
                                : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">{item.category || 'Announcement'}</td>
                          <td className="px-4 py-3 tabular-nums text-emerald-900/70 dark:text-emerald-300/70">
                            {formatDhakaDateTime(item.deletedAt ?? item.createdAt)}
                          </td>
                          <td
                            className={`px-4 py-3 text-[11px] font-medium tabular-nums ${
                              countdown.isExpiringSoon
                                ? 'text-red-700 dark:text-red-300'
                                : 'text-emerald-900/70 dark:text-emerald-200/75'
                            }`}
                          >
                            {countdown.label}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                              {group.lockedBySuperAdmin ? (
                                <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                                  Super Admin Only
                                </span>
                              ) : (
                                <>
                                  {onRestorePersonalNotification && (
                                    <button
                                      type="button"
                                      disabled={busyId === item.id}
                                      onClick={async () => {
                                        setBusyId(item.id);
                                        try {
                                          await onRestorePersonalNotification(item.id);
                                        } finally {
                                          setBusyId(null);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                      Restore
                                    </button>
                                  )}
                                  {isStaffManager &&
                                    onPermanentDeletePersonalNotification && (
                                      <button
                                        type="button"
                                        disabled={busyId === item.id}
                                        onClick={() =>
                                          setPersonalNotifPermanentTarget({
                                            representative: item,
                                            ids: group.ids,
                                            recipientCount: group.recipientCount,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        Delete Forever
                                      </button>
                                    )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Rejected Applications */}
      {activeTab === 'rejected' &&
        (isSuperAdmin ? (
          <RejectedTrashPage
            requests={requests}
            retentionDays={retentionDaysByScope.requests}
            onTrashRejectedUser={onTrashRejectedUser}
            onRestoreTrashedUser={onRestoreTrashedRejectedUser}
            onBulkTrashRejectedUsers={onBulkTrashRejectedUsers}
            onBulkRestoreTrashedUsers={onBulkRestoreTrashedRejectedUsers}
            onReapproveRejectedUser={onReapproveRejectedUser}
            onRefreshProfiles={onRefreshProfiles}
            onNotify={onNotify}
          />
        ) : (
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="font-display text-sm font-bold">
                  Super Admin Governance Required
                </h2>
                <p className="mt-1 leading-relaxed">
                  Rejected applications trash isolation and restoration are restricted strictly to Super Admins. Contact a Super Admin to restore or purge declined applicant records.
                </p>
              </div>
            </div>
          </section>
        ))}

      {/* Tab 3: Deleted Items (Soft-Deleted Users) */}
      {activeTab === 'deleted' && (
        <section className="overflow-hidden rounded-xl border border-emerald-200/70 bg-white dark:border-emerald-800/60 dark:bg-[#061D15]">
          <div className="flex flex-col gap-3 border-b border-emerald-100 p-4 dark:border-emerald-800/60 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-50">
                Soft-Deleted Users (Recycle Bin → Users)
              </h2>
              <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                {isSuperAdmin
                  ? 'Restore soft-deleted users back to active status or permanently delete their account and authentication record.'
                  : 'Only Super Admins can restore or permanently delete soft-deleted user accounts.'}
              </p>
            </div>
            <label className="relative block">
              <span className="sr-only">Search deleted users</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-800/45 dark:text-emerald-200/45" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search deleted users…"
                className="h-9 w-full sm:w-64 rounded-lg border border-emerald-200 bg-white pl-8 pr-3 text-xs text-emerald-950 outline-none focus:border-emerald-600 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              />
            </label>
          </div>

          {filteredDeletedProfiles.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <UserX className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                No soft-deleted users
              </h3>
              <p className="mt-1 text-xs text-emerald-900/60 dark:text-emerald-300/65">
                Soft-deleted accounts are retained here with full audit history until restored or permanently deleted.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left">
                <thead className="bg-emerald-50/70 text-[10px] font-semibold uppercase tracking-wide text-emerald-900/65 dark:bg-emerald-950/30 dark:text-emerald-200/65">
                  <tr>
                    <th className="px-4 py-3">Deleted User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Deleted By</th>
                    <th className="px-4 py-3">Deletion Time</th>
                    <th className="px-4 py-3">Retention Policy</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/50">
                  {filteredDeletedProfiles.map((profile) => {
                    const rowBusy = busyId === profile.userId;
                    const countdown = computeRetentionCountdown(
                      profile.deletedAt,
                      retentionDaysByScope.users
                    );
                    return (
                      <tr
                        key={profile.userId}
                        className="text-xs text-emerald-950 dark:text-emerald-50"
                      >
                        <td className="px-4 py-3.5">
                          <p className="font-semibold">{profile.fullName}</p>
                          <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                            {profile.email}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">{profile.role}</td>
                        <td className="px-4 py-3.5">
                          {profile.deletedByName || 'Administrator'}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-emerald-900/70 dark:text-emerald-300/70">
                          {formatDhaka(profile.deletedAt)}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-[11px] font-medium tabular-nums ${
                            countdown.isExpiringSoon
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-emerald-900/70 dark:text-emerald-200/75'
                          }`}
                        >
                          {countdown.label}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex justify-end gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailProfile(profile)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                            {isSuperAdmin && (
                              <>
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() => void handleRestoreUser(profile)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Restore User
                                </button>
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    openPermanentDeleteModal(profile)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Permanently Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 4: Archived Items */}
      {activeTab === 'archived' && (
        <section className="overflow-hidden rounded-xl border border-emerald-200/70 bg-white dark:border-emerald-800/60 dark:bg-[#061D15]">
          <div className="flex flex-col gap-3 border-b border-emerald-100 p-4 dark:border-emerald-800/60 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-50">
                Archived User Accounts
              </h2>
              <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                {filteredArchivedProfiles.length} archived account
                {filteredArchivedProfiles.length === 1 ? '' : 's'}
              </p>
            </div>
            <label className="relative block">
              <span className="sr-only">Search archived users</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-800/45 dark:text-emerald-200/45" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search archived users…"
                className="h-9 w-full sm:w-64 rounded-lg border border-emerald-200 bg-white pl-8 pr-3 text-xs text-emerald-950 outline-none focus:border-emerald-600 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              />
            </label>
          </div>

          {filteredArchivedProfiles.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Archive className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                No archived users
              </h3>
              <p className="mt-1 text-xs text-emerald-900/60 dark:text-emerald-300/65">
                Archived user accounts are removed from active rosters while keeping historical records intact.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left">
                <thead className="bg-emerald-50/70 text-[10px] font-semibold uppercase tracking-wide text-emerald-900/65 dark:bg-emerald-950/30 dark:text-emerald-200/65">
                  <tr>
                    <th className="px-4 py-3">Archived User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Archived By</th>
                    <th className="px-4 py-3">Archived Time</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/50">
                  {filteredArchivedProfiles.map((profile) => {
                    const rowBusy = busyId === profile.userId;
                    const organizerCanSoftDelete =
                      isSuperAdmin || profile.role !== 'Organizer';
                    return (
                      <tr
                        key={profile.userId}
                        className="text-xs text-emerald-950 dark:text-emerald-50"
                      >
                        <td className="px-4 py-3.5">
                          <p className="font-semibold">{profile.fullName}</p>
                          <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                            {profile.email}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">{profile.role}</td>
                        <td className="px-4 py-3.5">
                          {profile.archivedByName || 'Administrator'}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-emerald-900/70 dark:text-emerald-300/70">
                          {formatDhaka(profile.archivedAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex justify-end gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailProfile(profile)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => void handleRestoreUser(profile)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore User
                              </button>
                            )}
                            {onMoveArchivedToDeleted &&
                              organizerCanSoftDelete && (
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() => {
                                    setBusyId(profile.userId);
                                    void onMoveArchivedToDeleted(
                                      profile.userId,
                                      'Moved from Archived Items to Deleted Items'
                                    ).finally(() => setBusyId(null));
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Soft Delete
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 5: Retention Policy & Automated Cleanup Logs */}
      {activeTab === 'retention' && (
        <div className="space-y-4">
          <section className="rounded-xl border border-emerald-200/70 bg-white p-5 dark:border-emerald-800/60 dark:bg-[#061D15]">
            <div className="flex flex-col gap-3 border-b border-emerald-100 pb-4 dark:border-emerald-800/60 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
                  <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-50">
                    Enterprise Retention Policies
                  </h2>
                </div>
                <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-300/70">
                  Configure how long soft-deleted records stay in the Recycle Bin before automatic permanent deletion.
                </p>
              </div>
              {isSuperAdmin && onRunRetentionCleanup && (
                <button
                  type="button"
                  disabled={runningCleanup}
                  onClick={() => void handleRunCleanupNow()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#042419] px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningCleanup
                    ? 'Running Retention Sweep…'
                    : 'Run Retention Cleanup Now'}
                </button>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(
                [
                  {
                    scope: 'notifications' as const,
                    title: 'Deleted Notifications',
                    desc: 'Personal inbox & notification trash items',
                  },
                  {
                    scope: 'announcements' as const,
                    title: 'Deleted Announcements',
                    desc: 'Soft-deleted portal notices & broadcasts',
                  },
                  {
                    scope: 'users' as const,
                    title: 'Deleted Users',
                    desc: 'Soft-deleted profiles & auth records',
                  },
                  {
                    scope: 'requests' as const,
                    title: 'Deleted Requests',
                    desc: 'Trashed rejected registration requests',
                  },
                ] as const
              ).map((item) => {
                const currentPolicy = retentionPolicies.find(
                  (p) => p.scope === item.scope
                );
                const currentDays = retentionDaysByScope[item.scope];
                const selectVal =
                  currentDays === null ? 'never' : String(currentDays);
                return (
                  <div
                    key={item.scope}
                    className="flex flex-col justify-between rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-3.5 dark:border-emerald-800/60 dark:bg-[#041811]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-950 dark:text-emerald-50">
                          {item.title}
                        </span>
                        <Clock className="h-3.5 w-3.5 text-emerald-700/70 dark:text-emerald-300/70 shrink-0" />
                      </div>
                      <p className="mt-1 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                        {item.desc}
                      </p>
                    </div>
                    <div className="mt-3 pt-3 border-t border-emerald-200/60 dark:border-emerald-800/50 space-y-1.5">
                      <label className="block text-[11px] font-semibold text-emerald-950 dark:text-emerald-100">
                        Auto-delete after
                        <select
                          aria-label={`${item.title} retention period`}
                          disabled={
                            !isSuperAdmin ||
                            !onUpdateRetentionPolicy ||
                            savingScope === item.scope
                          }
                          value={selectVal}
                          onChange={(e) =>
                            void handlePolicyChange(item.scope, e.target.value)
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-emerald-200 bg-white px-2.5 text-xs font-medium text-emerald-950 outline-none focus:border-emerald-600 disabled:opacity-60 dark:border-emerald-800/70 dark:bg-[#061D15] dark:text-emerald-50"
                        >
                          {RETENTION_OPTIONS.map((opt) => (
                            <option
                              key={opt.value === null ? 'never' : opt.value}
                              value={
                                opt.value === null ? 'never' : String(opt.value)
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {currentPolicy?.updatedByName && (
                        <p className="text-[10px] text-emerald-900/55 dark:text-emerald-300/60 truncate">
                          Updated by {currentPolicy.updatedByName}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-emerald-200/70 bg-white dark:border-emerald-800/60 dark:bg-[#061D15]">
            <div className="flex flex-col gap-3 border-b border-emerald-100 p-4 dark:border-emerald-800/60 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-50">
                  Retention, Cleanup &amp; Restore Logs
                </h2>
                <p className="mt-0.5 text-[11px] text-emerald-900/60 dark:text-emerald-300/65">
                  {isSuperAdmin
                    ? 'Audit history of automated cleanup runs, item restorations, and retention policy changes.'
                    : 'Retention cleanup and policy audit logs are visible to Super Admins.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: 'All Logs' },
                    { id: 'cleanup', label: 'Cleanup Logs' },
                    { id: 'restore', label: 'Restore Logs' },
                    { id: 'policy_updated', label: 'Policy Changes' },
                  ] as const
                ).map((filterItem) => (
                  <button
                    key={filterItem.id}
                    type="button"
                    onClick={() => setRetentionLogFilter(filterItem.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      retentionLogFilter === filterItem.id
                        ? 'bg-[#042419] text-white dark:bg-emerald-700'
                        : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200'
                    }`}
                  >
                    {filterItem.label}
                  </button>
                ))}
                <label className="relative block">
                  <span className="sr-only">Search retention logs</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-800/45 dark:text-emerald-200/45" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter retention logs…"
                    className="h-9 w-56 rounded-lg border border-emerald-200 bg-white pl-8 pr-3 text-xs text-emerald-950 outline-none focus:border-emerald-600 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
                  />
                </label>
              </div>
            </div>

            {!isSuperAdmin ? (
              <div className="px-6 py-12 text-center text-xs text-emerald-900/65 dark:text-emerald-300/70">
                Super Admin access is required to inspect retention cleanup &amp; policy logs.
              </div>
            ) : filteredRetentionLogs.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-emerald-900/60 dark:text-emerald-300/65">
                No retention cleanup or restore events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-left">
                  <thead className="bg-emerald-50/70 text-[10px] font-semibold uppercase tracking-wide text-emerald-900/65 dark:bg-emerald-950/30 dark:text-emerald-200/65">
                    <tr>
                      <th className="px-4 py-3">Timestamp (GMT+6)</th>
                      <th className="px-4 py-3">Event Type</th>
                      <th className="px-4 py-3">Scope</th>
                      <th className="px-4 py-3">Target</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/50">
                    {filteredRetentionLogs.slice(0, 150).map((entry) => (
                      <tr
                        key={entry.id}
                        className="text-xs text-emerald-950 dark:text-emerald-50"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums text-emerald-900/70 dark:text-emerald-300/70">
                          {formatDhaka(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold capitalize">
                          {entry.logType.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-3 capitalize">{entry.scope}</td>
                        <td className="px-4 py-3 font-medium">
                          {entry.targetLabel || '—'}
                        </td>
                        <td className="px-4 py-3">{entry.actorName}</td>
                        <td className="px-4 py-3 text-emerald-900/75 dark:text-emerald-200/75">
                          {entry.details}
                          {entry.itemsPurged > 0 && (
                            <span className="ml-1.5 font-mono font-semibold text-red-700 dark:text-red-300 tabular-nums">
                              ({entry.itemsPurged} purged)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* User Detail Modal */}
      <Modal
        open={detailProfile !== null}
        onClose={() => setDetailProfile(null)}
        title="Account Lifecycle Record"
        subtitle={
          detailProfile?.isDeleted
            ? 'Soft-deleted account in Recycle Bin'
            : 'Archived account in Recycle Bin'
        }
        footer={
          detailProfile && isSuperAdmin ? (
            <>
              <button
                type="button"
                disabled={busyId === detailProfile.userId}
                onClick={() => void handleRestoreUser(detailProfile)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore User
              </button>
              {detailProfile.isDeleted && (
                <button
                  type="button"
                  disabled={busyId === detailProfile.userId}
                  onClick={() => openPermanentDeleteModal(detailProfile)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Permanently Delete
                </button>
              )}
            </>
          ) : undefined
        }
      >
        {detailProfile && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/40">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                <UserRound className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                  {detailProfile.fullName}
                </p>
                <p className="mt-0.5 text-xs text-emerald-900/65 dark:text-emerald-200/70">
                  {detailProfile.role} · {detailProfile.accountStatus}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-100 p-3 dark:border-emerald-800/60">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800/60 dark:text-emerald-200/60">
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </div>
                <p className="mt-1.5 break-words text-xs font-medium text-emerald-950 dark:text-emerald-50">
                  {detailProfile.email}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-100 p-3 dark:border-emerald-800/60">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800/60 dark:text-emerald-200/60">
                  <Phone className="h-3.5 w-3.5" />
                  Mobile
                </div>
                <p className="mt-1.5 font-mono text-xs font-medium text-emerald-950 dark:text-emerald-50">
                  {detailProfile.phone || '—'}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-100 p-3 dark:border-emerald-800/60">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800/60 dark:text-emerald-200/60">
                  <Building2 className="h-3.5 w-3.5" />
                  Department / Institution
                </div>
                <p className="mt-1.5 text-xs font-medium text-emerald-950 dark:text-emerald-50">
                  {[detailProfile.department, detailProfile.institution]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-100 p-3 dark:border-emerald-800/60">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800/60 dark:text-emerald-200/60">
                  {detailProfile.isDeleted ? 'Deleted By / Time' : 'Archived By / Time'}
                </div>
                <p className="mt-1.5 text-xs font-medium text-emerald-950 dark:text-emerald-50">
                  {detailProfile.isDeleted
                    ? `${detailProfile.deletedByName || 'Admin'} · ${formatDhaka(detailProfile.deletedAt)}`
                    : `${detailProfile.archivedByName || 'Admin'} · ${formatDhaka(detailProfile.archivedAt)}`}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Permanent Hard-Delete Two-Step Confirmation Modal (Super Admin Only) */}
      <Modal
        open={permanentTarget !== null}
        onClose={() => setPermanentTarget(null)}
        title="Permanently delete user?"
        subtitle={
          permanentTarget
            ? `${permanentTarget.fullName} (${permanentTarget.email})`
            : undefined
        }
        dangerHeader
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPermanentTarget(null)}
              className="rounded-lg border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-100 dark:hover:bg-emerald-950/50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !permanentTarget ||
                !confirmChecked ||
                confirmEmailInput.trim().toLowerCase() !==
                  permanentTarget.email.trim().toLowerCase() ||
                busyId === permanentTarget.userId
              }
              onClick={() => void handleConfirmPermanentDelete()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {busyId === permanentTarget?.userId
                ? 'Deleting Permanently…'
                : 'Confirm Permanent Delete'}
            </button>
          </>
        }
      >
        {permanentTarget && (
          <div className="space-y-4 text-xs">
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <p className="font-medium leading-relaxed">
                This action will permanently remove the user's account, profile, role assignments, approval history, and authentication record.
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-emerald-200/80 p-3 dark:border-emerald-800/60 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-500"
              />
              <span className="text-emerald-950 dark:text-emerald-100 leading-relaxed">
                I understand that permanent deletion cannot be undone and will erase the authentication record from Supabase Auth.
              </span>
            </label>

            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Type <span className="font-mono text-red-600 dark:text-red-400">{permanentTarget.email}</span> to confirm
              <input
                type="text"
                value={confirmEmailInput}
                onChange={(e) => setConfirmEmailInput(e.target.value)}
                placeholder={permanentTarget.email}
                className="mt-1.5 h-10 w-full rounded-lg border border-emerald-200 bg-white px-3 text-xs text-emerald-950 outline-none focus:border-red-500 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              />
            </label>

            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Audit Reason (optional)
              <input
                type="text"
                value={deleteReasonNote}
                onChange={(e) => setDeleteReasonNote(e.target.value)}
                placeholder="Reason for permanent deletion…"
                className="mt-1.5 h-10 w-full rounded-lg border border-emerald-200 bg-white px-3 text-xs text-emerald-950 outline-none focus:border-emerald-600 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              />
            </label>
          </div>
        )}
      </Modal>

      {/* Notice permanent delete confirmation */}
      <Modal
        open={noticePermanentTarget !== null}
        onClose={() => setNoticePermanentTarget(null)}
        title="Delete announcement permanently?"
        subtitle={noticePermanentTarget?.title}
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNoticePermanentTarget(null)}
              className="rounded-lg border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (noticePermanentTarget) {
                  onPermanentDeleteAnnouncement(noticePermanentTarget.id);
                  setNoticePermanentTarget(null);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              Delete Permanently
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-emerald-900/80 dark:text-emerald-200/80">
          This announcement and its delivery summary will be removed permanently and cannot be restored.
        </p>
      </Modal>

      {/* Empty Notice Trash modal */}
      <Modal
        open={emptyNoticeTrashOpen}
        onClose={() => setEmptyNoticeTrashOpen(false)}
        title="Empty notification trash?"
        subtitle={`Permanently delete ${trashedNotices.length} trashed announcement${trashedNotices.length === 1 ? '' : 's'}.`}
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmptyNoticeTrashOpen(false)}
              className="rounded-lg border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onEmptyAnnouncementTrash();
                setEmptyNoticeTrashOpen(false);
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              Empty Notice Trash
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-emerald-900/80 dark:text-emerald-200/80">
          All announcements currently in Notice Trash will be permanently erased.
        </p>
      </Modal>

      {/* Personal Notification Permanent Delete Modal */}
      <Modal
        open={personalNotifPermanentTarget !== null}
        onClose={() => setPersonalNotifPermanentTarget(null)}
        title="Permanently Delete Notification?"
        subtitle={
          personalNotifPermanentTarget
            ? `${personalNotifPermanentTarget.representative.title}${
                personalNotifPermanentTarget.recipientCount > 1
                  ? ` (${personalNotifPermanentTarget.recipientCount} recipients)`
                  : ''
              }`
            : undefined
        }
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPersonalNotifPermanentTarget(null)}
              className="rounded-lg border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !personalNotifPermanentTarget ||
                busyId === personalNotifPermanentTarget.representative.id
              }
              onClick={async () => {
                if (!personalNotifPermanentTarget || !onPermanentDeletePersonalNotification) return;
                const rep = personalNotifPermanentTarget.representative;
                setBusyId(rep.id);
                try {
                  const err = await onPermanentDeletePersonalNotification(rep.id);
                  if (err) {
                    onNotify?.(err);
                  } else {
                    setPersonalNotifPermanentTarget(null);
                  }
                } finally {
                  setBusyId(null);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Delete Forever
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-emerald-900/80 dark:text-emerald-200/80">
          This notification and its recipient record(s) will be permanently removed across all users and cannot be restored.
        </p>
      </Modal>

      {/* Empty Personal Notification Trash Modal */}
      <Modal
        open={emptyPersonalNotifTrashOpen}
        onClose={() => setEmptyPersonalNotifTrashOpen(false)}
        title="Empty Notification Trash Globally?"
        subtitle={`Permanently purge ${groupedTrashedNotifications.length} grouped notification(s) and all eligible trashed notices.`}
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmptyPersonalNotifTrashOpen(false)}
              className="rounded-lg border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyId === '__empty-notif-trash__'}
              onClick={async () => {
                if (!onEmptyNotificationTrash) return;
                setBusyId('__empty-notif-trash__');
                try {
                  const err = await onEmptyNotificationTrash();
                  if (err) {
                    onNotify?.(err);
                  } else {
                    setEmptyPersonalNotifTrashOpen(false);
                  }
                } finally {
                  setBusyId(null);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Empty Notification Trash
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-emerald-900/80 dark:text-emerald-200/80">
          All eligible trashed notifications and announcements will be permanently deleted for all users with an audit record.
        </p>
      </Modal>
    </div>
  );
}
