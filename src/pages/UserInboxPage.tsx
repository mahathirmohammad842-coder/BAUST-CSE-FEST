import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Award,
  Bell,
  BellRing,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  History,
  Inbox,
  Mail,
  MailOpen,
  MapPin,
  Megaphone,
  MessageSquare,
  Monitor,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import { PriorityBadge } from '../components/Badge';
import { ChannelPill } from '../components/ChannelPill';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { NotificationPreferencesPanel } from '../components/NotificationPreferencesPanel';
import {
  ALL_CHANNELS,
  ALL_NOTIFICATION_TYPES,
  BAUST_ROOMS,
} from '../data/mockData';
import type {
  ActivityLogEntry,
  Announcement,
  ApprovalLog,
  ApprovalStatus,
  EnterpriseNotificationCategory,
  EnterpriseNotificationFilter,
  EnterpriseNotificationPreferences,
  EventInfoRequest,
  IncidentReport,
  IncidentSeverity,
  NotificationChannel,
  NotificationSoundEventType,
  NotificationType,
  OrganizerContact,
  OrganizerMessageThread,
  PresenceUserEntry,
  RetentionDaysOption,
  RoleChangeLog,
  RoomRecord,
  StaffNotificationAlert,
  SystemUser,
  UserPreferenceMatrix,
  WorkspaceRole,
} from '../types';
import { DEFAULT_ENTERPRISE_NOTIFICATION_PREFS } from '../lib/notificationSound';
import type {
  NotificationActionEvent,
  NotificationActionName,
  PersonalNotificationState,
} from '../utils/notificationActions';
import { createDefaultPersonalNotificationState } from '../utils/notificationActions';
import {
  formatDhakaDateTime,
  formatDhakaTimeOnly,
  getPriorityWeight,
  isAnnouncementVisibleToRole,
} from '../utils/formatters';
import { getAttachmentsForChannel } from '../utils/attachmentUtils';
import { computeRetentionCountdown } from '../utils/retentionUtils';

interface UserInboxPageProps {
  activeRole: WorkspaceRole;
  managementRole?: WorkspaceRole;
  approvalStatus?: ApprovalStatus;
  activeUser: SystemUser;
  announcements: Announcement[];
  rooms?: RoomRecord[];
  initialSelectedNoticeId?: string | null;
  preferences: UserPreferenceMatrix;
  notificationStates: Record<string, PersonalNotificationState>;
  notificationEvents: NotificationActionEvent[];
  organizerContacts?: OrganizerContact[];
  messageThreads?: OrganizerMessageThread[];
  incidentReports?: IncidentReport[];
  infoRequests?: EventInfoRequest[];
  presenceByUserId?: Record<string, PresenceUserEntry>;
  staffNotifications?: StaffNotificationAlert[];
  notificationRetentionDays?: RetentionDaysOption;
  roleChangeLogs?: RoleChangeLog[];
  approvalLogs?: ApprovalLog[];
  activityLogs?: ActivityLogEntry[];
  enterpriseNotificationPrefs?: EnterpriseNotificationPreferences;
  onUpdateEnterpriseNotificationPrefs?: (
    next: EnterpriseNotificationPreferences
  ) => void;
  onTestNotificationToast?: (eventType: NotificationSoundEventType) => void;
  onUpdateStaffNotificationState?: (
    notificationId: string,
    patch: { isRead?: boolean; isArchived?: boolean; isDeleted?: boolean }
  ) => Promise<void> | void;
  onNotify?: (message: string) => void;
  onSendOrganizerMessage?: (
    recipientId: string | null,
    subject: string,
    body: string
  ) => Promise<string | null>;
  onReplyOrganizerMessage?: (
    threadId: string,
    body: string
  ) => Promise<string | null>;
  onSubmitIncident?: (
    category: string,
    location: string,
    severity: IncidentSeverity,
    description: string
  ) => Promise<string | null>;
  onSubmitInfoRequest?: (
    topic: string,
    question: string
  ) => Promise<string | null>;
  onUpdatePreferences: (next: UserPreferenceMatrix) => void;
  onResetPreferences: () => void;
  onToggleRead: (
    announcementId: string,
    role: WorkspaceRole,
    nextRead: boolean
  ) => void;
  onMarkAllRead: (role: WorkspaceRole) => void;
  onUpdateNotificationAction: (
    notificationId: string,
    patch: Partial<PersonalNotificationState>,
    action: NotificationActionName,
    detail?: string
  ) => void;
  onBulkUpdateNotifications: (
    notificationIds: string[],
    patch: Partial<PersonalNotificationState>,
    action: NotificationActionName
  ) => void;
  onRecordNotificationView: (notificationId: string) => void;
  onRecordNotificationReadTime: (
    notificationId: string,
    seconds: number
  ) => void;
  onTrackClick: (
    announcementId: string,
    attachmentId?: string,
    attachmentAction?: 'view' | 'download'
  ) => void;
  trashedAnnouncementIds?: string[];
  onGlobalDeleteAnnouncement?: (id: string) => Promise<string | null> | void;
  onGlobalRestoreAnnouncement?: (id: string) => Promise<string | null> | void;
  onGlobalPermanentDeleteAnnouncement?: (
    id: string
  ) => Promise<string | null> | void;
  onGlobalDeleteNotification?: (
    notificationId: string,
    permanent?: boolean
  ) => Promise<string | null> | void;
  onGlobalRestoreNotification?: (
    notificationId: string
  ) => Promise<string | null> | void;
  onEmptyNotificationTrash?: () => Promise<string | null> | void;
}

type UnifiedCategoryFilter = 'All' | EnterpriseNotificationCategory;

interface UnifiedNotificationItem {
  id: string;
  sourceKind: 'announcement' | 'cloud-alert' | 'event-feed';
  title: string;
  body: string;
  summary: string;
  category: EnterpriseNotificationCategory;
  senderName: string;
  senderRole?: string;
  priority: 'Emergency' | 'High' | 'Normal' | 'Low';
  channel: string;
  createdAt: string;
  isRead: boolean;
  isArchived: boolean;
  archivedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  isStarred: boolean;
  isSaved: boolean;
  isPinned: boolean;
  announcement?: Announcement;
  cloudAlert?: StaffNotificationAlert;
  stateKey: string;
  metadata?: { label: string; value: string }[];
  actionRouteHint?: string;
  globallyTrashed?: boolean;
  deletedByLabel?: string;
}

const ALL_CATEGORIES: {
  id: UnifiedCategoryFilter;
  label: string;
  icon: typeof Bell;
  superAdminOnly?: boolean;
}[] = [
  { id: 'All', label: 'All Categories', icon: Inbox },
  { id: 'System', label: 'System', icon: Monitor, superAdminOnly: true },
  { id: 'Announcement', label: 'Announcement', icon: Megaphone },
  { id: 'Approval', label: 'Approval', icon: UserCheck, superAdminOnly: true },
  {
    id: 'Role Changes',
    label: 'Role Changes',
    icon: Award,
    superAdminOnly: true,
  },
  { id: 'Events', label: 'Events', icon: Calendar },
  { id: 'Messages', label: 'Messages', icon: MessageSquare },
  { id: 'Security', label: 'Security', icon: ShieldCheck, superAdminOnly: true },
  { id: 'Alerts', label: 'Alerts', icon: AlertTriangle },
];

const FILTER_TABS: EnterpriseNotificationFilter[] = [
  'All',
  'Unread',
  'Read',
  'High Priority',
  'Archived',
  'Trash',
];

const MAX_RECENT_SEARCHES = 5;

function loadRecentSearches(role: WorkspaceRole): string[] {
  try {
    const raw = window.localStorage.getItem(
      `baust_inbox_recent_searches_${role}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((item): item is string => typeof item === 'string')
          .slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(role: WorkspaceRole, queries: string[]) {
  try {
    window.localStorage.setItem(
      `baust_inbox_recent_searches_${role}`,
      JSON.stringify(queries.slice(0, MAX_RECENT_SEARCHES))
    );
  } catch {
    // Ignore storage errors
  }
}

function mapAnnouncementCategory(
  notice: Announcement
): EnterpriseNotificationCategory {
  if (notice.type === 'Emergency Alert') return 'Alerts';
  if (
    notice.type === 'Schedule / Room Change' ||
    notice.type === 'Competition Update' ||
    notice.type === 'Ceremony'
  ) {
    return 'Events';
  }
  const catLower = `${notice.category} ${notice.title}`.toLowerCase();
  if (
    catLower.includes('security') ||
    catLower.includes('password') ||
    catLower.includes('access')
  ) {
    return 'Security';
  }
  if (catLower.includes('system') || catLower.includes('maintenance')) {
    return 'System';
  }
  return 'Announcement';
}

function normalizeCloudAlertCategory(
  raw?: string,
  title?: string,
  priority?: string
): EnterpriseNotificationCategory {
  const val = (raw ?? '').trim().toLowerCase();
  const titleLower = (title ?? '').toLowerCase();
  if (val === 'system' || titleLower.includes('system')) return 'System';
  if (val === 'approval' || val === 'approvals' || titleLower.includes('approv'))
    return 'Approval';
  if (val === 'role changes' || val === 'role' || titleLower.includes('role'))
    return 'Role Changes';
  if (val === 'events' || val === 'event' || titleLower.includes('schedule'))
    return 'Events';
  if (val === 'messages' || val === 'message' || titleLower.includes('message'))
    return 'Messages';
  if (val === 'security' || titleLower.includes('security')) return 'Security';
  if (
    val === 'alerts' ||
    val === 'alert' ||
    priority === 'Emergency' ||
    titleLower.includes('emergency') ||
    titleLower.includes('incident')
  ) {
    return 'Alerts';
  }
  return 'Announcement';
}

function normalizePriority(
  raw?: string
): 'Emergency' | 'High' | 'Normal' | 'Low' {
  if (raw === 'Emergency') return 'Emergency';
  if (raw === 'High') return 'High';
  if (raw === 'Low') return 'Low';
  return 'Normal';
}

function toIsoDateKey(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function UserInboxPage({
  activeRole,
  managementRole,
  approvalStatus = 'Approved',
  activeUser,
  announcements,
  rooms = [],
  initialSelectedNoticeId = null,
  preferences,
  notificationStates,
  notificationEvents,
  organizerContacts = [],
  messageThreads = [],
  incidentReports = [],
  infoRequests = [],
  presenceByUserId = {},
  staffNotifications = [],
  notificationRetentionDays = 30,
  roleChangeLogs = [],
  approvalLogs = [],
  activityLogs = [],
  enterpriseNotificationPrefs = DEFAULT_ENTERPRISE_NOTIFICATION_PREFS,
  onUpdateEnterpriseNotificationPrefs,
  onTestNotificationToast,
  onUpdateStaffNotificationState,
  onNotify,
  onSendOrganizerMessage,
  onReplyOrganizerMessage,
  onSubmitIncident,
  onSubmitInfoRequest,
  onUpdatePreferences,
  onResetPreferences,
  onToggleRead,
  onMarkAllRead,
  onUpdateNotificationAction,
  onBulkUpdateNotifications,
  onRecordNotificationView,
  onRecordNotificationReadTime,
  onTrackClick,
  trashedAnnouncementIds = [],
  onGlobalDeleteAnnouncement,
  onGlobalRestoreAnnouncement,
  onGlobalPermanentDeleteAnnouncement,
  onGlobalDeleteNotification,
  onGlobalRestoreNotification,
  onEmptyNotificationTrash,
}: UserInboxPageProps) {
  const effectiveStaffRole = managementRole ?? activeRole;
  const isSuperAdmin = activeRole === 'Super Admin';
  const isStaffGlobalManager =
    effectiveStaffRole === 'Super Admin' || effectiveStaffRole === 'Organizer';
  const canGlobalManage = Boolean(
    isStaffGlobalManager &&
      (onGlobalDeleteAnnouncement || onGlobalDeleteNotification)
  );

  // Filters & Navigation State
  const [selectedCategory, setSelectedCategory] =
    useState<UnifiedCategoryFilter>('All');
  const [activeFilter, setActiveFilter] =
    useState<EnterpriseNotificationFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches(activeRole)
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    initialSelectedNoticeId
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Panels & Modals
  const [prefsDrawerOpen, setPrefsDrawerOpen] = useState(false);
  const [prefsTab, setPrefsTab] = useState<'channels' | 'sound' | 'matrix'>(
    'channels'
  );
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quick Actions Menu & Modals
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const [activeQuickModal, setActiveQuickModal] = useState<
    'incident' | 'info' | 'organizer' | 'support-history' | null
  >(null);
  const [supportTab, setSupportTab] = useState<
    'messages' | 'incidents' | 'info'
  >('messages');

  const roomOptions = useMemo(() => {
    const dynamicNames = rooms.map((r) => r.name).filter(Boolean);
    return dynamicNames.length > 0 ? dynamicNames : BAUST_ROOMS;
  }, [rooms]);

  const [incidentType, setIncidentType] = useState('Lab / Hardware Issue');
  const [incidentRoom, setIncidentRoom] = useState(
    () => roomOptions[0] ?? 'CSE Lab 302'
  );
  const [incidentSeverity, setIncidentSeverity] =
    useState<IncidentSeverity>('Medium');
  const [incidentDetails, setIncidentDetails] = useState('');
  const [infoTopic, setInfoTopic] = useState('Competition Rules & Timing');
  const [infoQuestion, setInfoQuestion] = useState('');
  const [selectedOrganizerId, setSelectedOrganizerId] = useState('');
  const [organizerSubject, setOrganizerSubject] = useState('');
  const [organizerMessage, setOrganizerMessage] = useState('');
  const [threadReplyDrafts, setThreadReplyDrafts] = useState<
    Record<string, string>
  >({});
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [pendingTrashConfirm, setPendingTrashConfirm] = useState<
    | { mode: 'single'; item: UnifiedNotificationItem }
    | { mode: 'bulk'; items: UnifiedNotificationItem[] }
    | null
  >(null);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<
    | { mode: 'single'; item: UnifiedNotificationItem }
    | { mode: 'bulk'; items: UnifiedNotificationItem[] }
    | null
  >(null);
  const [emptyTrashConfirmOpen, setEmptyTrashConfirmOpen] = useState(false);
  const [trashActionBusy, setTrashActionBusy] = useState(false);

  const flashFeedback = (message: string) => {
    setFeedback(message);
    onNotify?.(message);
    window.setTimeout(() => {
      setFeedback((current) => (current === message ? null : current));
    }, 3200);
  };

  const visibleCategories = useMemo(
    () =>
      isSuperAdmin
        ? ALL_CATEGORIES
        : ALL_CATEGORIES.filter((cat) => !cat.superAdminOnly),
    [isSuperAdmin]
  );

  useEffect(() => {
    setRecentSearches(loadRecentSearches(activeRole));
    setSelectedIds([]);
  }, [activeRole]);

  useEffect(() => {
    if (
      !isSuperAdmin &&
      (selectedCategory === 'System' ||
        selectedCategory === 'Approval' ||
        selectedCategory === 'Role Changes' ||
        selectedCategory === 'Security')
    ) {
      setSelectedCategory('All');
    }
  }, [isSuperAdmin, selectedCategory]);

  useEffect(() => {
    if (initialSelectedNoticeId) {
      setSelectedItemId(initialSelectedNoticeId);
      setActiveFilter('All');
      setSelectedCategory('All');
    }
  }, [initialSelectedNoticeId]);

  useEffect(() => {
    if (!quickMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        quickMenuRef.current &&
        !quickMenuRef.current.contains(event.target as Node)
      ) {
        setQuickMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuickMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [quickMenuOpen]);

  // Build Unified Enterprise Notification Feed
  const unifiedItems = useMemo<UnifiedNotificationItem[]>(() => {
    const items: UnifiedNotificationItem[] = [];
    const seenAnnouncementIds = new Set<string>();
    const globalTrashedSet = new Set<string>(trashedAnnouncementIds);
    for (const notice of announcements) {
      if (notice.trashedAt) {
        globalTrashedSet.add(notice.id);
      }
    }

    // 1. Delivered announcements visible to active role (Staff managers also see eligible globally trashed notices in Trash)
    for (const notice of announcements) {
      const isGloballyTrashed = Boolean(notice.trashedAt);
      if (isGloballyTrashed) {
        if (!canGlobalManage) continue;
        if (
          !isSuperAdmin &&
          (notice.trashedByRole === 'Super Admin' ||
            notice.senderRole === 'Super Admin' ||
            (notice.senderId && notice.senderId !== activeUser.id))
        ) {
          continue;
        }
      }
      if (notice.status !== 'Delivered') continue;
      if (!isSuperAdmin && !isAnnouncementVisibleToRole(notice, activeRole)) {
        continue;
      }
      seenAnnouncementIds.add(notice.id);
      const state =
        notificationStates[notice.id] ??
        createDefaultPersonalNotificationState();
      const isRead =
        state.read ||
        notice.isReadByUserId?.[activeUser.id] ||
        notice.isReadByCurrentRole?.[activeRole] ||
        false;
      const createdAt = notice.publishedAt || notice.createdAt;
      const rawCategory = mapAnnouncementCategory(notice);
      const safeCategory: EnterpriseNotificationCategory =
        !isSuperAdmin &&
        (rawCategory === 'System' ||
          rawCategory === 'Approval' ||
          rawCategory === 'Role Changes' ||
          rawCategory === 'Security')
          ? 'Announcement'
          : rawCategory;
      const deletedByLabel = notice.trashedBy
        ? `${notice.trashedBy}${notice.trashedByRole ? ` (${notice.trashedByRole})` : ''}`
        : notice.trashedByRole || undefined;
      items.push({
        id: notice.id,
        sourceKind: 'announcement',
        title: notice.title,
        body: notice.body,
        summary: notice.summary || notice.body.slice(0, 140),
        category: safeCategory,
        senderName: notice.senderName || 'BAUST CSE Fest Organizing Committee',
        senderRole: notice.senderRole,
        priority: normalizePriority(notice.priority),
        channel: notice.channels.join(', ') || 'In-App',
        createdAt,
        isRead,
        isArchived: isGloballyTrashed ? false : state.archived,
        archivedAt: isGloballyTrashed ? null : state.archivedAt,
        isDeleted: isGloballyTrashed || state.deleted,
        deletedAt: notice.trashedAt ?? state.deletedAt,
        isStarred: state.starred,
        isSaved: state.saved,
        isPinned: isGloballyTrashed ? false : state.pinned,
        announcement: notice,
        stateKey: notice.id,
        globallyTrashed: isGloballyTrashed,
        deletedByLabel,
        metadata: [
          { label: 'Notice Type', value: notice.type },
          { label: 'Department / Scope', value: notice.category || 'General' },
          ...(notice.targeting.rooms.length > 0
            ? [{ label: 'Venue / Room', value: notice.targeting.rooms.join(', ') }]
            : []),
          ...(isGloballyTrashed && deletedByLabel
            ? [{ label: 'Deleted Globally By', value: deletedByLabel }]
            : []),
        ],
      });
    }

    // 2. Cloud `public.notifications` rows addressed to the active user
    for (const alert of staffNotifications) {
      if (alert.userId !== activeUser.id) continue;
      if (
        (alert.deletedBySuperAdmin || alert.deletedByRole === 'Super Admin') &&
        !isSuperAdmin
      ) {
        continue;
      }
      if (alert.deletedByRole === 'Organizer' && !canGlobalManage) continue;
      if (alert.announcementId) {
        if (globalTrashedSet.has(alert.announcementId)) continue;
        if (seenAnnouncementIds.has(alert.announcementId)) continue;
      }
      const itemId = `cloud-alert:${alert.id}`;
      const rawAlertCategory = normalizeCloudAlertCategory(
        alert.category,
        alert.title,
        alert.priority
      );
      const safeAlertCategory: EnterpriseNotificationCategory =
        !isSuperAdmin &&
        (rawAlertCategory === 'System' ||
          rawAlertCategory === 'Approval' ||
          rawAlertCategory === 'Role Changes' ||
          rawAlertCategory === 'Security')
          ? 'Announcement'
          : rawAlertCategory;
      const alertDeletedBy = alert.deletedByName
        ? `${alert.deletedByName}${
            alert.deletedBySuperAdmin || alert.deletedByRole === 'Super Admin'
              ? ' (Super Admin)'
              : alert.deletedByRole === 'Organizer'
                ? ' (Organizer)'
                : ''
          }`
        : alert.deletedBySuperAdmin || alert.deletedByRole === 'Super Admin'
          ? 'Super Admin'
          : alert.deletedByRole === 'Organizer'
            ? 'Organizer'
            : undefined;
      const isGlobalAlertTrash = Boolean(
        alert.deletedBySuperAdmin ||
          alert.deletedByRole === 'Super Admin' ||
          alert.deletedByRole === 'Organizer'
      );
      items.push({
        id: itemId,
        sourceKind: 'cloud-alert',
        title: alert.title || 'Platform Notification',
        body: alert.body || 'System notification alert recorded in workspace.',
        summary: (alert.body || '').slice(0, 140),
        category: safeAlertCategory,
        senderName: alert.senderName || 'BAUST CSE Fest System',
        priority: normalizePriority(alert.priority),
        channel: alert.channel || 'In-App',
        createdAt: alert.createdAt,
        isRead: alert.isRead,
        isArchived: Boolean(alert.isArchived),
        archivedAt: alert.archivedAt ?? null,
        isDeleted: Boolean(alert.isDeleted),
        deletedAt: alert.deletedAt ?? null,
        isStarred: false,
        isSaved: false,
        isPinned: false,
        cloudAlert: alert,
        stateKey: itemId,
        globallyTrashed: isGlobalAlertTrash,
        deletedByLabel: alertDeletedBy,
        metadata: [
          { label: 'Channel', value: alert.channel || 'In-App' },
          ...(isSuperAdmin
            ? [{ label: 'Recipient ID', value: alert.userId }]
            : []),
          ...(alert.isDeleted && alertDeletedBy
            ? [{ label: 'Deleted Globally By', value: alertDeletedBy }]
            : []),
        ],
      });
    }

    // 3. Approval events (Approval category — Super Admin Enterprise Notification Center only)
    if (isSuperAdmin) {
      for (const log of approvalLogs) {
      const stateKey = `approval-evt:${log.id}`;
      const state =
        notificationStates[stateKey] ??
        createDefaultPersonalNotificationState();
      items.push({
        id: stateKey,
        sourceKind: 'event-feed',
        title:
          log.newStatus === 'Approved'
            ? `Account Approved: ${log.userName}`
            : log.newStatus === 'Rejected'
              ? `Registration Rejected: ${log.userName}`
              : `Approval Updated (${log.newStatus}): ${log.userName}`,
        body:
          log.approvalNotes ||
          `Approval status updated from ${log.previousStatus} to ${log.newStatus} by ${log.actorName}.`,
        summary: `${log.previousStatus} -> ${log.newStatus} · By ${log.actorName}`,
        category: 'Approval',
        senderName: log.actorName || 'Approval Authority',
        priority: log.newStatus === 'Rejected' ? 'High' : 'Normal',
        channel: 'In-App',
        createdAt: log.createdAt,
        isRead: state.read,
        isArchived: state.archived,
        archivedAt: state.archivedAt,
        isDeleted: state.deleted,
        deletedAt: state.deletedAt,
        isStarred: state.starred,
        isSaved: state.saved,
        isPinned: state.pinned,
        stateKey,
        metadata: [
          { label: 'Target User', value: log.userEmail },
          { label: 'Previous Status', value: log.previousStatus },
          { label: 'New Status', value: log.newStatus },
        ],
      });
    }
    }

    // 4. Role changes (Role Changes category — Super Admin Enterprise Notification Center only)
    if (isSuperAdmin) {
      for (const rc of roleChangeLogs) {
      const stateKey = `role-evt:${rc.id}`;
      const state =
        notificationStates[stateKey] ??
        createDefaultPersonalNotificationState();
      items.push({
        id: stateKey,
        sourceKind: 'event-feed',
        title: `Role Assigned: ${rc.userName} -> ${rc.newRole}`,
        body:
          rc.notes ||
          `Role updated from ${rc.previousRole} to ${rc.newRole} by ${rc.changedByName}. Permissions synchronized automatically.`,
        summary: `${rc.previousRole} -> ${rc.newRole} · Updated by ${rc.changedByName}`,
        category: 'Role Changes',
        senderName: rc.changedByName || 'Super Admin',
        priority: rc.newRole === 'Organizer' || rc.newRole === 'Super Admin' ? 'High' : 'Normal',
        channel: 'In-App',
        createdAt: rc.changedAt,
        isRead: state.read,
        isArchived: state.archived,
        archivedAt: state.archivedAt,
        isDeleted: state.deleted,
        deletedAt: state.deletedAt,
        isStarred: state.starred,
        isSaved: state.saved,
        isPinned: state.pinned,
        stateKey,
        metadata: [
          { label: 'Account', value: rc.userEmail },
          { label: 'Previous Role', value: rc.previousRole },
          { label: 'Current Role', value: rc.newRole },
        ],
      });
    }
    }

    // 5. Organizer direct messages & replies (Messages category)
    for (const thread of messageThreads) {
      const latestReply = thread.replies[thread.replies.length - 1];
      const latestAt =
        latestReply?.createdAt || thread.lastMessageAt || thread.createdAt;
      const stateKey = `msg-evt:${thread.id}:${thread.replies.length}`;
      const state =
        notificationStates[stateKey] ??
        createDefaultPersonalNotificationState();
      items.push({
        id: stateKey,
        sourceKind: 'event-feed',
        title: latestReply
          ? `Reply on "${thread.subject}"`
          : `Message: ${thread.subject}`,
        body: latestReply ? latestReply.body : thread.body,
        summary: latestReply
          ? `${latestReply.authorName}: ${latestReply.body.slice(0, 110)}`
          : `To ${thread.recipientOrganizerName}: ${thread.body.slice(0, 110)}`,
        category: 'Messages',
        senderName: latestReply?.authorName || thread.senderName,
        priority: thread.status === 'Replied' ? 'High' : 'Normal',
        channel: 'Direct Message',
        createdAt: latestAt,
        isRead: state.read,
        isArchived: state.archived,
        archivedAt: state.archivedAt,
        isDeleted: state.deleted,
        deletedAt: state.deletedAt,
        isStarred: state.starred,
        isSaved: state.saved,
        isPinned: state.pinned,
        stateKey,
        metadata: [
          { label: 'Status', value: thread.status },
          { label: 'Recipient', value: thread.recipientOrganizerName },
          { label: 'Replies', value: String(thread.replies.length) },
        ],
      });
    }

    // 6. Security & System Activity Logs (Super Admin Enterprise Notification Center only)
    if (isSuperAdmin) {
      for (const act of activityLogs.slice(0, 80)) {
        const actionLower = act.action.toLowerCase();
        const isSecurity =
          act.category === 'security' ||
          actionLower.includes('block') ||
          actionLower.includes('suspend') ||
          actionLower.includes('password') ||
          actionLower.includes('security') ||
          actionLower.includes('delete') ||
          actionLower.includes('verify');
        const isSystem =
          act.category === 'governance' ||
          actionLower.includes('retention') ||
          actionLower.includes('restore') ||
          actionLower.includes('profile') ||
          actionLower.includes('sync');
        if (!isSecurity && !isSystem) continue;

        const stateKey = `act-evt:${act.id}`;
        const state =
          notificationStates[stateKey] ??
          createDefaultPersonalNotificationState();
        items.push({
          id: stateKey,
          sourceKind: 'event-feed',
          title: `${act.action.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`,
          body: act.details || `${act.actorName} performed ${act.action}.`,
          summary: `${act.actorName} · ${act.details || act.action}`,
          category: isSecurity ? 'Security' : 'System',
          senderName: act.actorName || 'System Audit Engine',
          priority:
            actionLower.includes('block') || actionLower.includes('delete')
              ? 'High'
              : 'Normal',
          channel: 'System Audit',
          createdAt: act.createdAt,
          isRead: state.read,
          isArchived: state.archived,
          archivedAt: state.archivedAt,
          isDeleted: state.deleted,
          deletedAt: state.deletedAt,
          isStarred: state.starred,
          isSaved: state.saved,
          isPinned: state.pinned,
          stateKey,
          metadata: [
            { label: 'Actor', value: act.actorName },
            { label: 'Event Type', value: act.action },
          ],
        });
      }
    }

    // 7. Incident alerts (Alerts category) & Info Requests (Events category)
    for (const inc of incidentReports) {
      if (!isSuperAdmin && inc.reporterId !== activeUser.id) continue;
      const stateKey = `inc-evt:${inc.id}:${inc.status}`;
      const state =
        notificationStates[stateKey] ??
        createDefaultPersonalNotificationState();
      items.push({
        id: stateKey,
        sourceKind: 'event-feed',
        title: `Incident ${inc.referenceCode}: ${inc.category} (${inc.status})`,
        body: inc.resolutionNotes
          ? `${inc.description}\n\nResolution: ${inc.resolutionNotes}`
          : inc.description,
        summary: `${inc.location} · Severity: ${inc.severity} · Status: ${inc.status}`,
        category: 'Alerts',
        senderName: inc.resolvedByName || inc.reporterName,
        priority:
          inc.severity === 'Critical'
            ? 'Emergency'
            : inc.severity === 'High'
              ? 'High'
              : 'Normal',
        channel: 'Operations',
        createdAt: inc.updatedAt || inc.createdAt,
        isRead: state.read,
        isArchived: state.archived,
        archivedAt: state.archivedAt,
        isDeleted: state.deleted,
        deletedAt: state.deletedAt,
        isStarred: state.starred,
        isSaved: state.saved,
        isPinned: state.pinned,
        stateKey,
        metadata: [
          { label: 'Reference', value: inc.referenceCode },
          { label: 'Location', value: inc.location },
          { label: 'Severity', value: inc.severity },
        ],
      });
    }

    // Sort newest first, pinned on top when not in Trash
    return items.sort((a, b) => {
      if (!a.isDeleted && !b.isDeleted) {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      }
      const pDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
      if (
        (a.priority === 'Emergency' || b.priority === 'Emergency') &&
        !a.isRead &&
        !b.isRead &&
        pDiff !== 0
      ) {
        return pDiff;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [
    activityLogs,
    activeRole,
    activeUser.id,
    announcements,
    approvalLogs,
    canGlobalManage,
    incidentReports,
    isSuperAdmin,
    messageThreads,
    notificationStates,
    roleChangeLogs,
    staffNotifications,
    trashedAnnouncementIds,
  ]);

  // Filter counts for header & left category rail
  const categoryUnreadCounts = useMemo(() => {
    const counts: Record<UnifiedCategoryFilter, number> = {
      All: 0,
      System: 0,
      Announcement: 0,
      Approval: 0,
      'Role Changes': 0,
      Events: 0,
      Messages: 0,
      Security: 0,
      Alerts: 0,
    };
    for (const item of unifiedItems) {
      if (item.isDeleted || item.isArchived || item.isRead) continue;
      counts.All += 1;
      counts[item.category] += 1;
    }
    return counts;
  }, [unifiedItems]);

  const filterCounts = useMemo(() => {
    let all = 0;
    let unread = 0;
    let read = 0;
    let highPriority = 0;
    let archived = 0;
    let trash = 0;
    for (const item of unifiedItems) {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        continue;
      }
      if (item.isDeleted) {
        trash += 1;
        continue;
      }
      if (item.isArchived) {
        archived += 1;
        continue;
      }
      all += 1;
      if (item.isRead) read += 1;
      else unread += 1;
      if (item.priority === 'Emergency' || item.priority === 'High') {
        highPriority += 1;
      }
    }
    return {
      All: all,
      Unread: unread,
      Read: read,
      'High Priority': highPriority,
      Archived: archived,
      Trash: trash,
    };
  }, [selectedCategory, unifiedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedItems.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (activeFilter === 'Trash') {
        if (!item.isDeleted) return false;
      } else if (activeFilter === 'Archived') {
        if (item.isDeleted || !item.isArchived) return false;
      } else {
        if (item.isDeleted || item.isArchived) return false;
        if (activeFilter === 'Unread' && item.isRead) return false;
        if (activeFilter === 'Read' && !item.isRead) return false;
        if (
          activeFilter === 'High Priority' &&
          item.priority !== 'Emergency' &&
          item.priority !== 'High'
        ) {
          return false;
        }
      }

      if (dateFilter && toIsoDateKey(item.createdAt) !== dateFilter) {
        return false;
      }

      if (q) {
        const haystack =
          `${item.title} ${item.senderName} ${item.category} ${item.summary} ${item.body}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [activeFilter, dateFilter, searchQuery, selectedCategory, unifiedItems]);

  const selectedItem = useMemo(
    () =>
      filteredItems.find((item) => item.id === selectedItemId) ??
      unifiedItems.find((item) => item.id === selectedItemId) ??
      filteredItems[0] ??
      null,
    [filteredItems, selectedItemId, unifiedItems]
  );

  // Track view & read duration on announcement-backed items
  const activeViewNoticeId =
    selectedItem?.sourceKind === 'announcement' ? selectedItem.id : null;

  useEffect(() => {
    if (!activeViewNoticeId) return;
    onRecordNotificationView(activeViewNoticeId);
    const openedAt = Date.now();
    return () => {
      const elapsedSeconds = Math.max(
        1,
        Math.round((Date.now() - openedAt) / 1000)
      );
      if (elapsedSeconds >= 2) {
        onRecordNotificationReadTime(activeViewNoticeId, elapsedSeconds);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeViewNoticeId]);

  // Unified Read / Archive / Delete / Restore Handlers
  const handleItemReadToggle = async (
    item: UnifiedNotificationItem,
    nextRead: boolean
  ) => {
    if (item.sourceKind === 'announcement' && item.announcement) {
      onToggleRead(item.announcement.id, activeRole, nextRead);
      return;
    }
    if (item.sourceKind === 'cloud-alert' && item.cloudAlert) {
      await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
        isRead: nextRead,
      });
      return;
    }
    onUpdateNotificationAction(
      item.stateKey,
      { read: nextRead },
      nextRead ? 'read' : 'unread'
    );
  };

  const handleItemArchiveToggle = async (
    item: UnifiedNotificationItem,
    nextArchived: boolean
  ) => {
    if (item.sourceKind === 'cloud-alert' && item.cloudAlert) {
      await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
        isArchived: nextArchived,
      });
      flashFeedback(
        nextArchived
          ? 'Notification archived.'
          : 'Notification restored from archive.'
      );
      return;
    }
    onUpdateNotificationAction(
      item.stateKey,
      {
        archived: nextArchived,
        archivedAt: nextArchived ? new Date().toISOString() : null,
      },
      nextArchived ? 'archived' : 'unarchived'
    );
    flashFeedback(
      nextArchived
        ? 'Notification archived.'
        : 'Notification moved back to Inbox.'
    );
  };

  const isGloballyManagedItem = (item: UnifiedNotificationItem) => {
    if (!canGlobalManage) return false;
    if (item.sourceKind === 'announcement' && item.announcement) {
      if (isSuperAdmin) return true;
      return (
        item.announcement.senderRole !== 'Super Admin' &&
        item.announcement.trashedByRole !== 'Super Admin' &&
        (!item.announcement.senderId || item.announcement.senderId === activeUser.id)
      );
    }
    if (item.sourceKind === 'cloud-alert' && item.cloudAlert) {
      if (isSuperAdmin) return true;
      if (
        item.cloudAlert.deletedBySuperAdmin ||
        item.cloudAlert.deletedByRole === 'Super Admin'
      ) {
        return false;
      }
      if (
        item.category === 'System' ||
        item.category === 'Approval' ||
        item.category === 'Role Changes' ||
        item.category === 'Security'
      ) {
        return false;
      }
      if (item.cloudAlert.announcementId) {
        const linkedAnn = announcements.find(
          (a) => a.id === item.cloudAlert?.announcementId
        );
        if (
          linkedAnn &&
          (linkedAnn.senderRole === 'Super Admin' ||
            linkedAnn.trashedByRole === 'Super Admin' ||
            (linkedAnn.senderId && linkedAnn.senderId !== activeUser.id))
        ) {
          return false;
        }
      }
      return true;
    }
    return false;
  };

  const executeSingleTrashMutation = async (
    item: UnifiedNotificationItem,
    nextDeleted: boolean,
    permanent = false
  ) => {
    setTrashActionBusy(true);
    try {
      if (isGloballyManagedItem(item) && item.sourceKind === 'announcement' && item.announcement) {
        if (permanent) {
          const err = await onGlobalPermanentDeleteAnnouncement?.(
            item.announcement.id
          );
          if (typeof err === 'string' && err) {
            flashFeedback(err);
            return;
          }
          flashFeedback('Notification permanently purged for all users.');
          return;
        }
        if (nextDeleted) {
          const err = await onGlobalDeleteAnnouncement?.(item.announcement.id);
          if (typeof err === 'string' && err) {
            flashFeedback(err);
            return;
          }
          flashFeedback(
            'Notification moved to Recycle Bin and removed for all users.'
          );
          return;
        }
        if (item.announcement.trashedAt) {
          const err = await onGlobalRestoreAnnouncement?.(item.announcement.id);
          if (typeof err === 'string' && err) {
            flashFeedback(err);
            return;
          }
          flashFeedback('Notification restored for all users.');
          return;
        }
      }

      if (isGloballyManagedItem(item) && item.sourceKind === 'cloud-alert' && item.cloudAlert) {
        if (permanent || nextDeleted) {
          const err = await onGlobalDeleteNotification?.(
            item.cloudAlert.id,
            permanent
          );
          if (typeof err === 'string' && err) {
            flashFeedback(err);
            return;
          }
          flashFeedback(
            permanent
              ? 'Notification permanently deleted for all users.'
              : 'Notification moved to Trash and removed for all users.'
          );
          return;
        }
        const err = await onGlobalRestoreNotification?.(item.cloudAlert.id);
        if (typeof err === 'string' && err) {
          flashFeedback(err);
          return;
        }
        flashFeedback('Notification restored for all users.');
        return;
      }

      if (item.sourceKind === 'cloud-alert' && item.cloudAlert) {
        await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
          isDeleted: nextDeleted,
        });
        flashFeedback(
          nextDeleted
            ? 'Notification moved to Trash.'
            : 'Notification restored to Notification Center.'
        );
        return;
      }

      onUpdateNotificationAction(
        item.stateKey,
        {
          deleted: nextDeleted,
          deletedAt: nextDeleted ? new Date().toISOString() : null,
          archived: false,
        },
        nextDeleted ? 'deleted' : 'restored'
      );
      flashFeedback(
        nextDeleted
          ? 'Notification moved to Trash.'
          : 'Notification restored from Trash.'
      );
    } finally {
      setTrashActionBusy(false);
    }
  };

  const handleItemTrashToggle = async (
    item: UnifiedNotificationItem,
    nextDeleted: boolean
  ) => {
    if (nextDeleted && isGloballyManagedItem(item)) {
      setPendingTrashConfirm({ mode: 'single', item });
      return;
    }
    await executeSingleTrashMutation(item, nextDeleted, false);
  };

  const handleMarkAllVisibleRead = async () => {
    onMarkAllRead(activeRole);
    const unreadEventIds = unifiedItems
      .filter(
        (i) =>
          !i.isDeleted &&
          !i.isArchived &&
          !i.isRead &&
          i.sourceKind === 'event-feed'
      )
      .map((i) => i.stateKey);
    if (unreadEventIds.length > 0) {
      onBulkUpdateNotifications(unreadEventIds, { read: true }, 'read');
    }
    flashFeedback('All notifications marked as read.');
  };

  const executeBulkTrashOrPurge = async (
    targets: UnifiedNotificationItem[],
    mode: 'delete' | 'permanent' | 'restore'
  ) => {
    setTrashActionBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const globalItems = targets.filter((t) => isGloballyManagedItem(t));
      const localItems = targets.filter((t) => !isGloballyManagedItem(t));

      for (const item of globalItems) {
        if (item.sourceKind === 'announcement' && item.announcement) {
          if (mode === 'permanent') {
            await onGlobalPermanentDeleteAnnouncement?.(item.announcement.id);
          } else if (mode === 'delete') {
            await onGlobalDeleteAnnouncement?.(item.announcement.id);
          } else if (item.announcement.trashedAt) {
            await onGlobalRestoreAnnouncement?.(item.announcement.id);
          } else {
            onUpdateNotificationAction(
              item.stateKey,
              { deleted: false, deletedAt: null, archived: false },
              'restored'
            );
          }
        } else if (item.sourceKind === 'cloud-alert' && item.cloudAlert) {
          if (mode === 'permanent' || mode === 'delete') {
            await onGlobalDeleteNotification?.(
              item.cloudAlert.id,
              mode === 'permanent'
            );
          } else {
            await onGlobalRestoreNotification?.(item.cloudAlert.id);
          }
        }
      }

      const localEventKeys = localItems
        .filter((t) => t.sourceKind !== 'cloud-alert')
        .map((t) => t.stateKey);
      if (localEventKeys.length > 0) {
        if (mode === 'delete' || mode === 'permanent') {
          onBulkUpdateNotifications(
            localEventKeys,
            { deleted: true, deletedAt: nowIso, archived: false },
            'deleted'
          );
        } else if (mode === 'restore') {
          onBulkUpdateNotifications(
            localEventKeys,
            { deleted: false, deletedAt: null, archived: false },
            'restored'
          );
        }
      }

      for (const item of localItems.filter(
        (t) => t.sourceKind === 'cloud-alert' && t.cloudAlert
      )) {
        if (!item.cloudAlert) continue;
        await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
          isDeleted: mode === 'delete' || mode === 'permanent',
          isArchived: false,
        });
      }

      setSelectedIds([]);
      flashFeedback(
        mode === 'permanent'
          ? `Permanently purged ${targets.length} selected item${targets.length === 1 ? '' : 's'}.`
          : mode === 'delete'
            ? `Moved ${targets.length} notification${targets.length === 1 ? '' : 's'} to Trash.`
            : `Restored ${targets.length} notification${targets.length === 1 ? '' : 's'}.`
      );
    } finally {
      setTrashActionBusy(false);
    }
  };

  const handleBulkAction = async (
    actionType: 'read' | 'unread' | 'archive' | 'delete' | 'restore' | 'permanent'
  ) => {
    if (selectedIds.length === 0) return;
    const targets = unifiedItems.filter((item) => selectedIds.includes(item.id));
    if (targets.length === 0) return;

    if (
      actionType === 'delete' &&
      canGlobalManage &&
      targets.some((t) => isGloballyManagedItem(t))
    ) {
      setPendingTrashConfirm({ mode: 'bulk', items: targets });
      return;
    }

    if (actionType === 'permanent') {
      setPermanentDeleteTarget({ mode: 'bulk', items: targets });
      return;
    }

    if (actionType === 'delete' || actionType === 'restore') {
      await executeBulkTrashOrPurge(targets, actionType);
      return;
    }

    const announcementOrEventKeys = targets
      .filter((t) => t.sourceKind !== 'cloud-alert')
      .map((t) => t.stateKey);
    const cloudAlerts = targets.filter(
      (t) => t.sourceKind === 'cloud-alert' && t.cloudAlert
    );

    const nowIso = new Date().toISOString();
    if (announcementOrEventKeys.length > 0) {
      if (actionType === 'read') {
        onBulkUpdateNotifications(announcementOrEventKeys, { read: true }, 'read');
      } else if (actionType === 'unread') {
        onBulkUpdateNotifications(
          announcementOrEventKeys,
          { read: false },
          'unread'
        );
      } else if (actionType === 'archive') {
        onBulkUpdateNotifications(
          announcementOrEventKeys,
          { archived: true, archivedAt: nowIso },
          'archived'
        );
      }
    }

    for (const item of cloudAlerts) {
      if (!item.cloudAlert) continue;
      if (actionType === 'read') {
        await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
          isRead: true,
        });
      } else if (actionType === 'unread') {
        await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
          isRead: false,
        });
      } else if (actionType === 'archive') {
        await onUpdateStaffNotificationState?.(item.cloudAlert.id, {
          isArchived: true,
        });
      }
    }

    setSelectedIds([]);
    flashFeedback(
      `Updated ${targets.length} selected notification${targets.length === 1 ? '' : 's'}.`
    );
  };

  const handleAttachmentDownload = (
    noticeId: string,
    attachment: Announcement['attachments'][number]
  ) => {
    onTrackClick(noticeId, attachment.id, 'download');
    const downloadUrl =
      attachment.dataUrl ||
      (attachment.mockUrl?.startsWith('http') ? attachment.mockUrl : undefined);
    if (!downloadUrl) {
      flashFeedback(`No file binary attached for ${attachment.fileName}.`);
      return;
    }
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = attachment.fileName;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    flashFeedback(`Download started: ${attachment.fileName}`);
  };

  const handleAttachmentView = (
    noticeId: string,
    attachment: Announcement['attachments'][number]
  ) => {
    onTrackClick(noticeId, attachment.id, 'view');
    const viewUrl =
      attachment.dataUrl ||
      (attachment.mockUrl?.startsWith('http') ? attachment.mockUrl : undefined);
    if (viewUrl) {
      const link = document.createElement('a');
      link.href = viewUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
    flashFeedback(`Opened attachment: ${attachment.fileName}`);
  };

  const handleCopyText = async (text: string, label: string, stateKey?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (stateKey) {
        onUpdateNotificationAction(stateKey, {}, 'copied');
      }
      flashFeedback(label);
    } catch {
      flashFeedback('Clipboard access unavailable in this browser context.');
    }
  };

  const handleSearchCommit = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const next = [
      trimmed,
      ...recentSearches.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
    ].slice(0, MAX_RECENT_SEARCHES);
    setRecentSearches(next);
    saveRecentSearches(activeRole, next);
  };

  const toggleMatrixCell = (
    type: NotificationType,
    channel: NotificationChannel
  ) => {
    const current = preferences.channelsByType[type]?.[channel] ?? false;
    onUpdatePreferences({
      ...preferences,
      channelsByType: {
        ...preferences.channelsByType,
        [type]: {
          ...preferences.channelsByType[type],
          [channel]: !current,
        },
      },
    });
    flashFeedback('Channel preference updated.');
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const updateEnterprisePref = (
    patch: Partial<EnterpriseNotificationPreferences>
  ) => {
    if (!onUpdateEnterpriseNotificationPrefs) return;
    onUpdateEnterpriseNotificationPrefs({
      ...enterpriseNotificationPrefs,
      ...patch,
    });
  };

  const selectedState = selectedItem
    ? notificationStates[selectedItem.stateKey] ??
      createDefaultPersonalNotificationState()
    : null;

  const selectedAttachments = selectedItem?.announcement
    ? getAttachmentsForChannel(selectedItem.announcement, 'In-App')
    : [];

  return (
    <div className="space-y-4">
      {/* Top Enterprise Notification Center Command Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-emerald-800/60 dark:bg-[#061D15]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-950 text-white dark:bg-emerald-700">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-950 dark:text-emerald-50">
                  {isSuperAdmin
                    ? 'Enterprise Notification Center'
                    : 'Notifications'}
                </h1>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums dark:bg-emerald-900/60 dark:text-emerald-200">
                  {categoryUnreadCounts.All} unread
                </span>
                <span className="rounded-md border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-emerald-800/60 dark:text-emerald-200/80">
                  {activeRole}
                  {approvalStatus === 'Pending' ? ' · Pending Approval' : ''}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-emerald-200/70">
                {isSuperAdmin
                  ? 'Real-time unified alerts for system events, announcements, approvals, role updates, messages, and security.'
                  : 'Real-time fest announcements, schedule updates, direct messages, and incident alerts.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleMarkAllVisibleRead()}
              disabled={categoryUnreadCounts.All === 0}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Mark All Read
            </button>
            <button
              type="button"
              onClick={() => setActivityDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              <History className="h-3.5 w-3.5 text-slate-500 dark:text-emerald-300" />
              Activity ({notificationEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setPrefsDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Preferences
              {enterpriseNotificationPrefs.dndEnabled && (
                <span className="ml-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  DND
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Search (Title, Sender, Category) + Date Filter */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center dark:border-emerald-900/50">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-emerald-300/60" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSearchCommit(searchQuery);
              }}
              placeholder="Search by title, sender, or category..."
              aria-label="Search notifications by title, sender, or category"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-50 dark:placeholder:text-emerald-300/45"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-emerald-300/70"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400 dark:text-emerald-300/70" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Filter notifications by date"
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-800 tabular-nums focus:border-emerald-600 focus:outline-none dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-100"
              />
            </div>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-emerald-800/60 dark:text-emerald-200"
              >
                Clear Date
              </button>
            )}
          </div>
        </div>

        {/* Recent search suggestions */}
        {recentSearches.length > 0 && !searchQuery && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400 dark:text-emerald-300/60">Recent:</span>
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setSearchQuery(term)}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 hover:bg-slate-100 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-200"
              >
                {term}
              </button>
            ))}
          </div>
        )}

        {/* Underline Filter Tabs: All, Unread, Read, High Priority, Archived, Trash */}
        <div
          role="tablist"
          aria-label="Notification status filters"
          className="mt-3 flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-emerald-900/60"
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveFilter(tab);
                  setSelectedIds([]);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-200'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-emerald-200/65 dark:hover:text-emerald-100'
                }`}
              >
                <span>{tab}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums dark:bg-emerald-950/80 dark:text-emerald-300">
                  {filterCounts[tab]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/70 dark:text-emerald-100"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:text-emerald-950 dark:text-emerald-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace: Left Category Rail + Notification Feed + Reader Pane */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Category Rail (8 Enterprise Categories) */}
        <aside
          aria-label="Notification categories"
          className="lg:col-span-3 xl:col-span-2"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm dark:border-emerald-800/60 dark:bg-[#061D15]">
            <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-emerald-300/60">
              Categories
            </div>
            <nav className="flex flex-row gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {visibleCategories.map((cat) => {
                const Icon = cat.icon;
                const active = selectedCategory === cat.id;
                const unread = categoryUnreadCounts[cat.id];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setSelectedIds([]);
                    }}
                    className={`flex shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-900 text-white dark:bg-emerald-700'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-emerald-100/85 dark:hover:bg-[#09291E]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </span>
                    {unread > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200'
                        }`}
                      >
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Center Notification Feed */}
        <section
          aria-label="Notification list"
          className="lg:col-span-4 xl:col-span-4"
        >
          <div className="flex h-[680px] flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-emerald-800/60 dark:bg-[#061D15]">
            {/* Bulk Action Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-emerald-800/60">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-emerald-100">
                <input
                  type="checkbox"
                  checked={
                    filteredItems.length > 0 &&
                    selectedIds.length === filteredItems.length
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(filteredItems.map((i) => i.id));
                    } else {
                      setSelectedIds([]);
                    }
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span className="tabular-nums">
                  {selectedIds.length > 0
                    ? `${selectedIds.length} selected`
                    : `${filteredItems.length} item${filteredItems.length === 1 ? '' : 's'}`}
                </span>
              </label>

              {selectedIds.length > 0 ? (
                <div className="flex items-center gap-1">
                  {activeFilter === 'Trash' ? (
                    <>
                      <button
                        type="button"
                        disabled={trashActionBusy}
                        onClick={() => void handleBulkAction('restore')}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restore
                      </button>
                      {canGlobalManage && (
                        <button
                          type="button"
                          disabled={trashActionBusy}
                          onClick={() => void handleBulkAction('permanent')}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete Forever
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBulkAction('read')}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:text-emerald-100"
                        title="Mark selected as read"
                      >
                        Read
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBulkAction('archive')}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:text-emerald-100"
                        title="Archive selected"
                      >
                        Archive
                      </button>
                      <button
                        type="button"
                        disabled={trashActionBusy}
                        onClick={() => void handleBulkAction('delete')}
                        className="rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800/70 dark:text-red-300"
                        title={
                          canGlobalManage
                            ? 'Delete selected globally for all users'
                            : 'Delete selected to Trash'
                        }
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              ) : (
                activeFilter === 'Trash' &&
                canGlobalManage &&
                onEmptyNotificationTrash &&
                filterCounts.Trash > 0 && (
                  <button
                    type="button"
                    disabled={trashActionBusy}
                    onClick={() => setEmptyTrashConfirmOpen(true)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    Empty Trash
                  </button>
                )
              )}
            </div>

            {/* Feed Items */}
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-emerald-900/50">
              {filteredItems.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Inbox}
                    title={
                      activeFilter === 'Trash'
                        ? 'Trash is empty'
                        : 'No matching notifications'
                    }
                    description={
                      activeFilter === 'Trash'
                        ? `Deleted notifications stay here based on your ${notificationRetentionDays ?? 'unlimited'}-day retention policy.`
                        : 'Adjust your category, status tab, search text, or date filter.'
                    }
                  />
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const retentionInfo = item.isDeleted
                    ? computeRetentionCountdown(
                        item.deletedAt || item.createdAt,
                        notificationRetentionDays
                      )
                    : null;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      className={`group cursor-pointer px-3.5 py-3 transition-colors ${
                        isSelected
                          ? 'bg-emerald-50/80 dark:bg-[#09291E]'
                          : !item.isRead && !item.isDeleted
                            ? 'bg-slate-50/60 hover:bg-slate-50 dark:bg-[#041811]/70 dark:hover:bg-[#09291E]/60'
                            : 'hover:bg-slate-50/70 dark:hover:bg-[#09291E]/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectItem(item.id)}
                          aria-label={`Select ${item.title}`}
                          className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-emerald-700"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {!item.isRead && !item.isDeleted && (
                                <span
                                  aria-label="Unread"
                                  className="h-2 w-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                                />
                              )}
                              <span className="truncate text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                {item.category}
                              </span>
                              {item.isPinned && !item.isDeleted && (
                                <Pin className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                              )}
                            </div>
                            <span className="shrink-0 text-[11px] text-slate-400 tabular-nums dark:text-emerald-300/60">
                              {formatDhakaTimeOnly(item.createdAt)}
                            </span>
                          </div>

                          <div className="mt-1 flex items-start justify-between gap-2">
                            <h3
                              className={`line-clamp-1 text-xs ${
                                !item.isRead
                                  ? 'font-bold text-slate-950 dark:text-white'
                                  : 'font-medium text-slate-700 dark:text-emerald-100/85'
                              }`}
                            >
                              {item.title}
                            </h3>
                            {(item.priority === 'Emergency' ||
                              item.priority === 'High') && (
                              <PriorityBadge priority={item.priority} />
                            )}
                          </div>

                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-emerald-200/70">
                            {item.summary}
                          </p>

                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400 dark:text-emerald-300/60">
                            <span className="truncate">{item.senderName}</span>
                            {retentionInfo && (
                              <span
                                className={`font-semibold ${
                                  retentionInfo.isExpiringSoon
                                    ? 'text-red-600 dark:text-red-300'
                                    : 'text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {retentionInfo.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Right Detail Reader Pane */}
        <section
          aria-label="Notification reader"
          className="lg:col-span-5 xl:col-span-6"
        >
          <div className="flex h-[680px] flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-emerald-800/60 dark:bg-[#061D15]">
            {!selectedItem ? (
              <div className="flex flex-1 items-center justify-center p-8">
                <EmptyState
                  icon={MailOpen}
                  title="Select a notification"
                  description="Choose any notification from the feed to view full details, attachments, and quick actions."
                />
              </div>
            ) : (
              <>
                {/* Reader Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-emerald-800/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedItemId(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 lg:hidden dark:border-emerald-800 dark:text-emerald-200"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleItemReadToggle(selectedItem, !selectedItem.isRead)
                      }
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-100"
                    >
                      {selectedItem.isRead ? (
                        <>
                          <Mail className="h-3.5 w-3.5" />
                          Mark Unread
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Mark Read
                        </>
                      )}
                    </button>

                    {!selectedItem.isDeleted && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleItemArchiveToggle(
                            selectedItem,
                            !selectedItem.isArchived
                          )
                        }
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-100"
                      >
                        {selectedItem.isArchived ? (
                          <>
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            Unarchive
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </>
                        )}
                      </button>
                    )}

                    {selectedItem.isDeleted ? (
                      <>
                        <button
                          type="button"
                          disabled={trashActionBusy}
                          onClick={() =>
                            void handleItemTrashToggle(selectedItem, false)
                          }
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {isGloballyManagedItem(selectedItem) &&
                          selectedItem.globallyTrashed
                            ? 'Restore Globally'
                            : 'Restore'}
                        </button>
                        {isGloballyManagedItem(selectedItem) && (
                          <button
                            type="button"
                            disabled={trashActionBusy}
                            onClick={() =>
                              setPermanentDeleteTarget({
                                mode: 'single',
                                item: selectedItem,
                              })
                            }
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Forever
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={trashActionBusy}
                        onClick={() =>
                          void handleItemTrashToggle(selectedItem, true)
                        }
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800/70 dark:bg-[#041811] dark:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {selectedItem.sourceKind !== 'cloud-alert' && selectedState && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNotificationAction(
                              selectedItem.stateKey,
                              { starred: !selectedState.starred },
                              selectedState.starred ? 'unstarred' : 'starred'
                            )
                          }
                          title={selectedState.starred ? 'Unstar' : 'Star'}
                          className={`rounded-lg border p-1.5 ${
                            selectedState.starred
                              ? 'border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-emerald-800/60 dark:text-emerald-200/70'
                          }`}
                        >
                          <Star className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNotificationAction(
                              selectedItem.stateKey,
                              { pinned: !selectedState.pinned },
                              selectedState.pinned ? 'unpinned' : 'pinned'
                            )
                          }
                          title={selectedState.pinned ? 'Unpin' : 'Pin to top'}
                          className={`rounded-lg border p-1.5 ${
                            selectedState.pinned
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-emerald-800/60 dark:text-emerald-200/70'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          `${selectedItem.title}\n${selectedItem.senderName} · ${formatDhakaDateTime(selectedItem.createdAt)}\n\n${selectedItem.body}`,
                          'Notification copied to clipboard.',
                          selectedItem.sourceKind !== 'cloud-alert'
                            ? selectedItem.stateKey
                            : undefined
                        )
                      }
                      title="Copy text"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 dark:border-emerald-800/60 dark:text-emerald-200/70"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      title="Print"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 dark:border-emerald-800/60 dark:text-emerald-200/70"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Reader Content */}
                <div className="flex-1 space-y-5 overflow-y-auto p-5">
                  {selectedItem.isDeleted && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200">
                      <div className="flex items-center gap-2 min-w-0">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>
                          <strong>
                            {selectedItem.globallyTrashed
                              ? 'Deleted Globally (Hidden for all users):'
                              : 'In Trash:'}
                          </strong>{' '}
                          {
                            computeRetentionCountdown(
                              selectedItem.deletedAt || selectedItem.createdAt,
                              notificationRetentionDays
                            ).label
                          }
                          {selectedItem.deletedByLabel
                            ? ` · By ${selectedItem.deletedByLabel}`
                            : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={trashActionBusy}
                          onClick={() =>
                            void handleItemTrashToggle(selectedItem, false)
                          }
                          className="rounded bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          Restore Now
                        </button>
                        {isGloballyManagedItem(selectedItem) && (
                          <button
                            type="button"
                            disabled={trashActionBusy}
                            onClick={() =>
                              setPermanentDeleteTarget({
                                mode: 'single',
                                item: selectedItem,
                              })
                            }
                            className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                          >
                            Delete Forever
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                        {selectedItem.category}
                      </span>
                      <PriorityBadge priority={selectedItem.priority} />
                      {selectedItem.announcement ? (
                        selectedItem.announcement.channels.map((ch) => (
                          <ChannelPill key={ch} channel={ch} />
                        ))
                      ) : (
                        <span className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-emerald-800/60 dark:text-emerald-200/75">
                          {selectedItem.channel}
                        </span>
                      )}
                    </div>

                    <h2 className="mt-2.5 text-xl font-bold leading-snug text-slate-950 dark:text-emerald-50">
                      {selectedItem.title}
                    </h2>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-emerald-200/70">
                      <span>
                        From:{' '}
                        <strong className="text-slate-800 dark:text-emerald-100">
                          {selectedItem.senderName}
                        </strong>
                        {selectedItem.senderRole
                          ? ` (${selectedItem.senderRole})`
                          : ''}
                      </span>
                      <span className="tabular-nums">
                        {formatDhakaDateTime(selectedItem.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Metadata Summary Grid */}
                  {selectedItem.metadata && selectedItem.metadata.length > 0 && (
                    <div className="grid grid-cols-1 gap-x-5 gap-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3 dark:border-emerald-800/60 dark:bg-[#041811]">
                      {selectedItem.metadata.map((m) => (
                        <div key={m.label} className="min-w-0 overflow-hidden">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-emerald-300/60">
                            {m.label}
                          </div>
                          <div
                            title={m.value}
                            className="mt-0.5 break-all font-semibold text-slate-800 dark:text-emerald-100"
                          >
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Body Text */}
                  <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-emerald-50/90">
                    {selectedItem.body}
                  </div>

                  {/* Announcement Specific Venue / Schedule / Links / Attachments */}
                  {selectedItem.announcement && (
                    <>
                      {(selectedItem.announcement.targeting.rooms.length > 0 ||
                        selectedItem.announcement.targeting.eventSessions
                          .length > 0) && (
                        <div className="flex flex-wrap gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-100">
                          {selectedItem.announcement.targeting.rooms.length >
                            0 && (
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <MapPin className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                              {selectedItem.announcement.targeting.rooms.join(
                                ', '
                              )}
                            </span>
                          )}
                          {selectedItem.announcement.targeting.eventSessions
                            .length > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                              {selectedItem.announcement.targeting.eventSessions.join(
                                ', '
                              )}
                            </span>
                          )}
                        </div>
                      )}

                      {selectedItem.announcement.actionLabel && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onTrackClick(selectedItem.announcement!.id);
                              const url = selectedItem.announcement!.actionUrl;
                              if (url && url.startsWith('http')) {
                                const a = document.createElement('a');
                                a.href = url;
                                a.target = '_blank';
                                a.rel = 'noopener noreferrer';
                                document.body.appendChild(a);
                                a.click();
                                a.remove();
                              } else {
                                flashFeedback(
                                  `Opened "${selectedItem.announcement!.actionLabel}"`
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {selectedItem.announcement.actionLabel}
                          </button>
                        </div>
                      )}

                      {selectedAttachments.length > 0 && (
                        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-emerald-900/50">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-emerald-300/70">
                            Attachments ({selectedAttachments.length})
                          </h4>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {selectedAttachments.map((att) => (
                              <div
                                key={att.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-emerald-800/60 dark:bg-[#041811]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-slate-900 dark:text-emerald-50">
                                    {att.fileName}
                                  </div>
                                  <div className="text-[11px] text-slate-500 tabular-nums dark:text-emerald-300/65">
                                    {att.fileSizeLabel} · {att.fileType}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAttachmentView(
                                        selectedItem.announcement!.id,
                                        att
                                      )
                                    }
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
                                  >
                                    Open
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAttachmentDownload(
                                        selectedItem.announcement!.id,
                                        att
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                  >
                                    <Download className="h-3 w-3" />
                                    Save
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Personal Labels & Follow-Up for Announcement / Event Items */}
                  {selectedItem.sourceKind !== 'cloud-alert' && selectedState && (
                    <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-emerald-900/50">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-slate-400" />
                        {selectedState.labels.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
                          >
                            {label}
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateNotificationAction(
                                  selectedItem.stateKey,
                                  {
                                    labels: selectedState.labels.filter(
                                      (l) => l !== label
                                    ),
                                  },
                                  'label-removed',
                                  label
                                )
                              }
                              aria-label={`Remove label ${label}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = labelInput.trim();
                            if (!trimmed) return;
                            if (!selectedState.labels.includes(trimmed)) {
                              onUpdateNotificationAction(
                                selectedItem.stateKey,
                                { labels: [...selectedState.labels, trimmed] },
                                'label-added',
                                trimmed
                              );
                            }
                            setLabelInput('');
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={labelInput}
                            onChange={(e) => setLabelInput(e.target.value)}
                            placeholder="Add tag..."
                            className="h-6 w-28 rounded border border-slate-200 px-2 text-[11px] text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-emerald-800 dark:bg-[#041811] dark:text-emerald-100"
                          />
                        </form>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Unified Notification Preferences Modal (Channels, Sound, Popup, Email, Browser, Matrix) */}
      <Modal
        open={prefsDrawerOpen}
        onClose={() => setPrefsDrawerOpen(false)}
        title="Notification Preferences"
        subtitle="Configure Sound, Popup alerts, Email alerts, Browser notifications, and per-type delivery."
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={onResetPreferences}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:text-emerald-200"
            >
              Reset Channel Matrix
            </button>
            <button
              type="button"
              onClick={() => setPrefsDrawerOpen(false)}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Done
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-emerald-800/60">
            {(
              [
                { id: 'channels', label: 'Delivery Channels', icon: Bell },
                { id: 'sound', label: 'Sounds & Alerts', icon: Volume2 },
                { id: 'matrix', label: 'Category Matrix', icon: Settings2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = prefsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPrefsTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                    active
                      ? 'border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-200'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-emerald-300/70'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {prefsTab === 'channels' && (
            <div className="divide-y divide-slate-100 dark:divide-emerald-900/50">
              {[
                {
                  key: 'soundEnabled' as const,
                  label: 'Notification Sound',
                  desc: 'Play real-time audio chimes when new alerts arrive.',
                  checked: enterpriseNotificationPrefs.soundEnabled,
                },
                {
                  key: 'inApp' as const,
                  label: 'Popup Alerts (In-App Toast)',
                  desc: 'Show instant real-time popup banners in the workspace.',
                  checked: enterpriseNotificationPrefs.inApp,
                },
                {
                  key: 'email' as const,
                  label: 'Email Alerts',
                  desc: 'Deliver critical announcements and approval updates via email.',
                  checked: enterpriseNotificationPrefs.email,
                },
                {
                  key: 'push' as const,
                  label: 'Browser Notifications',
                  desc: 'Display native desktop / browser notifications while tab is open.',
                  checked: enterpriseNotificationPrefs.push,
                },
                {
                  key: 'securityAlerts' as const,
                  label: 'Security & Role Alerts',
                  desc: 'Always alert immediately on role changes, approvals, and security audits.',
                  checked: enterpriseNotificationPrefs.securityAlerts,
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-emerald-50">
                      {item.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-emerald-200/70">
                      {item.desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.checked}
                    onClick={() =>
                      updateEnterprisePref({ [item.key]: !item.checked })
                    }
                    className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-1 transition-colors ${
                      item.checked
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : 'bg-slate-300 dark:bg-emerald-900'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                        item.checked ? 'translate-x-5' : ''
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          )}

          {prefsTab === 'sound' && (
            <NotificationPreferencesPanel
              preferences={enterpriseNotificationPrefs}
              onChangePreferences={(next) =>
                onUpdateEnterpriseNotificationPrefs?.(next)
              }
              onTestPopup={onTestNotificationToast}
            />
          )}

          {prefsTab === 'matrix' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-emerald-800/60 dark:text-emerald-300/75">
                    <th className="py-2 pr-3 font-semibold">Alert Type</th>
                    {ALL_CHANNELS.map((ch) => (
                      <th key={ch} className="px-2 py-2 text-center font-semibold">
                        {ch}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/50">
                  {ALL_NOTIFICATION_TYPES.map((type) => (
                    <tr key={type}>
                      <td className="py-2.5 pr-3 font-medium text-slate-800 dark:text-emerald-100">
                        {type}
                      </td>
                      {ALL_CHANNELS.map((ch) => {
                        const enabled =
                          preferences.channelsByType[type]?.[ch] ?? false;
                        return (
                          <td key={ch} className="px-2 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={() => toggleMatrixCell(type, ch)}
                              aria-label={`${type} via ${ch}`}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {/* Personal Notification Activity History Modal */}
      <Modal
        open={activityDrawerOpen}
        onClose={() => setActivityDrawerOpen(false)}
        title="Notification Activity Timeline"
        subtitle="Audit log of personal read, archive, restore, and delete actions."
        footer={
          <button
            type="button"
            onClick={() => setActivityDrawerOpen(false)}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:text-emerald-100"
          >
            Close
          </button>
        }
      >
        <div className="max-h-96 space-y-2 overflow-y-auto text-xs">
          {notificationEvents.length === 0 ? (
            <p className="py-8 text-center text-slate-500 dark:text-emerald-300/65">
              No personal notification actions recorded yet.
            </p>
          ) : (
            notificationEvents.slice(0, 60).map((evt) => (
              <div
                key={evt.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-emerald-800/60 dark:bg-[#041811]"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-emerald-50">
                    {evt.action}
                  </span>
                  {evt.detail && (
                    <span className="ml-2 text-slate-500 dark:text-emerald-300/70">
                      ({evt.detail})
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-slate-400 tabular-nums dark:text-emerald-300/60">
                  {formatDhakaDateTime(evt.occurredAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Floating Quick Actions Menu (Incident, Event Info, Contact Organizer, Support History) */}
      <div
        ref={quickMenuRef}
        className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2 print:hidden"
      >
        {quickMenuOpen && (
          <div
            role="menu"
            aria-label="Quick Actions Menu"
            className="w-60 rounded-xl border border-emerald-200 bg-white p-1.5 shadow-xl dark:border-emerald-800/70 dark:bg-[#061D15]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickMenuOpen(false);
                setQuickError(null);
                setActiveQuickModal('incident');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-950 hover:bg-red-50 hover:text-red-800 dark:text-emerald-100 dark:hover:bg-red-950/60 dark:hover:text-red-200"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-600 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-3.5 w-3.5" />
              </span>
              <span>Report Incident</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickMenuOpen(false);
                setQuickError(null);
                setActiveQuickModal('info');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-950 hover:bg-emerald-50/70 dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-400">
                <HelpCircle className="h-3.5 w-3.5" />
              </span>
              <span>Request Event Info</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickMenuOpen(false);
                setQuickError(null);
                setActiveQuickModal('organizer');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-950 hover:bg-emerald-50/70 dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-50 text-teal-700 dark:bg-teal-950/80 dark:text-teal-400">
                <MessageSquare className="h-3.5 w-3.5" />
              </span>
              <span>Contact Organizer</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickMenuOpen(false);
                setQuickError(null);
                setActiveQuickModal('support-history');
              }}
              className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-950 hover:bg-emerald-50/70 dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              <span className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                  <History className="h-3.5 w-3.5" />
                </span>
                <span>My Support &amp; Replies</span>
              </span>
              {messageThreads.length +
                incidentReports.length +
                infoRequests.length >
                0 && (
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800 tabular-nums dark:bg-emerald-900/70 dark:text-emerald-200">
                  {messageThreads.length +
                    incidentReports.length +
                    infoRequests.length}
                </span>
              )}
            </button>
          </div>
        )}

        <button
          type="button"
          aria-expanded={quickMenuOpen}
          aria-haspopup="menu"
          onClick={() => setQuickMenuOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#064E3B] px-4 py-2.5 text-xs font-bold text-white shadow-lg transition-colors hover:bg-[#053D2E] dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          {quickMenuOpen ? (
            <X className="h-4 w-4 text-emerald-200" />
          ) : (
            <Plus className="h-4 w-4 text-emerald-200" />
          )}
          <span>Quick Actions</span>
        </button>
      </div>

      {/* Incident Report Modal */}
      <Modal
        open={activeQuickModal === 'incident'}
        onClose={() => !quickSubmitting && setActiveQuickModal(null)}
        title="Report Incident"
        subtitle="Route an urgent campus or contest issue directly to Organizers and Super Admins."
        footer={
          <>
            <button
              type="button"
              disabled={quickSubmitting}
              onClick={() => setActiveQuickModal(null)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={quickSubmitting || !incidentDetails.trim()}
              onClick={async () => {
                setQuickSubmitting(true);
                setQuickError(null);
                try {
                  if (onSubmitIncident) {
                    const err = await onSubmitIncident(
                      incidentType,
                      incidentRoom,
                      incidentSeverity,
                      incidentDetails.trim()
                    );
                    if (err) {
                      setQuickError(err);
                      return;
                    }
                  }
                  setActiveQuickModal(null);
                  setIncidentDetails('');
                  flashFeedback(
                    `Incident report submitted for ${incidentRoom} (${incidentType}).`
                  );
                } finally {
                  setQuickSubmitting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-45"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {quickSubmitting ? 'Submitting…' : 'Submit Incident'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {quickError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300">
              {quickError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
                Incident Category
              </label>
              <select
                value={incidentType}
                onChange={(e) => setIncidentType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              >
                <option>Lab / Hardware Issue</option>
                <option>Power / Network Outage</option>
                <option>Medical / Safety Assistance</option>
                <option>Lost Badge or Equipment</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
                Severity
              </label>
              <select
                value={incidentSeverity}
                onChange={(e) =>
                  setIncidentSeverity(e.target.value as IncidentSeverity)
                }
                className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Location
            </label>
            <select
              value={incidentRoom}
              onChange={(e) => setIncidentRoom(e.target.value)}
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            >
              {roomOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Description
            </label>
            <textarea
              rows={3}
              value={incidentDetails}
              onChange={(e) => setIncidentDetails(e.target.value)}
              placeholder="Describe the terminal, team, or issue..."
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            />
          </div>
        </div>
      </Modal>

      {/* Request Event Info Modal */}
      <Modal
        open={activeQuickModal === 'info'}
        onClose={() => !quickSubmitting && setActiveQuickModal(null)}
        title="Request Event Information"
        subtitle="Ask BAUST CSE Fest Organizers about schedules, rules, or meals."
        footer={
          <>
            <button
              type="button"
              disabled={quickSubmitting}
              onClick={() => setActiveQuickModal(null)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={quickSubmitting || !infoQuestion.trim()}
              onClick={async () => {
                setQuickSubmitting(true);
                setQuickError(null);
                try {
                  if (onSubmitInfoRequest) {
                    const err = await onSubmitInfoRequest(
                      infoTopic,
                      infoQuestion.trim()
                    );
                    if (err) {
                      setQuickError(err);
                      return;
                    }
                  }
                  setActiveQuickModal(null);
                  setInfoQuestion('');
                  flashFeedback(`Event info request sent (${infoTopic}).`);
                } finally {
                  setQuickSubmitting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {quickSubmitting ? 'Sending…' : 'Send Request'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {quickError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300">
              {quickError}
            </div>
          )}
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Topic
            </label>
            <select
              value={infoTopic}
              onChange={(e) => setInfoTopic(e.target.value)}
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            >
              <option>Competition Rules &amp; Timing</option>
              <option>Room / Floor Directions</option>
              <option>Cafeteria &amp; Meal Tokens</option>
              <option>Shuttle Bus &amp; Accommodation</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Question
            </label>
            <textarea
              rows={3}
              value={infoQuestion}
              onChange={(e) => setInfoQuestion(e.target.value)}
              placeholder="What would you like clarified?"
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            />
          </div>
        </div>
      </Modal>

      {/* Contact Organizer Modal */}
      <Modal
        open={activeQuickModal === 'organizer'}
        onClose={() => !quickSubmitting && setActiveQuickModal(null)}
        title="Contact Organizer"
        subtitle="Send a real-time message to an active BAUST CSE Fest Organizer."
        footer={
          <>
            <button
              type="button"
              disabled={quickSubmitting}
              onClick={() => setActiveQuickModal(null)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={
                quickSubmitting ||
                !organizerSubject.trim() ||
                !organizerMessage.trim()
              }
              onClick={async () => {
                setQuickSubmitting(true);
                setQuickError(null);
                try {
                  const recipientId = selectedOrganizerId || null;
                  if (onSendOrganizerMessage) {
                    const err = await onSendOrganizerMessage(
                      recipientId,
                      organizerSubject.trim(),
                      organizerMessage.trim()
                    );
                    if (err) {
                      setQuickError(err);
                      return;
                    }
                  }
                  setActiveQuickModal(null);
                  setOrganizerSubject('');
                  setOrganizerMessage('');
                  flashFeedback('Message delivered to Organizing Committee.');
                } finally {
                  setQuickSubmitting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {quickSubmitting ? 'Sending…' : 'Send Message'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {quickError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300">
              {quickError}
            </div>
          )}
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Recipient Organizer
            </label>
            <select
              value={selectedOrganizerId}
              onChange={(e) => setSelectedOrganizerId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            >
              <option value="">
                Executive Organizing Committee (All Active Organizers)
              </option>
              {organizerContacts.map((org) => {
                const liveStatus =
                  presenceByUserId[org.id]?.status ?? org.presenceStatus;
                return (
                  <option key={org.id} value={org.id}>
                    {org.fullName} ({org.role}) — {liveStatus}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Subject
            </label>
            <input
              type="text"
              value={organizerSubject}
              onChange={(e) => setOrganizerSubject(e.target.value)}
              placeholder="e.g., Team substitution or schedule inquiry"
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            />
          </div>
          <div>
            <label className="block font-semibold text-emerald-950 dark:text-emerald-100">
              Message
            </label>
            <textarea
              rows={3}
              value={organizerMessage}
              onChange={(e) => setOrganizerMessage(e.target.value)}
              placeholder={`Sending as ${activeUser.fullName} (${activeRole})...`}
              className="mt-1 w-full rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-sm text-emerald-950 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50"
            />
          </div>
        </div>
      </Modal>

      {/* Support & Replies History Modal */}
      <Modal
        open={activeQuickModal === 'support-history'}
        onClose={() => setActiveQuickModal(null)}
        title="My Support, Messages & Incident Reports"
        subtitle="Live conversation history, delivery status, and official organizer replies."
        footer={
          <button
            type="button"
            onClick={() => setActiveQuickModal(null)}
            className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
          >
            Close
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5 border-b border-emerald-100 pb-2 dark:border-emerald-800/60">
            {(
              [
                {
                  id: 'messages',
                  label: 'Messages',
                  count: messageThreads.length,
                },
                {
                  id: 'incidents',
                  label: 'Incidents',
                  count: incidentReports.length,
                },
                {
                  id: 'info',
                  label: 'Info Requests',
                  count: infoRequests.length,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSupportTab(t.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  supportTab === t.id
                    ? 'bg-[#042419] text-white dark:bg-emerald-700'
                    : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>

          <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
            {supportTab === 'messages' &&
              (messageThreads.length === 0 ? (
                <p className="py-8 text-center text-emerald-900/60 dark:text-emerald-300/65">
                  No messages sent yet.
                </p>
              ) : (
                messageThreads.map((thread) => (
                  <div
                    key={thread.id}
                    className="space-y-2 rounded-xl border border-emerald-200/70 bg-emerald-50/35 p-3 dark:border-emerald-800/60 dark:bg-[#041811]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-950 dark:text-emerald-50">
                        {thread.subject}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
                        {thread.status}
                      </span>
                    </div>
                    <p className="text-emerald-950 dark:text-emerald-100">
                      {thread.body}
                    </p>
                    {thread.replies.map((r) => (
                      <div
                        key={r.id}
                        className="ml-4 rounded-lg border border-emerald-300 bg-white p-2 dark:border-emerald-700 dark:bg-emerald-950/40"
                      >
                        <div className="flex items-center justify-between text-[10px] text-emerald-900/60 dark:text-emerald-300/65">
                          <span className="font-bold">
                            {r.authorName} ({r.authorRole})
                          </span>
                          <span>{formatDhakaDateTime(r.createdAt)}</span>
                        </div>
                        <p className="mt-1">{r.body}</p>
                      </div>
                    ))}
                    {onReplyOrganizerMessage && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={threadReplyDrafts[thread.id] ?? ''}
                          onChange={(e) =>
                            setThreadReplyDrafts((prev) => ({
                              ...prev,
                              [thread.id]: e.target.value,
                            }))
                          }
                          placeholder="Write a follow-up reply..."
                          className="h-8 flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-xs dark:border-emerald-800 dark:bg-[#061D15]"
                        />
                        <button
                          type="button"
                          disabled={
                            quickSubmitting ||
                            !(threadReplyDrafts[thread.id] ?? '').trim()
                          }
                          onClick={async () => {
                            const draft = (
                              threadReplyDrafts[thread.id] ?? ''
                            ).trim();
                            if (!draft) return;
                            setQuickSubmitting(true);
                            try {
                              const err = await onReplyOrganizerMessage(
                                thread.id,
                                draft
                              );
                              if (!err) {
                                setThreadReplyDrafts((prev) => ({
                                  ...prev,
                                  [thread.id]: '',
                                }));
                              } else {
                                flashFeedback(err);
                              }
                            } finally {
                              setQuickSubmitting(false);
                            }
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-bold text-white"
                        >
                          <Send className="h-3 w-3" />
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ))}

            {supportTab === 'incidents' &&
              (incidentReports.length === 0 ? (
                <p className="py-8 text-center text-emerald-900/60 dark:text-emerald-300/65">
                  No incident reports submitted yet.
                </p>
              ) : (
                incidentReports.map((inc) => (
                  <div
                    key={inc.id}
                    className="space-y-1.5 rounded-xl border border-emerald-200/70 bg-emerald-50/35 p-3 dark:border-emerald-800/60 dark:bg-[#041811]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {inc.referenceCode} · {inc.category}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
                        {inc.status}
                      </span>
                    </div>
                    <p>{inc.description}</p>
                  </div>
                ))
              ))}

            {supportTab === 'info' &&
              (infoRequests.length === 0 ? (
                <p className="py-8 text-center text-emerald-900/60 dark:text-emerald-300/65">
                  No event info requests submitted yet.
                </p>
              ) : (
                infoRequests.map((req) => (
                  <div
                    key={req.id}
                    className="space-y-1.5 rounded-xl border border-emerald-200/70 bg-emerald-50/35 p-3 dark:border-emerald-800/60 dark:bg-[#041811]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {req.referenceCode} · {req.topic}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
                        {req.status}
                      </span>
                    </div>
                    <p>{req.question}</p>
                  </div>
                ))
              ))}
          </div>
        </div>
      </Modal>

      {/* Global Staff Delete Confirmation Modal */}
      <Modal
        open={pendingTrashConfirm !== null}
        onClose={() => !trashActionBusy && setPendingTrashConfirm(null)}
        title={
          pendingTrashConfirm?.mode === 'bulk'
            ? `Delete ${pendingTrashConfirm.items.length} Notifications Globally?`
            : 'Delete Notification Globally?'
        }
        subtitle="Global deletion removes notifications across all connected users immediately."
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={() => setPendingTrashConfirm(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={async () => {
                if (!pendingTrashConfirm) return;
                const payload = pendingTrashConfirm;
                if (payload.mode === 'single') {
                  await executeSingleTrashMutation(payload.item, true, false);
                } else {
                  await executeBulkTrashOrPurge(payload.items, 'delete');
                }
                setPendingTrashConfirm(null);
              }}
              className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap"
            >
              {trashActionBusy ? 'Deleting…' : 'Move to Trash (All Users)'}
            </button>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={async () => {
                if (!pendingTrashConfirm) return;
                const payload = pendingTrashConfirm;
                if (payload.mode === 'single') {
                  await executeSingleTrashMutation(payload.item, true, true);
                } else {
                  await executeBulkTrashOrPurge(payload.items, 'permanent');
                }
                setPendingTrashConfirm(null);
              }}
              className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
            >
              Delete Forever
            </button>
          </>
        }
      >
        <div className="space-y-2.5 text-xs text-slate-700 dark:text-emerald-100/85">
          {pendingTrashConfirm?.mode === 'single' ? (
            <p className="font-semibold text-slate-950 dark:text-emerald-50">
              {pendingTrashConfirm.item.title}
            </p>
          ) : (
            <p className="font-semibold text-slate-950 dark:text-emerald-50">
              {pendingTrashConfirm?.items.length ?? 0} selected notification(s)
            </p>
          )}
          <p className="leading-relaxed">
            Deleting as {effectiveStaffRole} hides this notification from every Organizer and Participant inbox, dashboard unread counter, and alert queue in real time. Move to Trash retains it for recovery until retention expiry, or purge it permanently now.
          </p>
        </div>
      </Modal>

      {/* Permanent Delete Confirmation Modal */}
      <Modal
        open={permanentDeleteTarget !== null}
        onClose={() => !trashActionBusy && setPermanentDeleteTarget(null)}
        title="Permanently Delete Notification?"
        subtitle="This permanently removes the notification, recipient copies, and delivery logs across all users."
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={() => setPermanentDeleteTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={async () => {
                if (!permanentDeleteTarget) return;
                const payload = permanentDeleteTarget;
                if (payload.mode === 'single') {
                  await executeSingleTrashMutation(payload.item, true, true);
                } else {
                  await executeBulkTrashOrPurge(payload.items, 'permanent');
                }
                setPermanentDeleteTarget(null);
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {trashActionBusy ? 'Purging…' : 'Delete Forever'}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-700 dark:text-emerald-100/85">
          {permanentDeleteTarget?.mode === 'single'
            ? `"${permanentDeleteTarget.item.title}" will be permanently erased for all users and cannot be restored.`
            : `${permanentDeleteTarget?.items.length ?? 0} selected notifications will be permanently erased for all users and cannot be restored.`}
        </p>
      </Modal>

      {/* Empty Trash Confirmation Modal */}
      <Modal
        open={emptyTrashConfirmOpen}
        onClose={() => !trashActionBusy && setEmptyTrashConfirmOpen(false)}
        title="Empty Notification Trash Globally?"
        subtitle="Permanently erase all trashed announcements and notifications across all recipients."
        dangerHeader
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={() => setEmptyTrashConfirmOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={async () => {
                if (!onEmptyNotificationTrash) return;
                setTrashActionBusy(true);
                try {
                  const err = await onEmptyNotificationTrash();
                  if (typeof err === 'string' && err) {
                    flashFeedback(err);
                  } else {
                    setEmptyTrashConfirmOpen(false);
                    setSelectedIds([]);
                    flashFeedback(
                      'All trashed notifications permanently deleted across all users.'
                    );
                  }
                } finally {
                  setTrashActionBusy(false);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {trashActionBusy ? 'Emptying…' : 'Empty Trash Forever'}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-700 dark:text-emerald-100/85">
          Every trashed announcement and user notification currently in Trash ({filterCounts.Trash} item{filterCounts.Trash === 1 ? '' : 's'}) will be permanently deleted with an audit record. This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
