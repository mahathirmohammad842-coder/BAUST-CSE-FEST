import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { Sidebar, type OrganizerRoute } from './components/Sidebar';
import { PendingApprovalDashboard } from './components/PendingApprovalDashboard';
import { EnterpriseNotificationToastStack } from './components/EnterpriseNotificationToast';
import {
  TopHeader,
  type AttendeeRoute,
  type WorkspaceMode,
} from './components/TopHeader';
import {
  createDefaultPreferencesForRole,
  DEMO_ACCESS_ROLES,
  DEMO_USERS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ROOMS_FALLBACK,
  INITIAL_USER_PREFERENCES,
} from './data/mockData';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { BlockedUsersPage } from './pages/BlockedUsersPage';
import { ComposerPage } from './pages/ComposerPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeliveryDetailPage } from './pages/DeliveryDetailPage';
import { LoginPage } from './pages/LoginPage';
import { MonitoringLogsPage } from './pages/MonitoringLogsPage';
import { OnlineUsersPage } from './pages/OnlineUsersPage';
import { OperationsInboxPage } from './pages/OperationsInboxPage';
import { ProfileManagementPage } from './pages/ProfileManagementPage';
import { RecycleBinPage } from './pages/RecycleBinPage';
import { RoomsManagementPage } from './pages/RoomsManagementPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuperAdminUsersPage } from './pages/SuperAdminUsersPage';
import { SystemHealthPage } from './pages/SystemHealthPage';
import { UserInboxPage } from './pages/UserInboxPage';
import { UserApprovalsPage } from './pages/UserApprovalsPage';
import { UserProfilePage } from './pages/UserProfilePage';
import { UserSettingsPage } from './pages/UserSettingsPage';
import { UsersPage } from './pages/UsersPage';
import type {
  ActivityFeedEntry,
  Announcement,
  AnnouncementAuditLog,
  ApprovalLog,
  ApprovalStatus,
  DeliveryStatus,
  EnterpriseNotificationPreferences,
  EnterpriseNotificationToast,
  EventInfoRequest,
  IncidentReport,
  IncidentSeverity,
  IncidentStatus,
  InfoRequestStatus,
  NotificationDelivery,
  NotificationSoundEventType,
  OrganizerContact,
  OrganizerMessageThread,
  OrganizerProfile,
  OrganizerSettings,
  ProfileAccountStatus,
  ProfileAuditAction,
  ProfileAuditEvent,
  ProfileNotificationPreferences,
  ProfileState,
  RecycleBinRetentionPolicy,
  RegistrationInput,
  RegistrationRequest,
  RegistrableRole,
  RetentionDaysOption,
  RetentionLogEntry,
  RetentionScope,
  RetryHistoryEntry,
  RoleChangeLog,
  RoomRecord,
  SettingsSection,
  StaffNotificationAlert,
  SystemUser,
  UserDeletionAuditLog,
  UserProfile,
  UserPreferenceMatrix,
  UserRole,
  VerificationLog,
  VerificationStatus,
  WorkspaceRole,
} from './types';
import {
  formatDhakaTimeOnly,
  isAnnouncementVisibleToRole,
} from './utils/formatters';
import {
  hashRegistrationPassword,
  loadRegistrationRequests,
  loadDeletedDemoUserIds,
  findActiveUserBlock,
  loadUserBlockState,
  REGISTRATION_STORAGE_KEY,
  DELETED_DEMO_USERS_STORAGE_KEY,
  USER_BLOCK_STATE_STORAGE_KEY,
  saveDeletedDemoUserIds,
  saveRegistrationRequests,
  saveUserBlockState,
  type UserBlockAction,
  type UserBlockAuditEvent,
  type UserBlockReason,
  type UserBlockState,
  verifyRegistrationPassword,
} from './utils/registrationStore';
import {
  clearUserScopedStorageCaches,
  EMPTY_PROFILE_STATE,
  isEmailLikeValue,
  loadProfileState,
  PROFILE_STORAGE_KEY,
  sanitizeProfileTextField,
  saveProfileState,
} from './utils/profileStore';
import {
  createDefaultPersonalNotificationState,
  loadNotificationActionStore,
  saveNotificationActionStore,
  type NotificationActionName,
  type NotificationActionEvent,
  type NotificationActionStore,
  type PersonalNotificationState,
} from './utils/notificationActions';
import {
  broadcastWorkspaceSync,
  usePresenceTracker,
  useRealtimeWorkspaceSync,
} from './lib/realtimeSync';
import {
  bindAudioGestureUnlock,
  DEFAULT_ENTERPRISE_NOTIFICATION_PREFS,
  NOTIFICATION_EVENT_PRIORITY,
  NOTIFICATION_SOUND_TYPES,
  normalizeEnterpriseNotificationPreferences,
  playNotificationSound,
} from './lib/notificationSound';
import {
  extractFunctionsInvokeError,
  fetchActiveOrganizerContacts,
  fetchCloudActivityLogs,
  fetchCloudAnnouncementAuditLogs,
  fetchCloudAnnouncements,
  fetchCloudApprovalLogs,
  fetchCloudDeletionAuditLogs,
  fetchCloudDeliveryLogs,
  fetchCloudNotificationActions,
  fetchCloudNotificationPreferences,
  fetchCloudProfile,
  fetchCloudProfiles,
  fetchCloudRetentionLogs,
  fetchCloudRetentionPolicies,
  fetchCloudRetryHistory,
  fetchCloudRoleChangeLogs,
  fetchCloudRolePermissions,
  fetchCloudRooms,
  fetchCloudVerificationLogs,
  fetchEventInfoRequests,
  fetchIncidentReports,
  fetchOrganizerMessages,
  fetchStaffNotificationAlerts,
  invokeAdminPermanentDeleteUser,
  isSupabaseConfigured,
  mapCloudProfile,
  rpcDispatchAnnouncementDeliveries,
  rpcEndMyActiveSession,
  rpcLogAnnouncementAudit,
  rpcLogUserActivity,
  rpcMarkAllMyNotificationsRead,
  rpcMarkOrganizerThreadRead,
  rpcPermanentDeleteAnnouncement,
  rpcRecommendRegistration,
  rpcRecordMyLastLogin,
  rpcReplyOrganizerMessage,
  rpcRestoreAnnouncement,
  rpcRetryFailedDeliveries,
  rpcReviewUserRegistration,
  rpcRunRecycleBinRetentionCleanup,
  rpcSoftDeleteAnnouncement,
  rpcStaffArchiveUser,
  rpcStaffBulkVerifyUsers,
  rpcStaffRespondEventInfoRequest,
  rpcStaffSoftDeleteUser,
  rpcStaffUpdateIncidentReport,
  rpcStaffUpdateVerification,
  rpcSubmitEventInfoRequest,
  rpcSubmitIncidentReport,
  rpcSubmitOrganizerMessage,
  rpcSuperAdminAssignRole,
  rpcSuperAdminBulkAssignRoles,
  rpcSuperAdminDeleteNotification,
  rpcSuperAdminDeleteRoom,
  rpcSuperAdminEmptyNotificationTrash,
  rpcSuperAdminPromoteToOrganizer,
  rpcSuperAdminRestoreNotification,
  rpcSuperAdminRestoreUser,
  rpcSuperAdminSetOrganizerPermission,
  rpcSuperAdminToggleRoomActive,
  rpcSuperAdminUpdateRetentionPolicy,
  rpcSuperAdminUpsertRoom,
  rpcUpdateMyNotificationState,
  saveCloudAnnouncements,
  saveCloudNotificationAction,
  saveCloudNotificationPreferences,
  saveCloudProfile,
  supabase,
  type CloudProfile,
} from './lib/supabase';

const DEFAULT_RETENTION_POLICIES: RecycleBinRetentionPolicy[] = [
  {
    scope: 'notifications',
    retentionDays: 30,
    updatedBy: null,
    updatedByName: 'System Default',
    updatedAt: new Date(0).toISOString(),
  },
  {
    scope: 'announcements',
    retentionDays: 30,
    updatedBy: null,
    updatedByName: 'System Default',
    updatedAt: new Date(0).toISOString(),
  },
  {
    scope: 'users',
    retentionDays: 30,
    updatedBy: null,
    updatedByName: 'System Default',
    updatedAt: new Date(0).toISOString(),
  },
  {
    scope: 'requests',
    retentionDays: 30,
    updatedBy: null,
    updatedByName: 'System Default',
    updatedAt: new Date(0).toISOString(),
  },
];

const DEMO_PASSWORD = 'demo1234';
const ORGANIZER_PROFILE_STORAGE_KEY = 'baust_organizer_profile';
const LOCAL_SOUND_PREFS_PREFIX = 'baust_sound_prefs_v1_';

function loadLocalSoundPreferences(
  userId: string,
  fallback?: Partial<ProfileNotificationPreferences>
): EnterpriseNotificationPreferences {
  if (!userId) {
    return normalizeEnterpriseNotificationPreferences(null, fallback);
  }
  try {
    const raw = window.localStorage.getItem(
      `${LOCAL_SOUND_PREFS_PREFIX}${userId}`
    );
    if (!raw) {
      return normalizeEnterpriseNotificationPreferences(null, fallback);
    }
    return normalizeEnterpriseNotificationPreferences(
      JSON.parse(raw),
      fallback
    );
  } catch {
    return normalizeEnterpriseNotificationPreferences(null, fallback);
  }
}

function saveLocalSoundPreferences(
  userId: string,
  prefs: EnterpriseNotificationPreferences
): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      `${LOCAL_SOUND_PREFS_PREFIX}${userId}`,
      JSON.stringify(prefs)
    );
  } catch {
    // Ignore storage quota errors
  }
}

type AppRoute = OrganizerRoute | AttendeeRoute;

function canAccessOrganizerWorkspace(
  role: WorkspaceRole,
  approvalStatus: ApprovalStatus = 'Approved'
) {
  return (
    (role === 'Organizer' || role === 'Super Admin') &&
    approvalStatus === 'Approved'
  );
}

function createEmptyOrganizerProfile(): OrganizerProfile {
  return {
    fullName: '',
    organizerId: '',
    department: '',
    designation: '',
    email: '',
    phone: '',
    accountStatus: 'Active',
    lastLogin: '',
  };
}

function createDefaultOrganizerProfile(): OrganizerProfile {
  return {
    fullName: DEMO_USERS.Organizer.fullName,
    organizerId: DEMO_USERS.Organizer.badgeCode,
    department: '',
    designation: 'Convener, BAUST CSE Fest 2026',
    email: DEMO_USERS.Organizer.email,
    phone: DEMO_USERS.Organizer.phone,
    accountStatus: 'Active',
    lastLogin: 'Nov 23, 2026 · 9:42 AM',
  };
}

function isOrganizerProfile(value: unknown): value is OrganizerProfile {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fullName' in value &&
    typeof value.fullName === 'string' &&
    'organizerId' in value &&
    typeof value.organizerId === 'string' &&
    'department' in value &&
    typeof value.department === 'string' &&
    'designation' in value &&
    typeof value.designation === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'phone' in value &&
    typeof value.phone === 'string' &&
    'accountStatus' in value &&
    (value.accountStatus === 'Active' || value.accountStatus === 'Inactive') &&
    'lastLogin' in value &&
    typeof value.lastLogin === 'string'
  );
}

function loadOrganizerProfile(): OrganizerProfile {
  if (isSupabaseConfigured) {
    return createEmptyOrganizerProfile();
  }
  try {
    const storedProfile = window.localStorage.getItem(
      ORGANIZER_PROFILE_STORAGE_KEY
    );
    if (storedProfile) {
      const parsedProfile: unknown = JSON.parse(storedProfile);
      if (isOrganizerProfile(parsedProfile)) {
        return {
          ...parsedProfile,
          department: sanitizeProfileTextField(parsedProfile.department),
        };
      }
    }
  } catch {
    // Fall back to the default demo identity if storage is unavailable or invalid.
  }
  return createDefaultOrganizerProfile();
}

function createDefaultUserProfile(
  user: SystemUser,
  accountStatus: ProfileAccountStatus = 'Active',
  createdAt = new Date().toISOString()
): UserProfile {
  const isStaffRole = user.role === 'Organizer' || user.role === 'Super Admin';
  const normalizedAccountStatus: ProfileAccountStatus =
    accountStatus === 'Pending Approval' ? 'Active' : accountStatus;
  const approvalStatus: ApprovalStatus =
    accountStatus === 'Pending Approval'
      ? 'Pending'
      : accountStatus === 'Rejected'
        ? 'Rejected'
        : 'Approved';
  return {
    userId: user.id,
    role: user.role,
    assignedRole: user.role,
    requestedRole: isStaffRole
      ? 'Participant'
      : (user.role as RegistrableRole),
    approvalStatus,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    department: '',
    institution: '',
    address: '',
    personalInfo: {
      studentId: '',
      batch: '',
      tshirtSize: '',
      emergencyContact: '',
      dietaryNotes: '',
    },
    biography: '',
    photoDataUrl: '',
    socialLinks: { website: '', linkedIn: '', github: '' },
    notificationPreferences: {
      email: true,
      push: true,
      inApp: true,
      securityAlerts: true,
    },
    accountStatus: normalizedAccountStatus,
    verified: isStaffRole || (normalizedAccountStatus === 'Active' && approvalStatus === 'Approved'),
    verificationStatus:
      isStaffRole || (normalizedAccountStatus === 'Active' && approvalStatus === 'Approved')
        ? 'Verified'
        : 'Pending',
    createdAt,
    lastLoginAt: null,
    canManageApprovals: user.role === 'Super Admin',
  };
}

function createProfileAuditEvent(
  userId: string,
  actorId: string,
  actorName: string,
  action: ProfileAuditAction,
  summary: string
): ProfileAuditEvent {
  return {
    id: `profile-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    actorId,
    actorName,
    action,
    occurredAt: new Date().toISOString(),
    summary,
  };
}

function getUserBlockMessage(
  blocks: UserBlockState['records'],
  userId: string
): string | null {
  const block = findActiveUserBlock(blocks, userId);
  if (!block) return null;
  if (!block.expiresAt) return 'This account is permanently blocked.';
  const expiresAt = new Intl.DateTimeFormat('en-BD', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dhaka',
  }).format(new Date(block.expiresAt));
  return `This account is temporarily blocked until ${expiresAt}.`;
}

function getSupabaseFailureMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error instanceof Error) return error.message || 'Supabase request failed.';
  if (typeof error !== 'object' || error === null) {
    return 'Unexpected Supabase error.';
  }
  const errObj = error as Record<string, unknown>;
  const rawMessage =
    typeof errObj.message === 'string'
      ? errObj.message
      : typeof errObj.error_description === 'string'
        ? errObj.error_description
        : typeof errObj.msg === 'string'
          ? errObj.msg
          : '';
  if (!rawMessage) {
    return 'Unexpected Supabase error.';
  }

  const message = rawMessage || 'Supabase request failed.';
  const code =
    'code' in error && typeof error.code === 'string' ? error.code : '';
  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    (message.toLowerCase().includes('user_profiles') &&
      (message.toLowerCase().includes('not find') ||
        message.toLowerCase().includes('does not exist')))
  ) {
    return 'Supabase tables are missing. From the project folder run: npx supabase link --project-ref qnxtsnbpzxxmvhbgbqdm, then npx supabase db push.';
  }

  const details =
    'details' in error && typeof error.details === 'string'
      ? ` ${error.details}`
      : '';
  const hint =
    'hint' in error && typeof error.hint === 'string'
      ? ` Hint: ${error.hint}`
      : '';
  return `${message}${details}${hint}`;
}

function cloudProfilesToRegistrationRequests(
  profiles: CloudProfile[]
): RegistrationRequest[] {
  const registrableRoles: RegistrableRole[] = [
    'Participant',
    'Volunteer',
    'Judge',
    'Guest',
    'Sponsor',
    'Mentor',
  ];
  return profiles.flatMap((profile) => {
    if (profile.role === 'Super Admin') return [];
    if (
      profile.is_deleted ||
      profile.is_archived ||
      profile.account_status === 'Deleted' ||
      profile.account_status === 'Archived'
    ) {
      return [];
    }
    const approvalStatus: ApprovalStatus =
      profile.approval_status === 'Pending' ||
      profile.approval_status === 'Approved' ||
      profile.approval_status === 'Rejected'
        ? profile.approval_status
        : profile.account_status === 'Pending Approval'
          ? 'Pending'
          : profile.account_status === 'Rejected'
            ? 'Rejected'
            : 'Approved';

    const isStaffActive =
      profile.role === 'Organizer' &&
      approvalStatus === 'Approved' &&
      profile.account_status === 'Active';
    if (isStaffActive) return [];

    const requestedRole: RegistrableRole = registrableRoles.includes(
      profile.requested_role as RegistrableRole
    )
      ? (profile.requested_role as RegistrableRole)
      : registrableRoles.includes(profile.role as RegistrableRole)
        ? (profile.role as RegistrableRole)
        : 'Participant';

    const verificationStatus: VerificationStatus =
      profile.verification_status === 'Verified' ||
      profile.verification_status === 'Rejected' ||
      profile.verification_status === 'Pending'
        ? profile.verification_status
        : profile.verified
          ? 'Verified'
          : 'Pending';

    return [{
      id: profile.id,
      fullName: profile.full_name,
      email: profile.email,
      phone: profile.phone,
      role: requestedRole,
      assignedRole: profile.role === 'Admin' ? 'Organizer' : profile.role,
      approvalStatus,
      affiliation: profile.institution || profile.department,
      registeredAt: profile.created_at,
      status:
        approvalStatus === 'Rejected' || profile.account_status === 'Rejected'
          ? 'Rejected'
          : approvalStatus === 'Pending' ||
              profile.account_status === 'Pending Approval'
            ? 'Pending Approval'
            : 'Approved',
      verificationStatus,
      lastLoginAt: profile.last_login_at ?? undefined,
      recommendedAction: profile.recommended_action ?? null,
      recommendedRole:
        profile.recommended_role === 'Admin'
          ? 'Organizer'
          : (profile.recommended_role ?? null),
      recommendedById: profile.recommended_by ?? null,
      recommendedByName: profile.recommended_by_name ?? null,
      recommendationNotes: profile.recommendation_notes ?? null,
      recommendedAt: profile.recommended_at ?? null,
      passwordSalt: '',
      passwordHash: '',
      ...(profile.trashed_at ? { trashedAt: profile.trashed_at } : {}),
      ...(profile.updated_at !== profile.created_at
        ? { reviewedAt: profile.updated_at }
        : {}),
    }];
  });
}

export default function App() {
  const [showLoginPage, setShowLoginPage] = useState(true);
  const [cloudAuthReady, setCloudAuthReady] = useState(!isSupabaseConfigured);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const passwordRecoveryRef = useRef(false);
  const authActivationRequestRef = useRef(0);
  const isSigningOutRef = useRef(false);
  const [mode, setMode] = useState<WorkspaceMode>(
    isSupabaseConfigured ? 'inbox' : 'organizer'
  );
  const [activeRole, setActiveRole] = useState<WorkspaceRole>(
    isSupabaseConfigured ? 'Participant' : 'Organizer'
  );
  const [registeredUser, setRegisteredUser] = useState<SystemUser | null>(null);
  const [registrationRequests, setRegistrationRequests] = useState<
    RegistrationRequest[]
  >(() => (isSupabaseConfigured ? [] : loadRegistrationRequests()));
  const [deletedDemoUserIds, setDeletedDemoUserIds] = useState<string[]>(() =>
    isSupabaseConfigured ? [] : loadDeletedDemoUserIds()
  );
  const [userBlockState, setUserBlockState] = useState<UserBlockState>(() =>
    isSupabaseConfigured ? { records: [], events: [] } : loadUserBlockState()
  );
  const [profileState, setProfileState] = useState<ProfileState>(() =>
    isSupabaseConfigured ? { ...EMPTY_PROFILE_STATE } : loadProfileState()
  );
  const [notificationActionStore, setNotificationActionStore] =
    useState<NotificationActionStore>(() =>
      isSupabaseConfigured
        ? { byUserId: {}, events: [] }
        : loadNotificationActionStore()
    );
  const notificationActionStoreRef = useRef<NotificationActionStore>(
    notificationActionStore
  );
  notificationActionStoreRef.current = notificationActionStore;
  const [lastAttendeeRole, setLastAttendeeRole] =
    useState<WorkspaceRole>('Participant');
  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [inboxTargetNoticeId, setInboxTargetNoticeId] = useState<string | null>(
    null
  );
  const mainContentRef = useRef<HTMLElement>(null);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>('account');
  const [organizerProfile, setOrganizerProfile] = useState<OrganizerProfile>(
    () =>
      isSupabaseConfigured
        ? createEmptyOrganizerProfile()
        : loadOrganizerProfile()
  );
  const [organizerPassword, setOrganizerPassword] = useState<string | null>(null);
  const [organizerSettings, setOrganizerSettings] = useState<OrganizerSettings>({
    emailNotifications: true,
    pushNotifications: true,
    announcementUpdates: true,
    securityAlerts: true,
    twoFactorEnabled: false,
    sessionTimeoutEnabled: true,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useLayoutEffect(() => {
    mainContentRef.current?.scrollTo(0, 0);
  }, [activeRoute, mode]);

  useEffect(() => {
    const superAdminOnlyRoutes: AppRoute[] = [
      'rejected-trash',
      'super-admin-users',
      'rooms',
      'audit-logs',
      'activity-logs',
      'system-settings',
      'integrations',
      'system-health',
      'security-settings',
    ];
    if (superAdminOnlyRoutes.includes(activeRoute) && activeRole !== 'Super Admin') {
      setActiveRoute('dashboard');
    }
  }, [activeRole, activeRoute]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('baust_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('baust_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      window.localStorage.setItem(
        ORGANIZER_PROFILE_STORAGE_KEY,
        JSON.stringify(organizerProfile)
      );
    } catch {
      // Ignore storage errors; the profile remains available for this session.
    }
  }, [organizerProfile]);

  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    isSupabaseConfigured ? [] : INITIAL_ANNOUNCEMENTS
  );
  const [rooms, setRooms] = useState<RoomRecord[]>(() =>
    isSupabaseConfigured ? [] : INITIAL_ROOMS_FALLBACK
  );
  const [deliveries, setDeliveries] = useState<NotificationDelivery[]>([]);
  const [retryHistory, setRetryHistory] = useState<RetryHistoryEntry[]>([]);
  const [activityFeed, setActivityFeed] = useState<ActivityFeedEntry[]>([]);
  const [preferencesByRole, setPreferencesByRole] = useState<
    Record<WorkspaceRole, UserPreferenceMatrix>
  >(INITIAL_USER_PREFERENCES);

  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<string>(
    isSupabaseConfigured ? '' : INITIAL_ANNOUNCEMENTS[0]?.id ?? ''
  );
  const [editingAnnouncement, setEditingAnnouncement] =
    useState<Announcement | null>(null);
  const [organizerContacts, setOrganizerContacts] = useState<
    OrganizerContact[]
  >([]);
  const [organizerMessages, setOrganizerMessages] = useState<
    OrganizerMessageThread[]
  >([]);
  const [incidentReports, setIncidentReports] = useState<IncidentReport[]>([]);
  const [infoRequests, setInfoRequests] = useState<EventInfoRequest[]>([]);
  const [enterpriseNotificationPrefs, setEnterpriseNotificationPrefs] =
    useState<EnterpriseNotificationPreferences>(
      DEFAULT_ENTERPRISE_NOTIFICATION_PREFS
    );
  const enterpriseNotificationPrefsRef = useRef(enterpriseNotificationPrefs);
  enterpriseNotificationPrefsRef.current = enterpriseNotificationPrefs;
  const [enterpriseToasts, setEnterpriseToasts] = useState<
    EnterpriseNotificationToast[]
  >([]);
  const [staffNotificationAlerts, setStaffNotificationAlerts] = useState<
    StaffNotificationAlert[]
  >([]);
  const [retentionPolicies, setRetentionPolicies] = useState<
    RecycleBinRetentionPolicy[]
  >(DEFAULT_RETENTION_POLICIES);
  const [retentionLogs, setRetentionLogs] = useState<RetentionLogEntry[]>([]);
  const autoRetentionRanForRef = useRef<string | null>(null);
  const notificationBaselineReadyForRef = useRef<string | null>(null);
  const seenNotificationKeysRef = useRef<Set<string>>(new Set());
  const selfDispatchedAnnouncementIdsRef = useRef<Set<string>>(new Set());
  const seenToastSignaturesRef = useRef<Set<string>>(new Set());
  const previousApprovalStatusRef = useRef<ApprovalStatus | null>(null);
  const soundPrefsSyncTimerRef = useRef<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => bindAudioGestureUnlock(), []);

  const seedNotificationBaseline = (params: {
    userId: string;
    approvalStatus: ApprovalStatus;
    announcementsList: Announcement[];
    messagesList: OrganizerMessageThread[];
    requestsList: RegistrationRequest[];
    incidentsList: IncidentReport[];
    infoReqList: EventInfoRequest[];
    staffAlertsList?: StaffNotificationAlert[];
  }) => {
    const seen = new Set<string>();
    for (const a of params.announcementsList) {
      if (!a.trashedAt && a.status === 'Delivered') {
        seen.add(`ann:${a.id}:${a.publishedAt || a.createdAt}`);
        seen.add(`ann-id:${a.id}`);
      }
    }
    for (const alert of params.staffAlertsList ?? []) {
      seen.add(`alert:${alert.id}`);
      if (alert.announcementId) {
        seen.add(`ann-id:${alert.announcementId}`);
      }
    }
    for (const thread of params.messagesList) {
      seen.add(`msg:${thread.id}`);
      for (const reply of thread.replies) {
        seen.add(`reply:${reply.id}`);
      }
    }
    for (const req of params.requestsList) {
      if (
        !req.trashedAt &&
        (req.approvalStatus === 'Pending' || req.status === 'Pending Approval')
      ) {
        seen.add(`req:${req.id}:${req.registeredAt}`);
      }
    }
    for (const inc of params.incidentsList) {
      seen.add(`inc:${inc.id}`);
      if (inc.status === 'Resolved' || inc.status === 'Closed') {
        seen.add(`inc-res:${inc.id}:${inc.updatedAt}`);
      }
    }
    for (const info of params.infoReqList) {
      seen.add(`info:${info.id}`);
      if (info.status === 'Answered') {
        seen.add(`info-ans:${info.id}:${info.updatedAt}`);
      }
    }
    seenNotificationKeysRef.current = seen;
    seenToastSignaturesRef.current.clear();
    previousApprovalStatusRef.current = params.approvalStatus;
    notificationBaselineReadyForRef.current = params.userId;
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const clearAuthenticatedWorkspaceState = () => {
    clearUserScopedStorageCaches();
    if (soundPrefsSyncTimerRef.current !== null) {
      window.clearTimeout(soundPrefsSyncTimerRef.current);
      soundPrefsSyncTimerRef.current = null;
    }
    notificationBaselineReadyForRef.current = null;
    seenNotificationKeysRef.current.clear();
    selfDispatchedAnnouncementIdsRef.current.clear();
    seenToastSignaturesRef.current.clear();
    previousApprovalStatusRef.current = null;
    setEnterpriseToasts([]);
    setEnterpriseNotificationPrefs(DEFAULT_ENTERPRISE_NOTIFICATION_PREFS);
    setStaffNotificationAlerts([]);
    setRetentionLogs([]);
    autoRetentionRanForRef.current = null;
    setCloudUserId(null);
    setRegisteredUser(null);
    setProfileState({ ...EMPTY_PROFILE_STATE });
    setRegistrationRequests([]);
    setDeletedDemoUserIds([]);
    setUserBlockState({ records: [], events: [] });
    const emptyActionsStore: NotificationActionStore = { byUserId: {}, events: [] };
    notificationActionStoreRef.current = emptyActionsStore;
    setNotificationActionStore(emptyActionsStore);
    setOrganizerContacts([]);
    setOrganizerMessages([]);
    setIncidentReports([]);
    setInfoRequests([]);
    setOrganizerProfile(
      isSupabaseConfigured
        ? createEmptyOrganizerProfile()
        : loadOrganizerProfile()
    );
    setActiveRole(isSupabaseConfigured ? 'Participant' : 'Organizer');
    setMode(isSupabaseConfigured ? 'inbox' : 'organizer');
    setLastAttendeeRole('Participant');
    setActiveRoute('dashboard');
    setInboxTargetNoticeId(null);
    setEditingAnnouncement(null);
    setMobileMenuOpen(false);
    setAnnouncements(isSupabaseConfigured ? [] : INITIAL_ANNOUNCEMENTS);
    setRooms(isSupabaseConfigured ? [] : INITIAL_ROOMS_FALLBACK);
    setDeliveries([]);
    setRetryHistory([]);
    setActivityFeed([]);
    setSelectedAnnouncementId(
      isSupabaseConfigured ? '' : INITIAL_ANNOUNCEMENTS[0]?.id ?? ''
    );
  };

  const activateSupabaseUser = async (
    userId: string,
    authEmail: string
  ): Promise<string | null> => {
    const requestId = ++authActivationRequestRef.current;
    const isLatestRequest = () =>
      requestId === authActivationRequestRef.current;
    try {
      clearUserScopedStorageCaches();
      const {
        data: { user: verifiedUser },
        error: verifiedUserError,
      } = await supabase!.auth.getUser();
      if (verifiedUserError || !verifiedUser || verifiedUser.id !== userId) {
        throw new Error('Session verification mismatch. Please sign in again.');
      }
      const verifiedId = verifiedUser.id;
      const currentRow = await fetchCloudProfile(verifiedId);
      if (!isLatestRequest()) return null;
      if (currentRow.id !== verifiedId) {
        throw new Error('Loaded profile does not belong to the authenticated user.');
      }
      if (
        currentRow.is_deleted ||
        currentRow.account_status === 'Deleted' ||
        currentRow.is_archived ||
        currentRow.account_status === 'Archived' ||
        currentRow.account_status === 'Rejected' ||
        currentRow.account_status === 'Suspended' ||
        currentRow.approval_status === 'Rejected'
      ) {
        await supabase?.auth.signOut();
        return currentRow.is_deleted || currentRow.account_status === 'Deleted'
          ? 'This account has been deleted. Contact a Super Admin to restore it.'
          : currentRow.is_archived || currentRow.account_status === 'Archived'
            ? 'This account has been archived. Contact a Super Admin to reactivate it.'
            : currentRow.account_status === 'Rejected' ||
                currentRow.approval_status === 'Rejected'
              ? 'This registration was not approved. Contact the organizer for help.'
              : 'This account is currently suspended. Contact the organizer.';
      }

      void rpcRecordMyLastLogin();
      void rpcLogUserActivity(
        'login',
        'auth',
        'Signed in to BAUST CSE Fest Portal'
      );
      const effectiveApprovalStatus: ApprovalStatus =
        currentRow.approval_status === 'Pending' ||
        currentRow.approval_status === 'Approved' ||
        currentRow.approval_status === 'Rejected'
          ? currentRow.approval_status
          : currentRow.account_status === 'Pending Approval'
            ? 'Pending'
            : 'Approved';
      const isStaff =
        ['Organizer', 'Super Admin'].includes(currentRow.role) &&
        effectiveApprovalStatus === 'Approved';
      const [
        profileRows,
        roleChangeLogs,
        approvalLogs,
        verificationLogs,
        activityLogs,
        deletionAuditLogs,
        announcementAuditLogs,
        rolePermissions,
        contactsList,
        messagesList,
        incidentsList,
        infoReqList,
      ] = await Promise.all([
        isStaff ? fetchCloudProfiles() : Promise.resolve([currentRow]),
        isStaff ? fetchCloudRoleChangeLogs() : Promise.resolve([]),
        fetchCloudApprovalLogs(),
        isStaff ? fetchCloudVerificationLogs() : Promise.resolve([]),
        fetchCloudActivityLogs(),
        isStaff ? fetchCloudDeletionAuditLogs() : Promise.resolve([]),
        isStaff ? fetchCloudAnnouncementAuditLogs() : Promise.resolve([]),
        fetchCloudRolePermissions(),
        fetchActiveOrganizerContacts().catch(() => []),
        fetchOrganizerMessages().catch(() => []),
        fetchIncidentReports().catch(() => []),
        fetchEventInfoRequests().catch(() => []),
      ]);
      if (!isLatestRequest()) return null;
      const currentProfile = mapCloudProfile(currentRow);
      setProfileState({
        ...EMPTY_PROFILE_STATE,
        profiles: profileRows.map(mapCloudProfile),
        credentials: {},
        passwordResetRequired: [],
        roleChangeLogs,
        approvalLogs,
        verificationLogs,
        activityLogs,
        deletionAuditLogs,
        announcementAuditLogs,
        rolePermissions,
      });
      setOrganizerContacts(contactsList);
      setOrganizerMessages(messagesList);
      setIncidentReports(incidentsList);
      setInfoRequests(infoReqList);
      setRegistrationRequests(cloudProfilesToRegistrationRequests(profileRows));
      const authAccount: SystemUser = {
        id: verifiedId,
        fullName: currentProfile.fullName,
        email: verifiedUser.email || authEmail || currentProfile.email,
        phone: currentProfile.phone,
        role: currentProfile.role,
        affiliation: currentProfile.institution || currentProfile.department,
        badgeCode: verifiedId,
      };
      setRegisteredUser(authAccount);
      setActiveRole(currentProfile.role);
      setMode(
        canAccessOrganizerWorkspace(
          currentProfile.role,
          currentProfile.approvalStatus
        )
          ? 'organizer'
          : 'inbox'
      );
      setLastAttendeeRole(currentProfile.role);
      setActiveRoute('dashboard');
      setMobileMenuOpen(false);

      if (
        currentProfile.role === 'Organizer' ||
        currentProfile.role === 'Super Admin'
      ) {
        setOrganizerProfile({
          ...createEmptyOrganizerProfile(),
          fullName: currentProfile.fullName,
          organizerId: verifiedId,
          email: currentProfile.email,
          phone: currentProfile.phone,
          department: currentProfile.department,
          accountStatus:
            currentProfile.accountStatus === 'Suspended' ? 'Inactive' : 'Active',
        });
      } else {
        setOrganizerProfile(createEmptyOrganizerProfile());
      }

      const [
        remoteAnnouncements,
        remoteRooms,
        remoteDeliveryLogs,
        remoteRetryHistory,
        remoteSoundPrefs,
        remoteStaffAlerts,
        remoteRetentionPolicies,
        remoteRetentionLogs,
      ] = await Promise.all([
        fetchCloudAnnouncements(),
        fetchCloudRooms().catch(() => INITIAL_ROOMS_FALLBACK),
        isStaff ? fetchCloudDeliveryLogs().catch(() => []) : Promise.resolve([]),
        isStaff ? fetchCloudRetryHistory().catch(() => []) : Promise.resolve([]),
        fetchCloudNotificationPreferences(
          verifiedId,
          currentProfile.notificationPreferences
        ).catch(() =>
          loadLocalSoundPreferences(
            verifiedId,
            currentProfile.notificationPreferences
          )
        ),
        fetchStaffNotificationAlerts(
          verifiedId,
          isStaff
        ).catch(() => []),
        fetchCloudRetentionPolicies().catch(() => DEFAULT_RETENTION_POLICIES),
        currentProfile.role === 'Super Admin'
          ? fetchCloudRetentionLogs().catch(() => [])
          : Promise.resolve([]),
      ]);
      if (!isLatestRequest()) return null;
      setAnnouncements(remoteAnnouncements);
      setRooms(remoteRooms.length > 0 ? remoteRooms : INITIAL_ROOMS_FALLBACK);
      setDeliveries(remoteDeliveryLogs);
      setRetryHistory(remoteRetryHistory);
      setEnterpriseNotificationPrefs(remoteSoundPrefs);
      saveLocalSoundPreferences(verifiedId, remoteSoundPrefs);
      setStaffNotificationAlerts(remoteStaffAlerts);
      setRetentionPolicies(remoteRetentionPolicies);
      setRetentionLogs(remoteRetentionLogs);
      setActivityFeed([]);
      if (remoteAnnouncements.length > 0) {
        setSelectedAnnouncementId(remoteAnnouncements[0].id);
      }

      const remoteActions = await fetchCloudNotificationActions(verifiedId);
      if (!isLatestRequest()) return null;
      const userStates: Record<string, PersonalNotificationState> = {};
      const userEvents: NotificationActionEvent[] = [];
      for (const row of remoteActions) {
        const state = row.state as Partial<PersonalNotificationState>;
        userStates[row.notification_id] = {
          ...createDefaultPersonalNotificationState(),
          ...state,
        };
        if (Array.isArray(row.events)) {
          userEvents.push(
            ...(row.events as NotificationActionEvent[]).filter(
              (event) =>
                event &&
                typeof event.id === 'string' &&
                event.userId === verifiedId &&
                event.notificationId === row.notification_id
            )
          );
        }
      }
      userEvents.sort((left, right) => {
        const diff = Date.parse(right.occurredAt) - Date.parse(left.occurredAt);
        return Number.isNaN(diff) ? 0 : diff;
      });
      setNotificationActionStore({
        byUserId: { [verifiedId]: userStates },
        events: userEvents.slice(0, 5000),
      });

      // Seed anti-replay baseline BEFORE unlocking realtime notification triggers
      seedNotificationBaseline({
        userId: verifiedId,
        approvalStatus: currentProfile.approvalStatus ?? 'Approved',
        announcementsList: remoteAnnouncements,
        messagesList,
        requestsList: cloudProfilesToRegistrationRequests(profileRows),
        incidentsList,
        infoReqList,
        staffAlertsList: remoteStaffAlerts,
      });

      setCloudUserId(verifiedId);
      setShowLoginPage(false);
      showToast(`Signed in as ${currentProfile.fullName} (${currentProfile.role}).`);

      if (
        currentProfile.role === 'Super Admin' &&
        autoRetentionRanForRef.current !== verifiedId
      ) {
        autoRetentionRanForRef.current = verifiedId;
        void rpcRunRecycleBinRetentionCleanup('auto_sync')
          .then((result) => {
            if (result && result.totalPurged > 0) {
              void handleRefreshCloudProfiles();
              void loadCloudAnnouncementsState();
              void fetchCloudRetentionLogs()
                .then(setRetentionLogs)
                .catch(() => {});
              showToast(
                `Retention cleanup removed ${result.totalPurged} expired item(s) from Recycle Bin.`
              );
            }
          })
          .catch(() => {});
      }
      return null;
    } catch (error) {
      if (!isLatestRequest()) return null;
      await supabase?.auth.signOut();
      clearAuthenticatedWorkspaceState();
      const message = getSupabaseFailureMessage(error);
      return `Could not load your Supabase account data: ${message}`;
    }
  };

  useEffect(() => {
    if (!supabase) {
      setCloudAuthReady(true);
      return;
    }
    let active = true;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const hasRecoveryCallback =
      hashParams.get('type') === 'recovery' ||
      new URLSearchParams(window.location.search).get('type') === 'recovery';
    if (hasRecoveryCallback) {
      authActivationRequestRef.current += 1;
      passwordRecoveryRef.current = true;
      setPasswordRecoveryMode(true);
    }
    const callbackError = hashParams.get('error_description');
    if (callbackError) showToast(callbackError);

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && active) {
        authActivationRequestRef.current += 1;
        passwordRecoveryRef.current = true;
        setPasswordRecoveryMode(true);
        setShowLoginPage(true);
      } else if (event === 'SIGNED_OUT' && active) {
        authActivationRequestRef.current += 1;
        passwordRecoveryRef.current = false;
        setPasswordRecoveryMode(false);
        clearAuthenticatedWorkspaceState();
        setShowLoginPage(true);
      }
    });

    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!active) return;
      if (error) {
        showToast(`Could not restore the Supabase session: ${error.message}`);
      } else if (data.session?.user) {
        if (passwordRecoveryRef.current) {
          setShowLoginPage(true);
        } else {
          const result = await activateSupabaseUser(
            data.session.user.id,
            data.session.user.email ?? ''
          );
          if (result) showToast(result);
        }
      }
      if (active) setCloudAuthReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      const message = getSupabaseFailureMessage(error);
      showToast(`Could not restore the Supabase session: ${message}`);
      setCloudAuthReady(true);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    const handleRegistrationStorage = (event: StorageEvent) => {
      if (event.key === REGISTRATION_STORAGE_KEY || event.key === null) {
        setRegistrationRequests(loadRegistrationRequests());
      }
      if (
        event.key === DELETED_DEMO_USERS_STORAGE_KEY ||
        event.key === null
      ) {
        setDeletedDemoUserIds(loadDeletedDemoUserIds());
      }
      if (
        event.key === USER_BLOCK_STATE_STORAGE_KEY ||
        event.key === null
      ) {
        setUserBlockState(loadUserBlockState());
      }
      if (event.key === PROFILE_STORAGE_KEY || event.key === null) {
        setProfileState(loadProfileState());
      }
    };
    window.addEventListener('storage', handleRegistrationStorage);
    return () =>
      window.removeEventListener('storage', handleRegistrationStorage);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      const expiredRecords = userBlockState.records.filter(
        (record) =>
          !record.endedAt &&
          record.expiresAt !== null &&
          Date.parse(record.expiresAt) <= now.getTime()
      );
      if (expiredRecords.length === 0) return;

      const endedAt = now.toISOString();
      const expiredIds = new Set(expiredRecords.map((record) => record.id));
      const events: UserBlockAuditEvent[] = expiredRecords.map((record) => ({
        id: `block-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        blockId: record.id,
        userId: record.userId,
        action: 'expired',
        actorId: 'system',
        actorName: 'System',
        occurredAt: endedAt,
        reason: record.reason,
        note: record.note || undefined,
        previousExpiresAt: record.expiresAt,
        expiresAt: record.expiresAt,
      }));
      const updatedState: UserBlockState = {
        records: userBlockState.records.map((record) =>
          expiredIds.has(record.id)
            ? {
                ...record,
                endedAt,
                endedById: 'system',
                endedByName: 'System',
                endReason: 'expired',
              }
            : record
        ),
        events: [...userBlockState.events, ...events],
      };
      if (!isSupabaseConfigured) {
        try {
          saveUserBlockState(updatedState);
        } catch {
          showToast('Could not save expired block history. Check browser storage.');
        }
      }
      setUserBlockState(updatedState);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [userBlockState]);

  const availableDemoUsers = useMemo(
    () => {
      if (isSupabaseConfigured) {
        return profileState.profiles
          .filter(
            (profile) =>
              !profile.trashedAt &&
              ['Organizer', 'Super Admin'].includes(profile.role) &&
              (profile.approvalStatus ?? 'Approved') === 'Approved'
          )
          .map((profile) => ({
            id: profile.userId,
            fullName: profile.fullName,
            email: profile.email,
            phone: profile.phone,
            role: profile.role,
            affiliation: profile.institution || profile.department,
            badgeCode: profile.userId,
            createdAt: profile.createdAt,
          }));
      }
      return DEMO_ACCESS_ROLES.map((role) => DEMO_USERS[role]).filter(
        (user): user is SystemUser & { role: WorkspaceRole } =>
          !deletedDemoUserIds.includes(user.id)
      );
    },
    [deletedDemoUserIds, profileState.profiles]
  );

  const managedProfiles = useMemo(() => {
    const hiddenDemoLifecycleIds = new Set(
      profileState.profiles
        .filter(
          (profile) =>
            profile.isDeleted ||
            profile.isArchived ||
            profile.accountStatus === 'Deleted' ||
            profile.accountStatus === 'Archived'
        )
        .map((profile) => profile.userId)
    );

    const accounts: {
      user: SystemUser;
      status: ProfileAccountStatus;
      createdAt?: string;
      approved?: boolean;
    }[] = isSupabaseConfigured
      ? profileState.profiles
          .filter(
            (profile) =>
              !profile.trashedAt &&
              !profile.isDeleted &&
              !profile.isArchived &&
              profile.accountStatus !== 'Deleted' &&
              profile.accountStatus !== 'Archived'
          )
          .map((profile) => ({
            user: {
              id: profile.userId,
              fullName: profile.fullName,
              email: profile.email,
              phone: profile.phone,
              role: profile.role,
              affiliation: profile.institution || profile.department,
              badgeCode: profile.userId,
            },
            status: profile.accountStatus,
            createdAt: profile.createdAt,
            approved: profile.accountStatus === 'Active',
          }))
      : [
      ...availableDemoUsers
        .filter((user) => !hiddenDemoLifecycleIds.has(user.id))
        .map((user) => ({
        user:
          user.role === 'Organizer'
            ? {
                ...user,
                fullName: organizerProfile.fullName,
                email: organizerProfile.email,
                phone: organizerProfile.phone,
                affiliation: organizerProfile.designation,
              }
            : user,
        status: 'Active' as const,
      })),
      ...registrationRequests
        .filter((request) => !hiddenDemoLifecycleIds.has(request.id))
        .map((request) => ({
        user: {
          id: request.id,
          fullName: request.fullName,
          email: request.email,
          phone: request.phone,
          role:
            request.assignedRole ??
            (request.status === 'Approved' ? request.role : 'Participant'),
          affiliation: request.affiliation,
          badgeCode: request.id,
        },
        status:
          request.status === 'Approved'
            ? ('Active' as const)
            : request.status,
        createdAt: request.registeredAt,
        approved: request.status === 'Approved',
      })),
    ];

    return accounts.map(({ user, status, createdAt, approved }) => {
      const base = createDefaultUserProfile(user, status, createdAt);
      const stored = profileState.profiles.find(
        (profile) => profile.userId === user.id
      );
      const request = registrationRequests.find((item) => item.id === user.id);
      const accountStatus =
        stored?.accountStatus === 'Suspended'
          ? 'Suspended'
          : status;
      const verificationStatus: VerificationStatus =
        stored?.verificationStatus ??
        request?.verificationStatus ??
        ((stored?.verified ?? approved ?? base.verified) ? 'Verified' : 'Pending');
      return {
        ...base,
        ...stored,
        userId: user.id,
        role: isSupabaseConfigured ? user.role : stored?.role ?? user.role,
        requestedRole:
          stored?.requestedRole ?? request?.role ?? base.requestedRole,
        fullName: stored?.fullName ?? user.fullName,
        email: stored?.email ?? user.email,
        phone: stored?.phone ?? user.phone,
        accountStatus,
        verified: verificationStatus === 'Verified',
        verificationStatus,
        lastLoginAt: stored?.lastLoginAt ?? request?.lastLoginAt ?? base.lastLoginAt,
        canManageApprovals:
          stored?.canManageApprovals ??
          ((stored?.role ?? user.role) === 'Super Admin'),
        recommendedAction:
          stored?.recommendedAction ?? request?.recommendedAction ?? null,
        recommendedRole:
          stored?.recommendedRole ?? request?.recommendedRole ?? null,
        recommendedById:
          stored?.recommendedById ?? request?.recommendedById ?? null,
        recommendedByName:
          stored?.recommendedByName ?? request?.recommendedByName ?? null,
        recommendationNotes:
          stored?.recommendationNotes ?? request?.recommendationNotes ?? null,
        recommendedAt:
          stored?.recommendedAt ?? request?.recommendedAt ?? null,
        createdAt: createdAt ?? stored?.createdAt ?? base.createdAt,
      };
    });
  }, [
    availableDemoUsers,
    organizerProfile,
    profileState.profiles,
    registrationRequests,
  ]);

  const handleChangeMode = (nextMode: WorkspaceMode) => {
    if (
      nextMode === 'organizer' &&
      !canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)
    ) {
      return;
    }
    setMode(nextMode);
    setMobileMenuOpen(false);
    setInboxTargetNoticeId(null);
    setActiveRoute('dashboard');
  };

  const handleNavigateProfile = () => {
    setSettingsSection('account');
    setMode((currentMode) =>
      currentMode === 'inbox'
        ? 'inbox'
        : canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)
          ? 'organizer'
          : 'inbox'
    );
    setActiveRoute('profile');
    setMobileMenuOpen(false);
  };

  const handleNavigateSettings = (section: SettingsSection) => {
    setSettingsSection(section);
    setMode((currentMode) =>
      currentMode === 'inbox'
        ? 'inbox'
        : canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)
          ? 'organizer'
          : 'inbox'
    );
    setActiveRoute('settings');
    setMobileMenuOpen(false);
  };

  const handleNavigateProfileManagement = () => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    setMode('organizer');
    setActiveRoute('profiles');
    setMobileMenuOpen(false);
  };

  const persistProfileState = (nextState: ProfileState, failureMessage: string) => {
    if (!isSupabaseConfigured) {
      try {
        saveProfileState(nextState);
      } catch {
        showToast(failureMessage);
        return false;
      }
    }
    setProfileState(nextState);
    return true;
  };

  const getProfileActor = () => {
    if (isSupabaseConfigured) {
      return {
        actorId: cloudUserId ?? registeredUser?.id ?? '',
        actorName: registeredUser?.fullName ?? '',
      };
    }
    const actor =
      activeRole === 'Organizer'
        ? DEMO_USERS.Organizer
        : registeredUser ?? DEMO_USERS[activeRole];
    return {
      actorId: actor.id,
      actorName:
        activeRole === 'Organizer'
          ? organizerProfile.fullName
          : actor.fullName,
    };
  };

  const getCurrentProfileUserId = () =>
    isSupabaseConfigured
      ? cloudUserId ?? ''
      : activeRole === 'Organizer'
        ? DEMO_USERS.Organizer.id
        : registeredUser?.id ?? DEMO_USERS[activeRole].id;

  const handleRefreshCloudProfiles = async (): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Supabase is not configured.';
    }
    try {
      const [
        cloudProfiles,
        roleChangeLogs,
        approvalLogs,
        verificationLogs,
        activityLogs,
        deletionAuditLogs,
        announcementAuditLogs,
        rolePermissions,
      ] = await Promise.all([
        fetchCloudProfiles(),
        fetchCloudRoleChangeLogs(),
        fetchCloudApprovalLogs(),
        fetchCloudVerificationLogs(),
        fetchCloudActivityLogs(),
        fetchCloudDeletionAuditLogs(),
        fetchCloudAnnouncementAuditLogs(),
        fetchCloudRolePermissions(),
      ]);
      setProfileState((previous) => ({
        ...previous,
        profiles: cloudProfiles.map(mapCloudProfile),
        roleChangeLogs,
        approvalLogs,
        verificationLogs,
        activityLogs,
        deletionAuditLogs,
        announcementAuditLogs,
        rolePermissions,
      }));
      setRegistrationRequests(
        cloudProfilesToRegistrationRequests(cloudProfiles)
      );
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const loadCloudAnnouncementsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const [remoteAnnouncements, remoteAuditLogs] = await Promise.all([
        fetchCloudAnnouncements(),
        fetchCloudAnnouncementAuditLogs().catch(() => []),
      ]);
      setAnnouncements(remoteAnnouncements);
      setProfileState((previous) => ({
        ...previous,
        announcementAuditLogs: remoteAuditLogs,
      }));
    } catch (error) {
      console.warn('Could not refresh cloud announcements:', error);
    }
  };

  const loadCloudDeliveriesState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const [logs, history] = await Promise.all([
        fetchCloudDeliveryLogs(),
        fetchCloudRetryHistory(),
      ]);
      setDeliveries(logs);
      setRetryHistory(history);
    } catch (error) {
      console.warn('Could not refresh delivery logs:', error);
    }
  };

  const loadCloudRoomsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const nextRooms = await fetchCloudRooms();
      setRooms(nextRooms);
    } catch (error) {
      console.warn('Could not refresh rooms:', error);
    }
  };

  const loadCloudOperationsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const [contacts, messages, incidents, infoReqs] = await Promise.all([
        fetchActiveOrganizerContacts().catch(() => []),
        fetchOrganizerMessages().catch(() => []),
        fetchIncidentReports().catch(() => []),
        fetchEventInfoRequests().catch(() => []),
      ]);
      setOrganizerContacts(contacts);
      setOrganizerMessages(messages);
      setIncidentReports(incidents);
      setInfoRequests(infoReqs);
    } catch (error) {
      console.warn('Could not refresh operations queue:', error);
    }
  };

  const loadCloudNotificationActionsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const remoteActions = await fetchCloudNotificationActions(cloudUserId);
      const userStates: Record<string, PersonalNotificationState> = {};
      const userEvents: NotificationActionEvent[] = [];
      for (const row of remoteActions) {
        const state = row.state as Partial<PersonalNotificationState>;
        userStates[row.notification_id] = {
          ...createDefaultPersonalNotificationState(),
          ...state,
        };
        if (Array.isArray(row.events)) {
          userEvents.push(
            ...(row.events as NotificationActionEvent[]).filter(
              (event) =>
                event &&
                typeof event.id === 'string' &&
                event.userId === cloudUserId &&
                event.notificationId === row.notification_id
            )
          );
        }
      }
      userEvents.sort((left, right) => {
        const diff = Date.parse(right.occurredAt) - Date.parse(left.occurredAt);
        return Number.isNaN(diff) ? 0 : diff;
      });
      const refreshedStore: NotificationActionStore = {
        byUserId: { [cloudUserId]: userStates },
        events: userEvents.slice(0, 5000),
      };
      notificationActionStoreRef.current = refreshedStore;
      setNotificationActionStore(refreshedStore);
    } catch (error) {
      console.warn('Could not refresh notification actions:', error);
    }
  };

  const loadCloudNotificationPrefsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const prefs = await fetchCloudNotificationPreferences(
        cloudUserId,
        activeProfile.notificationPreferences
      );
      setEnterpriseNotificationPrefs(prefs);
      saveLocalSoundPreferences(cloudUserId, prefs);
    } catch (error) {
      console.warn('Could not refresh notification sound preferences:', error);
    }
  };

  const loadCloudStaffAlertsState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const canLoadStaffAlerts = canAccessOrganizerWorkspace(
        activeRole,
        activeProfile.approvalStatus
      );
      const alerts = await fetchStaffNotificationAlerts(
        cloudUserId,
        canLoadStaffAlerts
      );
      setStaffNotificationAlerts(alerts);
    } catch (error) {
      console.warn('Could not refresh cloud notification alerts:', error);
    }
  };

  const loadCloudRetentionState = async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase || !cloudUserId) return;
    try {
      const [policies, logs] = await Promise.all([
        fetchCloudRetentionPolicies().catch(() => DEFAULT_RETENTION_POLICIES),
        activeRole === 'Super Admin'
          ? fetchCloudRetentionLogs().catch(() => [])
          : Promise.resolve([]),
      ]);
      setRetentionPolicies(policies);
      if (activeRole === 'Super Admin') {
        setRetentionLogs(logs);
      }
    } catch (error) {
      console.warn('Could not refresh retention state:', error);
    }
  };

  const handleUpdateRetentionPolicy = async (
    scope: RetentionScope,
    days: RetentionDaysOption
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can modify Recycle Bin retention policies.';
    }
    const actor = getProfileActor();
    if (isSupabaseConfigured && supabase) {
      try {
        const updated = await rpcSuperAdminUpdateRetentionPolicy(scope, days);
        setRetentionPolicies((prev) =>
          prev.map((p) => (p.scope === scope ? updated : p))
        );
        void loadCloudRetentionState();
        broadcastWorkspaceSync('retention');
        showToast(
          `Retention for ${scope} updated to ${days === null ? 'Never delete' : `${days} days`}.`
        );
        return null;
      } catch (error) {
        return `Could not update retention policy: ${getSupabaseFailureMessage(error)}`;
      }
    }
    const nowIso = new Date().toISOString();
    setRetentionPolicies((prev) =>
      prev.map((p) =>
        p.scope === scope
          ? {
              ...p,
              retentionDays: days,
              updatedBy: actor.actorId,
              updatedByName: actor.actorName,
              updatedAt: nowIso,
            }
          : p
      )
    );
    setRetentionLogs((prev) => [
      {
        id: `ret-log-${Date.now()}`,
        logType: 'policy_updated',
        scope,
        targetId: scope,
        targetLabel: scope,
        itemsPurged: 0,
        retentionDays: days,
        actorId: actor.actorId,
        actorName: actor.actorName,
        details: `Retention updated to ${days === null ? 'Never delete' : `${days} days`}`,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    showToast(
      `Retention for ${scope} updated to ${days === null ? 'Never delete' : `${days} days`}.`
    );
    return null;
  };

  const handleRunRetentionCleanup = async (): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can run Recycle Bin retention cleanup.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        const result = await rpcRunRecycleBinRetentionCleanup('manual');
        await Promise.all([
          handleRefreshCloudProfiles(),
          loadCloudAnnouncementsState(),
          loadCloudStaffAlertsState(),
          loadCloudRetentionState(),
        ]);
        broadcastWorkspaceSync('retention');
        broadcastWorkspaceSync('profiles');
        broadcastWorkspaceSync('announcements');
        broadcastWorkspaceSync('notifications');
        const purged = result?.totalPurged ?? 0;
        showToast(
          purged > 0
            ? `Retention cleanup purged ${purged} expired item(s).`
            : 'Retention cleanup completed. No expired Recycle Bin items found.'
        );
        return null;
      } catch (error) {
        return `Retention cleanup failed: ${getSupabaseFailureMessage(error)}`;
      }
    }
    showToast('Retention cleanup checked locally (no expired demo items).');
    return null;
  };

  const isAlertLockedBySuperAdmin = (alert?: StaffNotificationAlert | null): boolean => {
    if (!alert || activeRole === 'Super Admin') return false;
    if (alert.deletedBySuperAdmin || alert.deletedByRole === 'Super Admin') {
      return true;
    }
    if (alert.announcementId) {
      const linkedAnn = announcements.find((a) => a.id === alert.announcementId);
      if (
        linkedAnn &&
        (linkedAnn.trashedByRole === 'Super Admin' ||
          linkedAnn.senderRole === 'Super Admin')
      ) {
        return true;
      }
    }
    return false;
  };

  const handleUpdateStaffNotificationState = async (
    notificationId: string,
    patch: { isRead?: boolean; isArchived?: boolean; isDeleted?: boolean }
  ): Promise<void> => {
    const targetAlert = staffNotificationAlerts.find(
      (item) => item.id === notificationId
    );
    if (
      patch.isDeleted === false &&
      activeRole !== 'Super Admin' &&
      (targetAlert?.deletedBySuperAdmin ||
        targetAlert?.deletedByRole === 'Super Admin' ||
        (targetAlert?.deletedByRole === 'Organizer' &&
          targetAlert.deletedBy !== activeProfileUserId))
    ) {
      showToast(
        'This notification was globally deleted by staff and cannot be restored.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    setStaffNotificationAlerts((prev) =>
      prev.map((item) => {
        if (item.id !== notificationId) return item;
        return {
          ...item,
          ...(typeof patch.isRead === 'boolean'
            ? { isRead: patch.isRead, readAt: patch.isRead ? nowIso : null }
            : {}),
          ...(typeof patch.isArchived === 'boolean'
            ? {
                isArchived: patch.isArchived,
                archivedAt: patch.isArchived ? nowIso : null,
              }
            : {}),
          ...(typeof patch.isDeleted === 'boolean'
            ? {
                isDeleted: patch.isDeleted,
                deletedAt: patch.isDeleted ? nowIso : null,
                ...(patch.isDeleted
                  ? {
                      isArchived: false,
                      archivedAt: null,
                      deletedBySuperAdmin: activeRole === 'Super Admin',
                      deletedByRole:
                        activeRole === 'Super Admin' ? 'Super Admin' : 'Self',
                    }
                  : {
                      deletedBySuperAdmin: false,
                      deletedByRole: '',
                    }),
              }
            : {}),
        };
      })
    );
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcUpdateMyNotificationState(notificationId, patch);
        broadcastWorkspaceSync('notifications');
        if (typeof patch.isDeleted === 'boolean') {
          broadcastWorkspaceSync('retention');
        }
      } catch (error) {
        showToast(
          `Could not update notification state: ${getSupabaseFailureMessage(error)}`
        );
        void loadCloudStaffAlertsState();
      }
    }
  };

  const handleRestorePersonalNotification = async (
    notificationId: string
  ): Promise<void> => {
    const isCloudAlert = staffNotificationAlerts.some(
      (n) => n.id === notificationId
    );
    if (isCloudAlert) {
      if (canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
        const err = await handleGlobalRestoreNotification(notificationId);
        if (err) showToast(err);
        return;
      }
      await handleUpdateStaffNotificationState(notificationId, {
        isDeleted: false,
        isArchived: false,
      });
      showToast('Notification restored from Recycle Bin.');
      return;
    }
    handleUpdateNotificationAction(
      getCurrentProfileUserId(),
      notificationId,
      { deleted: false, deletedAt: null, archived: false },
      'restored'
    );
    showToast('Notification restored from Recycle Bin.');
  };

  const handleGlobalDeleteNotification = async (
    notificationId: string,
    permanent = false
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg =
        'Only a Super Admin or approved Organizer can delete notifications globally.';
      showToast(msg);
      return msg;
    }

    const targetAlert = staffNotificationAlerts.find(
      (item) => item.id === notificationId
    );
    if (isAlertLockedBySuperAdmin(targetAlert)) {
      const msg =
        'Notifications authored or deleted by a Super Admin cannot be deleted or modified by an Organizer.';
      showToast(msg);
      return msg;
    }

    const linkedAnnouncementId = targetAlert?.announcementId?.trim() || '';
    if (linkedAnnouncementId && activeRole !== 'Super Admin') {
      const linkedAnn = announcements.find((a) => a.id === linkedAnnouncementId);
      if (
        linkedAnn &&
        linkedAnn.senderId &&
        activeProfileUserId &&
        linkedAnn.senderId !== activeProfileUserId
      ) {
        const msg =
          'Organizers can only globally delete notifications from notices they created.';
        showToast(msg);
        return msg;
      }
    }

    const actor = getProfileActor();
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminDeleteNotification(notificationId, permanent);
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not delete notification: ${msg}`);
        return msg;
      }
    }

    const matchesSameBatch = (item: StaffNotificationAlert) => {
      if (item.id === notificationId) return true;
      if (linkedAnnouncementId && item.announcementId === linkedAnnouncementId) {
        return true;
      }
      if (
        targetAlert &&
        !linkedAnnouncementId &&
        !item.announcementId &&
        item.title === targetAlert.title &&
        item.body === targetAlert.body &&
        (item.senderName ?? '') === (targetAlert.senderName ?? '') &&
        item.createdAt.slice(0, 16) === targetAlert.createdAt.slice(0, 16) &&
        !isAlertLockedBySuperAdmin(item)
      ) {
        return true;
      }
      return false;
    };

    if (permanent) {
      setStaffNotificationAlerts((prev) =>
        prev.filter((item) => !matchesSameBatch(item))
      );
      if (linkedAnnouncementId) {
        setAnnouncements((prev) =>
          prev.filter((a) => a.id !== linkedAnnouncementId)
        );
        setDeliveries((prev) =>
          prev.filter((d) => d.announcementId !== linkedAnnouncementId)
        );
        setActivityFeed((prev) =>
          prev.filter((entry) => entry.announcementId !== linkedAnnouncementId)
        );
      }
    } else {
      setStaffNotificationAlerts((prev) =>
        prev.map((item) => {
          if (!matchesSameBatch(item)) return item;
          return {
            ...item,
            isDeleted: true,
            deletedAt: nowIso,
            isArchived: false,
            archivedAt: null,
            deletedBySuperAdmin: activeRole === 'Super Admin',
            deletedByRole: activeRole,
            deletedBy: actor.actorId,
            deletedByName: actor.actorName,
          };
        })
      );
      if (linkedAnnouncementId) {
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === linkedAnnouncementId
              ? {
                  ...a,
                  trashedAt: nowIso,
                  trashedBy: actor.actorName,
                  trashedById: activeProfileUserId || actor.actorId,
                  trashedByRole: activeRole,
                }
              : a
          )
        );
      }
    }

    if (isSupabaseConfigured) {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudDeliveriesState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('retention');
    }

    showToast(
      permanent
        ? 'Notification permanently deleted for all users.'
        : 'Notification deleted globally for all users.'
    );
    return null;
  };

  const handleGlobalRestoreNotification = async (
    notificationId: string
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg =
        'Only a Super Admin or approved Organizer can globally restore notifications.';
      showToast(msg);
      return msg;
    }

    const targetAlert = staffNotificationAlerts.find(
      (item) => item.id === notificationId
    );
    if (isAlertLockedBySuperAdmin(targetAlert)) {
      const msg =
        'Notifications deleted by a Super Admin can only be restored by a Super Admin.';
      showToast(msg);
      return msg;
    }

    const linkedAnnouncementId = targetAlert?.announcementId?.trim() || '';
    const actor = getProfileActor();
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminRestoreNotification(notificationId);
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not restore notification: ${msg}`);
        return msg;
      }
    }

    const matchesSameBatch = (item: StaffNotificationAlert) => {
      if (item.id === notificationId) return true;
      if (linkedAnnouncementId && item.announcementId === linkedAnnouncementId) {
        return true;
      }
      if (
        targetAlert &&
        !linkedAnnouncementId &&
        !item.announcementId &&
        item.title === targetAlert.title &&
        item.body === targetAlert.body &&
        (item.senderName ?? '') === (targetAlert.senderName ?? '') &&
        item.createdAt.slice(0, 16) === targetAlert.createdAt.slice(0, 16) &&
        !isAlertLockedBySuperAdmin(item)
      ) {
        return true;
      }
      return false;
    };

    setStaffNotificationAlerts((prev) =>
      prev.map((item) => {
        if (!matchesSameBatch(item)) return item;
        return {
          ...item,
          isDeleted: false,
          deletedAt: null,
          isArchived: false,
          archivedAt: null,
          deletedBySuperAdmin: false,
          deletedByRole: '',
          deletedBy: null,
          deletedByName: '',
        };
      })
    );

    if (linkedAnnouncementId) {
      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === linkedAnnouncementId
            ? {
                ...a,
                trashedAt: undefined,
                trashedBy: undefined,
                trashedById: undefined,
                trashedByRole: undefined,
                restoredAt: nowIso,
                restoredBy: actor.actorName,
              }
            : a
        )
      );
    }

    if (isSupabaseConfigured) {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('retention');
    }

    showToast('Notification restored for all recipients.');
    return null;
  };

  const handleEmptyNotificationTrash = async (): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg =
        'Only a Super Admin or approved Organizer can empty notification trash.';
      showToast(msg);
      return msg;
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminEmptyNotificationTrash();
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not empty notification trash: ${msg}`);
        return msg;
      }
    }

    const canPurgeAnn = (a: Announcement) =>
      Boolean(a.trashedAt) &&
      (activeRole === 'Super Admin' ||
        (a.trashedByRole !== 'Super Admin' &&
          a.senderRole !== 'Super Admin' &&
          (!a.senderId ||
            !activeProfileUserId ||
            a.senderId === activeProfileUserId)));

    const purgedAnnIds = new Set(
      announcements.filter(canPurgeAnn).map((a) => a.id)
    );
    setAnnouncements((prev) => prev.filter((a) => !canPurgeAnn(a)));
    setStaffNotificationAlerts((prev) =>
      prev.filter((item) => {
        if (item.announcementId && purgedAnnIds.has(item.announcementId)) {
          return false;
        }
        if (!item.isDeleted) return true;
        if (activeRole === 'Super Admin') return false;
        if (isAlertLockedBySuperAdmin(item)) return true;
        return (
          item.deletedBy !== activeProfileUserId &&
          item.userId !== activeProfileUserId
        );
      })
    );
    setDeliveries((prev) =>
      prev.filter((d) => !purgedAnnIds.has(d.announcementId))
    );
    setActivityFeed((prev) =>
      prev.filter((entry) => !purgedAnnIds.has(entry.announcementId))
    );

    if (isSupabaseConfigured) {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudDeliveriesState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('retention');
    }

    showToast(
      activeRole === 'Super Admin'
        ? 'Notification Trash permanently emptied across all users.'
        : 'Your trashed notifications were permanently deleted across all recipients.'
    );
    return null;
  };

  const handleUpdateEnterpriseNotificationPrefs = (
    next: EnterpriseNotificationPreferences
  ) => {
    const normalized = normalizeEnterpriseNotificationPreferences(next);
    setEnterpriseNotificationPrefs(normalized);
    const targetUserId = getCurrentProfileUserId();
    saveLocalSoundPreferences(targetUserId, normalized);

    setProfileState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.userId === targetUserId
          ? {
              ...p,
              notificationPreferences: {
                email: normalized.email,
                push: normalized.push,
                inApp: normalized.inApp,
                securityAlerts: normalized.securityAlerts,
              },
            }
          : p
      ),
    }));

    if (isSupabaseConfigured && cloudUserId) {
      if (soundPrefsSyncTimerRef.current !== null) {
        window.clearTimeout(soundPrefsSyncTimerRef.current);
      }
      const uid = cloudUserId;
      soundPrefsSyncTimerRef.current = window.setTimeout(() => {
        soundPrefsSyncTimerRef.current = null;
        void saveCloudNotificationPreferences(uid, normalized)
          .then(() => {
            broadcastWorkspaceSync('notification_prefs', {
              targetUserId: uid,
            });
          })
          .catch((error: unknown) => {
            if (isSigningOutRef.current) return;
            showToast(
              `Could not sync notification sound preferences: ${getSupabaseFailureMessage(error)}`
            );
          });
      }, 350);
    }
  };

  const handleToggleDnd = () => {
    const nextDnd = !enterpriseNotificationPrefsRef.current.dndEnabled;
    const nextPrefs: EnterpriseNotificationPreferences = {
      ...enterpriseNotificationPrefsRef.current,
      dndEnabled: nextDnd,
    };
    handleUpdateEnterpriseNotificationPrefs(nextPrefs);
    showToast(
      nextDnd
        ? 'Do Not Disturb enabled — alert sounds and popup toasts paused.'
        : 'Do Not Disturb turned off — live notification alerts resumed.'
    );
  };

  const handleTestNotificationToast = (
    eventType: NotificationSoundEventType
  ) => {
    const meta = NOTIFICATION_SOUND_TYPES.find((t) => t.id === eventType);
    const previewToast: EnterpriseNotificationToast = {
      id: `preview-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventType,
      title: `${meta?.label ?? 'Notification'} Preview`,
      message:
        meta?.description ??
        'Live toast preview showing how incoming BAUST CSE Fest alerts appear.',
      priority: eventType === 'high_priority' ? 'Emergency' : 'Normal',
      receivedAt: new Date().toISOString(),
      actionLabel: 'Dismiss',
    };
    setEnterpriseToasts((prev) => [previewToast, ...prev].slice(0, 6));
  };

  const handleSaveUserProfile = (profile: UserProfile) => {
    const currentUserId = getCurrentProfileUserId();
    const isSelf = Boolean(currentUserId) && profile.userId === currentUserId;
    const canEditOtherProfiles = canAccessOrganizerWorkspace(
      activeRole,
      activeProfile.approvalStatus
    );
    if (!isSelf && !canEditOtherProfiles) {
      showToast('You can only edit your own profile.');
      return;
    }
    if (
      !isSelf &&
      profile.role === 'Super Admin' &&
      activeRole !== 'Super Admin'
    ) {
      showToast('Only a Super Admin can edit a Super Admin profile.');
      return;
    }
    if (
      isEmailLikeValue(profile.department) ||
      isEmailLikeValue(profile.institution)
    ) {
      showToast(
        'Department and Institution must be text fields and cannot contain email addresses.'
      );
      return;
    }
    const sanitizedProfile: UserProfile = {
      ...profile,
      department: profile.department.trim(),
      institution: profile.institution.trim(),
    };
    const actor = getProfileActor();
    const event = createProfileAuditEvent(
      sanitizedProfile.userId,
      actor.actorId,
      actor.actorName,
      'profile-updated',
      'Profile information updated'
    );
    const nextState: ProfileState = {
      ...profileState,
      profiles: [
        ...profileState.profiles.filter(
          (existing) => existing.userId !== sanitizedProfile.userId
        ),
        sanitizedProfile,
      ],
      events: [event, ...profileState.events].slice(0, 1000),
    };
    if (!persistProfileState(nextState, 'Could not save your profile. Check browser storage.')) {
      return;
    }
    if (isSupabaseConfigured) {
      void saveCloudProfile(sanitizedProfile)
        .then(() => {
          broadcastWorkspaceSync('profiles');
          broadcastWorkspaceSync('ops');
        })
        .catch((error: unknown) => {
          if (isSigningOutRef.current) return;
          const message = getSupabaseFailureMessage(error);
          showToast(`Could not sync your profile with Supabase: ${message}`);
        });
      if (isSelf) {
        void rpcLogUserActivity(
          'profile_updated',
          'profile',
          'Updated personal profile details'
        );
      }
    }
    if (
      (isSupabaseConfigured && isSelf && ['Organizer', 'Super Admin'].includes(sanitizedProfile.role)) ||
      (!isSupabaseConfigured && sanitizedProfile.userId === DEMO_USERS.Organizer.id)
    ) {
      setOrganizerProfile((current) => ({
        ...current,
        fullName: sanitizedProfile.fullName,
        phone: sanitizedProfile.phone,
        department: sanitizedProfile.department,
        email: sanitizedProfile.email,
      }));
    }
    showToast('Profile information saved.');
  };

  const handleSaveProfileNotifications = (profile: UserProfile) => {
    if (profile.userId !== getCurrentProfileUserId()) {
      showToast('You can only update your own notification preferences.');
      return;
    }
    const actor = getProfileActor();
    const event = createProfileAuditEvent(
      profile.userId,
      actor.actorId,
      actor.actorName,
      'notifications-updated',
      'Notification preferences updated'
    );
    const nextState: ProfileState = {
      ...profileState,
      profiles: [
        ...profileState.profiles.filter(
          (existing) => existing.userId !== profile.userId
        ),
        profile,
      ],
      events: [event, ...profileState.events].slice(0, 1000),
    };
    const mergedEnterprisePrefs: EnterpriseNotificationPreferences = {
      ...enterpriseNotificationPrefsRef.current,
      email: profile.notificationPreferences.email,
      push: profile.notificationPreferences.push,
      inApp: profile.notificationPreferences.inApp,
      securityAlerts: profile.notificationPreferences.securityAlerts,
    };
    setEnterpriseNotificationPrefs(mergedEnterprisePrefs);
    saveLocalSoundPreferences(profile.userId, mergedEnterprisePrefs);

    if (persistProfileState(nextState, 'Could not save notification preferences. Check browser storage.')) {
      if (isSupabaseConfigured) {
        void saveCloudProfile(profile).catch((error: unknown) => {
          if (isSigningOutRef.current) return;
          const message = getSupabaseFailureMessage(error);
          showToast(
            `Could not sync notification preferences with Supabase: ${message}`
          );
        });
        void saveCloudNotificationPreferences(
          profile.userId,
          mergedEnterprisePrefs
        ).catch(() => {});
        void rpcLogUserActivity(
          'notifications_updated',
          'notifications',
          'Updated notification preferences'
        );
      }
      showToast('Notification preferences saved.');
    }
  };

  const handleSetProfileVerification = async (userId: string, verified: boolean) => {
    const canVerify = canAccessOrganizerWorkspace(
      activeRole,
      activeProfile.approvalStatus
    );
    if (!canVerify) return;
    const profile = managedProfiles.find((item) => item.userId === userId);
    if (
      !profile ||
      profile.verified === verified ||
      (profile.role === 'Super Admin' && activeRole !== 'Super Admin')
    ) return;
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('admin_update_profile_flags', {
        target_user_id: userId,
        new_account_status: null,
        new_verified: verified,
      });
      if (error) {
        showToast(`Could not update verification in Supabase: ${error.message}`);
        return;
      }
    }
    const actor = getProfileActor();
    const event = createProfileAuditEvent(
      userId,
      actor.actorId,
      actor.actorName,
      verified ? 'profile-verified' : 'profile-unverified',
      verified ? 'Profile verified' : 'Profile verification removed'
    );
    const nextProfile = { ...profile, verified };
    const nextState: ProfileState = {
      ...profileState,
      profiles: [
        ...profileState.profiles.filter((item) => item.userId !== userId),
        nextProfile,
      ],
      events: [event, ...profileState.events].slice(0, 1000),
    };
    if (persistProfileState(nextState, 'Could not update profile verification. Check browser storage.')) {
      if (isSupabaseConfigured) broadcastWorkspaceSync('profiles');
      showToast(verified ? 'Profile verified.' : 'Profile verification removed.');
    }
  };

  const handleSetProfileStatus = async (
    userId: string,
    status: ProfileAccountStatus
  ) => {
    if (activeRole !== 'Organizer' && activeRole !== 'Super Admin') return;
    const profile = managedProfiles.find((item) => item.userId === userId);
    if (
      !profile ||
      userId === getCurrentProfileUserId() ||
      profile.role === 'Super Admin' ||
      (profile.role === 'Organizer' && activeRole !== 'Super Admin') ||
      (status !== 'Suspended' && status !== 'Active')
    ) return;
    const request = registrationRequests.find((item) => item.id === userId);
    if (
      status === 'Active' &&
      request &&
      request.status !== 'Approved'
    ) {
      showToast('Only approved accounts can be reactivated.');
      return;
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('admin_update_profile_flags', {
        target_user_id: userId,
        new_account_status: status,
        new_verified: null,
      });
      if (error) {
        showToast(`Could not update account status in Supabase: ${error.message}`);
        return;
      }
    }
    const actor = getProfileActor();
    const event = createProfileAuditEvent(
      userId,
      actor.actorId,
      actor.actorName,
      status === 'Suspended' ? 'account-suspended' : 'account-reactivated',
      status === 'Suspended' ? 'Account suspended' : 'Account reactivated'
    );
    const nextProfile = { ...profile, accountStatus: status };
    const nextState: ProfileState = {
      ...profileState,
      profiles: [
        ...profileState.profiles.filter((item) => item.userId !== userId),
        nextProfile,
      ],
      events: [event, ...profileState.events].slice(0, 1000),
    };
    if (persistProfileState(nextState, 'Could not update account status. Check browser storage.')) {
      if (isSupabaseConfigured) broadcastWorkspaceSync('profiles');
      showToast(status === 'Suspended' ? 'Account suspended.' : 'Account reactivated.');
    }
  };

  const handlePromoteUserToOrganizer = async (
    userId: string
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin' || !isSupabaseConfigured || !supabase) {
      return 'Only a signed-in Super Admin can promote users to Organizer.';
    }
    const profile = managedProfiles.find((item) => item.userId === userId);
    if (
      !profile ||
      profile.accountStatus !== 'Active' ||
      profile.role === 'Super Admin' ||
      userId === cloudUserId
    ) {
      return 'Only another active account that is not a Super Admin can be promoted.';
    }

    try {
      await rpcSuperAdminPromoteToOrganizer(userId);
    } catch (error) {
      return `Could not promote the user in Supabase: ${getSupabaseFailureMessage(error)}`;
    }

    const promotedProfile = {
      ...profile,
      role: 'Organizer' as const,
      assignedRole: 'Organizer' as const,
      approvalStatus: 'Approved' as const,
      verified: true,
      verificationStatus: 'Verified' as const,
    };
    setProfileState((previous) => ({
      ...previous,
      profiles: previous.profiles.map((item) =>
        item.userId === userId ? promotedProfile : item
      ),
    }));

    try {
      const cloudProfiles = await fetchCloudProfiles();
      setProfileState((previous) => ({
        ...previous,
        profiles: cloudProfiles.map(mapCloudProfile),
      }));
      setRegistrationRequests(
        cloudProfilesToRegistrationRequests(cloudProfiles)
      );
      broadcastWorkspaceSync('role_promoted', { targetUserId: userId });
      broadcastWorkspaceSync('ops');
    } catch (error) {
      const message = getSupabaseFailureMessage(error);
      showToast(
        `User promoted to Organizer, but the directory refresh failed: ${message}`
      );
      return null;
    }
    showToast(`${profile.fullName} was promoted to Organizer.`);
    return null;
  };

  const verifyAccountPassword = async (
    userId: string,
    password: string,
    registration?: RegistrationRequest
  ) => {
    const storedCredential = profileState.credentials[userId];
    if (storedCredential) {
      return verifyRegistrationPassword(
        password,
        storedCredential.salt,
        storedCredential.hash
      );
    }
    if (registration) {
      return verifyRegistrationPassword(
        password,
        registration.passwordSalt,
        registration.passwordHash
      );
    }
    if (userId === DEMO_USERS.Organizer.id && organizerPassword !== null) {
      return password === organizerPassword;
    }
    return password === DEMO_PASSWORD;
  };

  const handleChangeUserPassword = async (
    userId: string,
    currentPassword: string,
    newPassword: string
  ) => {
    if (userId !== getCurrentProfileUserId()) {
      showToast('You can only change your own password.');
      return false;
    }
    if (isSupabaseConfigured && supabase && registeredUser) {
      try {
        const { error: verifyError } = await supabase.auth.signInWithPassword({
          email: registeredUser.email,
          password: currentPassword,
        });
        if (verifyError) return false;
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (error) {
          showToast(`Could not update your password: ${error.message}`);
          return false;
        }
        const actor = getProfileActor();
        const event = createProfileAuditEvent(
          userId,
          actor.actorId,
          actor.actorName,
          'password-changed',
          'Account password changed'
        );
        persistProfileState(
          { ...profileState, events: [event, ...profileState.events].slice(0, 1000) },
          'Password updated, but local activity history could not be saved.'
        );
        showToast('Password updated.');
        return true;
      } catch {
        showToast('Could not securely update your Supabase password.');
        return false;
      }
    }
    const request = registrationRequests.find((item) => item.id === userId);
    try {
      if (!(await verifyAccountPassword(userId, currentPassword, request))) {
        return false;
      }
      const credential = await hashRegistrationPassword(newPassword);
      const actor = getProfileActor();
      const event = createProfileAuditEvent(
        userId,
        actor.actorId,
        actor.actorName,
        'password-changed',
        'Account password changed'
      );
      const nextState: ProfileState = {
        ...profileState,
        credentials: {
          ...profileState.credentials,
          [userId]: { salt: credential.salt, hash: credential.hash },
        },
        passwordResetRequired: profileState.passwordResetRequired.filter(
          (id) => id !== userId
        ),
        events: [event, ...profileState.events].slice(0, 1000),
      };
      if (!persistProfileState(nextState, 'Could not save your password. Check browser storage.')) {
        return false;
      }
      if (request) {
        const updatedRequests = registrationRequests.map((item) =>
          item.id === userId
            ? {
                ...item,
                passwordSalt: credential.salt,
                passwordHash: credential.hash,
              }
            : item
        );
        try {
          saveRegistrationRequests(updatedRequests);
          setRegistrationRequests(updatedRequests);
        } catch {
          showToast('Password saved, but the registration record could not be synchronized.');
        }
      }
      if (userId === DEMO_USERS.Organizer.id) {
        setOrganizerPassword(newPassword);
      }
      showToast('Password updated.');
      return true;
    } catch {
      showToast('Secure password update is unavailable in this browser.');
      return false;
    }
  };

  const handleResetUserPassword = async (userId: string) => {
    if (activeRole !== 'Organizer' && activeRole !== 'Super Admin') return null;
    const target = managedProfiles.find((profile) => profile.userId === userId);
    if (
      !target ||
      target.userId === getCurrentProfileUserId() ||
      (target.role === 'Super Admin' && activeRole !== 'Super Admin')
    ) {
      return null;
    }
    try {
      const isCloudAuth = Boolean(isSupabaseConfigured && supabase);
      let temporaryPassword: string;
      let credential: Awaited<ReturnType<typeof hashRegistrationPassword>> | null =
        null;
      if (isCloudAuth && supabase) {
        const { data, error } = await supabase.functions.invoke<{
          temporaryPassword?: string;
          error?: string;
        }>('admin-reset-user-password', {
          body: { userId },
        });
        if (error) {
          const detail = await extractFunctionsInvokeError(error);
          showToast(`Could not reset the Supabase password: ${detail}`);
          return null;
        }
        if (!data || typeof data.temporaryPassword !== 'string') {
          showToast(data?.error ?? 'Supabase did not return a temporary password.');
          return null;
        }
        temporaryPassword = data.temporaryPassword;
      } else {
        const randomBytes = window.crypto.getRandomValues(new Uint8Array(8));
        temporaryPassword = `BAUST-${Array.from(randomBytes, (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join('')}`;
        credential = await hashRegistrationPassword(temporaryPassword);
      }

      const actor = getProfileActor();
      const event = createProfileAuditEvent(
        userId,
        actor.actorId,
        actor.actorName,
        'password-reset',
        'Administrator reset the account password'
      );
      const nextState: ProfileState = {
        ...profileState,
        credentials: credential
          ? {
              ...profileState.credentials,
              [userId]: { salt: credential.salt, hash: credential.hash },
            }
          : profileState.credentials,
        passwordResetRequired: credential
          ? [...new Set([...profileState.passwordResetRequired, userId])]
          : profileState.passwordResetRequired,
        events: [event, ...profileState.events].slice(0, 1000),
      };
          const activitySaved = persistProfileState(
            nextState,
            isCloudAuth
              ? 'Password was reset in Supabase, but local activity history could not be saved.'
              : 'Could not reset the password. Check browser storage.'
          );
          if (!activitySaved && !isCloudAuth) return null;
          showToast(
            isCloudAuth
              ? `Temporary password set in Supabase Auth for ${target.fullName}.`
              : `Temporary password created for ${target.fullName}.`
          );
      return temporaryPassword;
    } catch (error) {
          showToast(`Could not reset the password: ${getSupabaseFailureMessage(error)}`);
      return null;
    }
  };

  const handleSaveOrganizerProfile = (profile: OrganizerProfile) => {
    if (isEmailLikeValue(profile.department)) {
      showToast('Department must be a text field and cannot contain an email address.');
      return;
    }
    const sanitizedDepartment = profile.department.trim();
    setOrganizerProfile({ ...profile, department: sanitizedDepartment });
    const currentId = getCurrentProfileUserId();
    const storedProfile =
      managedProfiles.find((item) => item.userId === currentId) ??
      (isSupabaseConfigured
        ? null
        : createDefaultUserProfile(DEMO_USERS.Organizer));
    if (!storedProfile) {
      showToast('Your user profile is not loaded yet.');
      return;
    }
    handleSaveUserProfile({
      ...storedProfile,
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      department: sanitizedDepartment,
      accountStatus: profile.accountStatus === 'Inactive' ? 'Suspended' : 'Active',
    });
  };

  const handlePasswordUpdated = (
    currentPassword: string,
    newPassword: string
  ) =>
    handleChangeUserPassword(
      getCurrentProfileUserId(),
      currentPassword,
      newPassword
    );

  const handleRequestPasswordReset = async (
    email: string
  ): Promise<string | null> => {
    if (!supabase) {
      return 'Supabase authentication is not configured. Contact the system administrator.';
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      return error ? error.message : null;
    } catch (error) {
      return `Could not send the password reset email: ${getSupabaseFailureMessage(error)}`;
    }
  };

  const handleCompletePasswordReset = async (
    password: string
  ): Promise<string | null> => {
    if (!supabase) {
      return 'Supabase authentication is not configured. Contact the system administrator.';
    }
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) return sessionError.message;
      if (!data.session || !passwordRecoveryRef.current) {
        return 'This password reset link is invalid or expired. Request a new link and try again.';
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return error.message;

      passwordRecoveryRef.current = false;
      setPasswordRecoveryMode(false);
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        showToast(
          'Password updated. Sign out manually before signing in with the new password.'
        );
      } else {
        showToast('Password updated. Sign in with your new password.');
      }
      return null;
    } catch (error) {
      return `Could not update the password: ${getSupabaseFailureMessage(error)}`;
    }
  };

  const handleCredentialSignIn = async (
    identifier: string,
    password: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Supabase authentication is not configured. Contact the system administrator.';
    }
    if (!identifier.includes('@')) {
      return 'Sign in with the email address linked to your Supabase account.';
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: identifier.trim().toLowerCase(),
      password,
    });
    if (error) return error.message;
    if (!data.user) return 'Supabase did not return an authenticated user.';
    passwordRecoveryRef.current = false;
    setPasswordRecoveryMode(false);
    return activateSupabaseUser(data.user.id, data.user.email ?? identifier);
  };

  const handleRegisterUser = async (
    input: RegistrationInput
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Supabase authentication is not configured. Contact the system administrator.';
    }
    const cleanDepartment = input.department.trim();
    const cleanInstitution = input.institution.trim();
    if (isEmailLikeValue(cleanDepartment)) {
      return 'Department must be a plain-text field and cannot contain an email address.';
    }
    if (isEmailLikeValue(cleanInstitution)) {
      return 'Institution must be a plain-text field and cannot contain an email address.';
    }
    clearUserScopedStorageCaches();
    const normalizedEmail = input.email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
          phone: input.phone.trim(),
          requested_role: input.role,
          department: cleanDepartment,
          institution: cleanInstitution,
        },
      },
    });
    if (error) return error.message;

    if (data.session && data.user) {
      return activateSupabaseUser(
        data.user.id,
        data.user.email ?? normalizedEmail
      );
    }

    if (data.user) {
      const { data: signInData } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: input.password,
      });
      if (signInData.session && signInData.user) {
        return activateSupabaseUser(
          signInData.user.id,
          signInData.user.email ?? normalizedEmail
        );
      }
    }

    showToast('Account created. You can sign in now with your credentials.');
    return null;
  };

  const handleUpdateRegistrationStatus = async (
    requestId: string,
    status: 'Approved' | 'Rejected',
    options?: {
      assignedRole?: WorkspaceRole;
      approvalNotes?: string;
      markVerified?: boolean;
    }
  ) => {
    const canApproveDirectly =
      activeRole === 'Super Admin' ||
      (activeRole === 'Organizer' && Boolean(activeProfile.canManageApprovals));
    if (!canApproveDirectly) {
      showToast(
        'Only Super Admins or Organizers with delegated approval permission can change approval status.'
      );
      return;
    }
    if (requestId === activeProfileUserId) {
      showToast('You cannot approve, reject, or assign roles to your own account.');
      return;
    }
    const requestedAssignedRole = options?.assignedRole;
    if (
      requestedAssignedRole &&
      ['Organizer', 'Super Admin'].includes(requestedAssignedRole) &&
      activeRole !== 'Super Admin'
    ) {
      showToast('Only a Super Admin can assign Organizer or Super Admin roles.');
      return;
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcReviewUserRegistration(
          requestId,
          status === 'Approved',
          requestedAssignedRole ?? null,
          options?.approvalNotes ?? '',
          Boolean(options?.markVerified)
        );
      } catch (error) {
        showToast(
          `Could not update registration in Supabase: ${getSupabaseFailureMessage(error)}`
        );
        return;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (requestedAssignedRole === 'Organizer' || requestedAssignedRole === 'Super Admin') {
        broadcastWorkspaceSync('role_promoted', { targetUserId: requestId });
      }
      if (refreshError) {
        showToast(
          `Registration updated, but profiles could not refresh: ${refreshError}`
        );
        return;
      }
      showToast(
        status === 'Approved'
          ? 'User approved in Supabase and can now sign in.'
          : 'Registration rejected in Supabase.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const targetReq = registrationRequests.find((r) => r.id === requestId);
    if (
      !targetReq ||
      targetReq.trashedAt ||
      (targetReq.status !== 'Pending Approval' &&
        !(status === 'Approved' && targetReq.status === 'Rejected'))
    ) {
      return;
    }
    const finalAssignedRole: WorkspaceRole =
      status === 'Approved'
        ? requestedAssignedRole ?? targetReq.role
        : 'Participant';
    const nextVerification: VerificationStatus =
      status === 'Approved' && options?.markVerified
        ? 'Verified'
        : targetReq.verificationStatus ?? 'Pending';

    const updatedRequests = registrationRequests.map((request) =>
      request.id === requestId
        ? {
            ...request,
            status,
            assignedRole: finalAssignedRole,
            verificationStatus: nextVerification,
            reviewedAt: nowIso,
          }
        : request
    );
    try {
      saveRegistrationRequests(updatedRequests);
    } catch {
      showToast('Could not save the approval decision. Check browser storage.');
      return;
    }
    setRegistrationRequests(updatedRequests);

    const existingProfile =
      managedProfiles.find((p) => p.userId === requestId) ??
      createDefaultUserProfile({
        id: targetReq.id,
        fullName: targetReq.fullName,
        email: targetReq.email,
        phone: targetReq.phone,
        role: finalAssignedRole,
        affiliation: targetReq.affiliation,
        badgeCode: targetReq.id,
      });
    const prevRole = existingProfile.role;
    const nextProfile: UserProfile = {
      ...existingProfile,
      role: finalAssignedRole,
      requestedRole: targetReq.role,
      accountStatus: status === 'Approved' ? 'Active' : 'Rejected',
      verificationStatus: nextVerification,
      verified: nextVerification === 'Verified',
    };
    const approvalEntry: ApprovalLog = {
      id: `app-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: requestId,
      userEmail: targetReq.email,
      userName: targetReq.fullName,
      action: status === 'Approved' ? 'approved' : 'rejected',
      requestedRole: targetReq.role,
      assignedRole: finalAssignedRole,
      previousStatus: targetReq.status,
      newStatus: status === 'Approved' ? 'Active' : 'Rejected',
      actorId: actor.actorId,
      actorName: actor.actorName,
      createdAt: nowIso,
      approvalNotes: options?.approvalNotes ?? '',
    };
    const roleLogEntry: RoleChangeLog[] =
      prevRole !== finalAssignedRole
        ? [
            {
              id: `role-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              userId: requestId,
              userEmail: targetReq.email,
              userName: targetReq.fullName,
              previousRole: prevRole,
              newRole: finalAssignedRole,
              changedById: actor.actorId,
              changedByName: actor.actorName,
              changedAt: nowIso,
              notes: options?.approvalNotes || `Assigned on registration ${status.toLowerCase()}`,
            },
          ]
        : [];
    persistProfileState(
      {
        ...profileState,
        profiles: [
          ...profileState.profiles.filter((p) => p.userId !== requestId),
          nextProfile,
        ],
        approvalLogs: [approvalEntry, ...(profileState.approvalLogs ?? [])].slice(0, 500),
        roleChangeLogs: [
          ...roleLogEntry,
          ...(profileState.roleChangeLogs ?? []),
        ].slice(0, 500),
      },
      'Approval decision saved, but audit logs could not be written locally.'
    );
    showToast(
      status === 'Approved'
        ? `${targetReq.fullName} approved as ${finalAssignedRole}.`
        : `${targetReq.fullName} rejected.`
    );
  };

  const handleBulkUpdateRegistrationStatus = async (
    requestIds: string[],
    status: 'Approved' | 'Rejected',
    notes = ''
  ): Promise<string | null> => {
    const canApproveDirectly =
      activeRole === 'Super Admin' ||
      (activeRole === 'Organizer' && Boolean(activeProfile.canManageApprovals));
    if (!canApproveDirectly || requestIds.length === 0) {
      return 'You do not have permission to change approval statuses.';
    }
    const filteredIds = requestIds.filter((id) => id !== activeProfileUserId);
    if (filteredIds.length === 0) {
      return 'Self-approval is not permitted.';
    }
    if (isSupabaseConfigured && supabase) {
      let succeeded = 0;
      let firstError: string | null = null;
      for (const id of filteredIds) {
        try {
          await rpcReviewUserRegistration(
            id,
            status === 'Approved',
            null,
            notes,
            status === 'Approved'
          );
          succeeded += 1;
        } catch (error) {
          if (!firstError) firstError = getSupabaseFailureMessage(error);
        }
      }
      const refreshError = await handleRefreshCloudProfiles();
      if (firstError) {
        const msg = `Processed ${succeeded}/${filteredIds.length} requests. Error: ${firstError}`;
        showToast(msg);
        return msg;
      }
      if (refreshError) {
        showToast(
          `Updated ${succeeded} requests, but directory refresh failed: ${refreshError}`
        );
        return null;
      }
      showToast(
        `${succeeded} registration${succeeded === 1 ? '' : 's'} ${
          status === 'Approved' ? 'approved' : 'rejected'
        } in Supabase.`
      );
      return null;
    }
    for (const id of filteredIds) {
      await handleUpdateRegistrationStatus(id, status, {
        approvalNotes: notes,
        markVerified: status === 'Approved',
      });
    }
    return null;
  };

  const handleAssignUserRole = async (
    userId: string,
    newRole: WorkspaceRole,
    notes = ''
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only Super Admins can assign or change user roles.';
    }
    if (userId === activeProfileUserId) {
      return 'Users cannot change or promote their own role.';
    }
    const target = managedProfiles.find((p) => p.userId === userId);
    if (!target) return 'Target user not found.';

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminAssignRole(userId, newRole, notes);
      } catch (error) {
        return `Could not assign role: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      if (newRole === 'Organizer' || newRole === 'Super Admin') {
        broadcastWorkspaceSync('role_promoted', { targetUserId: userId });
        broadcastWorkspaceSync('ops');
      } else {
        broadcastWorkspaceSync('profiles');
      }
      if (refreshError) {
        showToast(`Role assigned, but directory refresh failed: ${refreshError}`);
      } else {
        showToast(`${target.fullName} is now ${newRole}.`);
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const updatedProfile: UserProfile = {
      ...target,
      role: newRole,
      canManageApprovals:
        newRole === 'Super Admin' ? true : target.canManageApprovals ?? false,
    };
    const roleLog: RoleChangeLog = {
      id: `role-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      userEmail: target.email,
      userName: target.fullName,
      previousRole: target.role,
      newRole,
      changedById: actor.actorId,
      changedByName: actor.actorName,
      changedAt: nowIso,
      notes,
    };
    const updatedRequests = registrationRequests.map((r) =>
      r.id === userId ? { ...r, assignedRole: newRole } : r
    );
    saveRegistrationRequests(updatedRequests);
    setRegistrationRequests(updatedRequests);
    persistProfileState(
      {
        ...profileState,
        profiles: [
          ...profileState.profiles.filter((p) => p.userId !== userId),
          updatedProfile,
        ],
        roleChangeLogs: [roleLog, ...(profileState.roleChangeLogs ?? [])].slice(
          0,
          500
        ),
      },
      'Could not save role change locally.'
    );
    showToast(`${target.fullName} role updated to ${newRole}.`);
    return null;
  };

  const handleBulkAssignUserRoles = async (
    userIds: string[],
    newRole: WorkspaceRole,
    notes = ''
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only Super Admins can bulk assign user roles.';
    }
    const eligibleIds = userIds.filter((id) => id !== activeProfileUserId);
    if (eligibleIds.length === 0) {
      return 'Select at least one other user (self role modification is blocked).';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        const count = await rpcSuperAdminBulkAssignRoles(
          eligibleIds,
          newRole,
          notes
        );
        const refreshError = await handleRefreshCloudProfiles();
        broadcastWorkspaceSync(
          newRole === 'Organizer' || newRole === 'Super Admin'
            ? 'role_promoted'
            : 'profiles'
        );
        if (refreshError) {
          showToast(
            `Updated ${count} roles, but refresh failed: ${refreshError}`
          );
        } else {
          showToast(`Assigned ${newRole} to ${count} user(s).`);
        }
        return null;
      } catch (error) {
        return `Bulk role assignment failed: ${getSupabaseFailureMessage(error)}`;
      }
    }
    for (const id of eligibleIds) {
      await handleAssignUserRole(id, newRole, notes);
    }
    return null;
  };

  const handleUpdateVerificationStatus = async (
    userId: string,
    newStatus: VerificationStatus,
    notes = ''
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return 'Only approved Organizers or Super Admins can verify user information.';
    }
    if (userId === activeProfileUserId) {
      return 'You cannot change your own verification status.';
    }
    const target = managedProfiles.find((p) => p.userId === userId);
    if (!target) return 'User not found.';
    if (target.role === 'Super Admin' && activeRole !== 'Super Admin') {
      return 'Only a Super Admin can modify another Super Admin verification state.';
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcStaffUpdateVerification(userId, newStatus, notes);
      } catch (error) {
        return `Verification update failed: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (refreshError) {
        showToast(
          `Verification saved, but refresh failed: ${refreshError}`
        );
      } else {
        showToast(`${target.fullName} verification set to ${newStatus}.`);
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const prevStatus: VerificationStatus = target.verificationStatus ?? 'Pending';
    const updatedProfile: UserProfile = {
      ...target,
      verificationStatus: newStatus,
      verified: newStatus === 'Verified',
    };
    const vLog: VerificationLog = {
      id: `ver-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      userEmail: target.email,
      userName: target.fullName,
      previousStatus: prevStatus,
      newStatus,
      verifiedById: actor.actorId,
      verifiedByName: actor.actorName,
      verifiedAt: nowIso,
      verificationNotes: notes,
    };
    const updatedRequests = registrationRequests.map((r) =>
      r.id === userId ? { ...r, verificationStatus: newStatus } : r
    );
    saveRegistrationRequests(updatedRequests);
    setRegistrationRequests(updatedRequests);
    persistProfileState(
      {
        ...profileState,
        profiles: [
          ...profileState.profiles.filter((p) => p.userId !== userId),
          updatedProfile,
        ],
        verificationLogs: [
          vLog,
          ...(profileState.verificationLogs ?? []),
        ].slice(0, 500),
      },
      'Could not save verification update locally.'
    );
    showToast(`${target.fullName} marked ${newStatus}.`);
    return null;
  };

  const handleBulkVerifyUsers = async (
    userIds: string[],
    newStatus: VerificationStatus,
    notes = ''
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return 'Only staff can bulk verify users.';
    }
    const eligibleIds = userIds.filter((id) => id !== activeProfileUserId);
    if (eligibleIds.length === 0) {
      return 'Select at least one other user.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        const count = await rpcStaffBulkVerifyUsers(
          eligibleIds,
          newStatus,
          notes
        );
        const refreshError = await handleRefreshCloudProfiles();
        broadcastWorkspaceSync('profiles');
        if (refreshError) {
          showToast(
            `Verified ${count} users, but refresh failed: ${refreshError}`
          );
        } else {
          showToast(`Updated verification (${newStatus}) for ${count} user(s).`);
        }
        return null;
      } catch (error) {
        return `Bulk verification failed: ${getSupabaseFailureMessage(error)}`;
      }
    }
    for (const id of eligibleIds) {
      await handleUpdateVerificationStatus(id, newStatus, notes);
    }
    return null;
  };

  const handleRecommendRegistration = async (
    requestId: string,
    recommendation: 'Approve' | 'Reject',
    suggestedRole?: RegistrableRole,
    notes = ''
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return 'Only Organizers or Super Admins can submit recommendations.';
    }
    if (requestId === activeProfileUserId) {
      return 'You cannot recommend your own registration.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcRecommendRegistration(
          requestId,
          recommendation,
          suggestedRole ?? null,
          notes
        );
      } catch (error) {
        return `Could not save recommendation: ${getSupabaseFailureMessage(error)}`;
      }
      await handleRefreshCloudProfiles();
      showToast(`Recommendation (${recommendation}) saved.`);
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const req = registrationRequests.find((r) => r.id === requestId);
    if (!req) return 'Registration request not found.';
    const finalSuggestedRole = suggestedRole ?? req.role;
    const updatedRequests = registrationRequests.map((item) =>
      item.id === requestId
        ? {
            ...item,
            recommendedAction: recommendation,
            recommendedRole: finalSuggestedRole,
            recommendedById: actor.actorId,
            recommendedByName: actor.actorName,
            recommendationNotes: notes,
            recommendedAt: nowIso,
          }
        : item
    );
    saveRegistrationRequests(updatedRequests);
    setRegistrationRequests(updatedRequests);

    const existing = managedProfiles.find((p) => p.userId === requestId);
    const appLog: ApprovalLog = {
      id: `app-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: requestId,
      userEmail: req.email,
      userName: req.fullName,
      action: 'recommended',
      requestedRole: req.role,
      assignedRole: finalSuggestedRole,
      previousStatus: req.status,
      newStatus: `Recommended ${recommendation}`,
      actorId: actor.actorId,
      actorName: actor.actorName,
      createdAt: nowIso,
      approvalNotes: notes,
    };
    persistProfileState(
      {
        ...profileState,
        profiles: existing
          ? [
              ...profileState.profiles.filter((p) => p.userId !== requestId),
              {
                ...existing,
                recommendedAction: recommendation,
                recommendedRole: finalSuggestedRole,
                recommendedById: actor.actorId,
                recommendedByName: actor.actorName,
                recommendationNotes: notes,
                recommendedAt: nowIso,
              },
            ]
          : profileState.profiles,
        approvalLogs: [appLog, ...(profileState.approvalLogs ?? [])].slice(
          0,
          500
        ),
      },
      'Could not save recommendation audit log.'
    );
    showToast(`Recommendation (${recommendation}) recorded for ${req.fullName}.`);
    return null;
  };

  const handleSetOrganizerPermission = async (
    userId: string,
    granted: boolean,
    notes = ''
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only Super Admins can grant or revoke Organizer approval permissions.';
    }
    if (userId === activeProfileUserId) {
      return 'You cannot change your own permissions.';
    }
    const target = managedProfiles.find((p) => p.userId === userId);
    if (!target || target.role !== 'Organizer') {
      return 'Approval delegation applies only to Organizer accounts.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminSetOrganizerPermission(userId, granted, notes);
      } catch (error) {
        return `Could not update permission: ${getSupabaseFailureMessage(error)}`;
      }
      await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      showToast(
        granted
          ? `Granted direct approval permission to ${target.fullName}.`
          : `Revoked direct approval permission from ${target.fullName}.`
      );
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const appLog: ApprovalLog = {
      id: `app-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      userEmail: target.email,
      userName: target.fullName,
      action: granted ? 'permission_granted' : 'permission_revoked',
      requestedRole: target.requestedRole ?? target.role,
      assignedRole: target.role,
      previousStatus: String(Boolean(target.canManageApprovals)),
      newStatus: String(granted),
      actorId: actor.actorId,
      actorName: actor.actorName,
      createdAt: nowIso,
      approvalNotes: notes,
    };
    persistProfileState(
      {
        ...profileState,
        profiles: [
          ...profileState.profiles.filter((p) => p.userId !== userId),
          { ...target, canManageApprovals: granted },
        ],
        approvalLogs: [appLog, ...(profileState.approvalLogs ?? [])].slice(
          0,
          500
        ),
      },
      'Could not save permission update locally.'
    );
    showToast(
      granted
        ? `Granted direct approval permission to ${target.fullName}.`
        : `Revoked direct approval permission from ${target.fullName}.`
    );
    return null;
  };

  const handleBulkSetProfileStatus = async (
    userIds: string[],
    status: 'Active' | 'Suspended'
  ) => {
    if (!canAccessOrganizerWorkspace(activeRole) || userIds.length === 0) {
      return;
    }
    for (const id of userIds) {
      await handleSetProfileStatus(id, status);
    }
  };

  const handleSendPasswordResetEmail = async (
    email: string
  ): Promise<string | null> => {
    const error = await handleRequestPasswordReset(email);
    if (!error) {
      showToast(`Password reset email sent to ${email}.`);
    }
    return error;
  };

  const handleTrashRejectedUser = async (
    userId: string
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can move rejected accounts to Trash.';
    }
    const request = registrationRequests.find((item) => item.id === userId);
    if (!request || request.status !== 'Rejected' || request.trashedAt) {
      return 'Only a rejected account can be moved to Trash.';
    }

    const trashedAt = new Date().toISOString();
    if (!isSupabaseConfigured || !supabase) {
      const updatedRequests = registrationRequests.map((item) =>
        item.id === userId ? { ...item, trashedAt } : item
      );
      try {
        saveRegistrationRequests(updatedRequests);
      } catch {
        return 'Could not save Trash update. Check browser storage.';
      }
      setRegistrationRequests(updatedRequests);
      showToast(`${request.fullName} moved to Trash.`);
      return null;
    }

    try {
      const { error } = await supabase.rpc(
        'super_admin_trash_rejected_user',
        { target_user_id: userId }
      );
      if (error) return `Could not move the account to Trash: ${error.message}`;
      setRegistrationRequests((previous) =>
        previous.map((item) =>
          item.id === userId ? { ...item, trashedAt } : item
        )
      );
      setProfileState((previous) => ({
        ...previous,
        profiles: previous.profiles.map((profile) =>
          profile.userId === userId ? { ...profile, trashedAt } : profile
        ),
      }));
      const profiles = await fetchCloudProfiles();
      setProfileState((previous) => ({
        ...previous,
        profiles: profiles.map(mapCloudProfile),
      }));
      setRegistrationRequests(cloudProfilesToRegistrationRequests(profiles));
      showToast(`${request.fullName} moved to Trash.`);
      return null;
    } catch (error) {
      const message = getSupabaseFailureMessage(error);
      showToast(
        `The account was moved to Trash, but the list could not refresh: ${message}`
      );
      return null;
    }
  };

  const handleRestoreTrashedUser = async (
    userId: string
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can restore accounts from Trash.';
    }
    const request = registrationRequests.find((item) => item.id === userId);
    if (!request?.trashedAt) return 'This account is not in Trash.';

    if (!isSupabaseConfigured || !supabase) {
      const updatedRequests = registrationRequests.map((item) =>
        item.id === userId ? { ...item, trashedAt: undefined } : item
      );
      try {
        saveRegistrationRequests(updatedRequests);
      } catch {
        return 'Could not restore account. Check browser storage.';
      }
      setRegistrationRequests(updatedRequests);
      showToast(`${request.fullName} restored to Rejected users.`);
      return null;
    }

    try {
      const { error } = await supabase.rpc(
        'super_admin_restore_rejected_user',
        { target_user_id: userId }
      );
      if (error) return `Could not restore the account: ${error.message}`;
      setRegistrationRequests((previous) =>
        previous.map((item) =>
          item.id === userId ? { ...item, trashedAt: undefined } : item
        )
      );
      setProfileState((previous) => ({
        ...previous,
        profiles: previous.profiles.map((profile) =>
          profile.userId === userId
            ? { ...profile, trashedAt: undefined }
            : profile
        ),
      }));
      const profiles = await fetchCloudProfiles();
      setProfileState((previous) => ({
        ...previous,
        profiles: profiles.map(mapCloudProfile),
      }));
      setRegistrationRequests(cloudProfilesToRegistrationRequests(profiles));
      showToast(`${request.fullName} restored to Rejected users.`);
      return null;
    } catch (error) {
      const message = getSupabaseFailureMessage(error);
      showToast(
        `The account was restored, but the list could not refresh: ${message}`
      );
      return null;
    }
  };

  const handleBulkTrashRejectedUsers = async (
    userIds: string[]
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can move rejected accounts to Trash.';
    }
    const targets = userIds.filter((id) => {
      const req = registrationRequests.find((item) => item.id === id);
      return Boolean(req && req.status === 'Rejected' && !req.trashedAt);
    });
    if (targets.length === 0) return null;

    if (!isSupabaseConfigured || !supabase) {
      const trashedAt = new Date().toISOString();
      const targetSet = new Set(targets);
      const updated = registrationRequests.map((item) =>
        targetSet.has(item.id) ? { ...item, trashedAt } : item
      );
      try {
        saveRegistrationRequests(updated);
      } catch {
        return 'Could not save Trash updates. Check browser storage.';
      }
      setRegistrationRequests(updated);
      showToast(
        `${targets.length} rejected account${targets.length === 1 ? '' : 's'} moved to Trash.`
      );
      return null;
    }

    let succeeded = 0;
    let firstError: string | null = null;
    for (const id of targets) {
      const { error } = await supabase.rpc('super_admin_trash_rejected_user', {
        target_user_id: id,
      });
      if (error) {
        if (!firstError) firstError = error.message;
      } else {
        succeeded += 1;
      }
    }
    const refreshError = await handleRefreshCloudProfiles();
    if (firstError) {
      return `Moved ${succeeded}/${targets.length} accounts to Trash. Error: ${firstError}`;
    }
    if (refreshError) {
      showToast(
        `Moved ${succeeded} accounts to Trash, but directory refresh failed: ${refreshError}`
      );
      return null;
    }
    showToast(
      `${succeeded} rejected account${succeeded === 1 ? '' : 's'} moved to Trash.`
    );
    return null;
  };

  const handleBulkRestoreTrashedUsers = async (
    userIds: string[]
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can restore accounts from Trash.';
    }
    const targets = userIds.filter((id) => {
      const req = registrationRequests.find((item) => item.id === id);
      return Boolean(req?.trashedAt);
    });
    if (targets.length === 0) return null;

    if (!isSupabaseConfigured || !supabase) {
      const targetSet = new Set(targets);
      const updated = registrationRequests.map((item) =>
        targetSet.has(item.id) ? { ...item, trashedAt: undefined } : item
      );
      try {
        saveRegistrationRequests(updated);
      } catch {
        return 'Could not restore accounts. Check browser storage.';
      }
      setRegistrationRequests(updated);
      showToast(
        `${targets.length} account${targets.length === 1 ? '' : 's'} restored from Trash.`
      );
      return null;
    }

    let succeeded = 0;
    let firstError: string | null = null;
    for (const id of targets) {
      const { error } = await supabase.rpc(
        'super_admin_restore_rejected_user',
        { target_user_id: id }
      );
      if (error) {
        if (!firstError) firstError = error.message;
      } else {
        succeeded += 1;
      }
    }
    const refreshError = await handleRefreshCloudProfiles();
    if (firstError) {
      return `Restored ${succeeded}/${targets.length} accounts. Error: ${firstError}`;
    }
    if (refreshError) {
      showToast(
        `Restored ${succeeded} accounts, but directory refresh failed: ${refreshError}`
      );
      return null;
    }
    showToast(
      `${succeeded} account${succeeded === 1 ? '' : 's'} restored to Rejected users.`
    );
    return null;
  };

  const handleArchiveUser = async (
    userId: string,
    notes = ''
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return 'Only approved Organizers or Super Admins can archive accounts.';
    }
    if (userId === activeProfileUserId) {
      return 'Self archiving is prohibited.';
    }
    const target = managedProfiles.find((p) => p.userId === userId);
    if (!target) return 'Target user profile was not found.';
    if (target.role === 'Super Admin') {
      return 'Active Super Admin accounts cannot be archived.';
    }
    if (target.role === 'Organizer' && activeRole !== 'Super Admin') {
      return 'Only a Super Admin can archive Organizer accounts.';
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcStaffArchiveUser(userId, notes);
      } catch (error) {
        return `Could not archive user: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (refreshError) {
        showToast(`User archived, but directory refresh failed: ${refreshError}`);
      } else {
        showToast(`${target.fullName} archived to Recycle Bin.`);
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const updatedProfile: UserProfile = {
      ...target,
      isArchived: true,
      archivedAt: nowIso,
      archivedBy: actor.actorId,
      archivedByName: actor.actorName,
      isDeleted: false,
      accountStatus: 'Archived',
    };
    const auditLog: UserDeletionAuditLog = {
      id: `del-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      targetUserId: target.userId,
      targetUserEmail: target.email,
      targetUserName: target.fullName,
      targetUserRole: target.role,
      action: 'archived',
      actorId: actor.actorId,
      actorName: actor.actorName,
      notes: notes || 'Account archived to Recycle Bin',
      createdAt: nowIso,
    };
    if (
      !persistProfileState(
        {
          ...profileState,
          profiles: [
            ...profileState.profiles.filter((p) => p.userId !== userId),
            updatedProfile,
          ],
          deletionAuditLogs: [
            auditLog,
            ...(profileState.deletionAuditLogs ?? []),
          ].slice(0, 500),
        },
        'Could not archive user locally.'
      )
    ) {
      return 'Could not archive user locally.';
    }
    showToast(`${target.fullName} archived to Recycle Bin.`);
    return null;
  };

  const handleSoftDeleteUser = async (
    userId: string,
    notes = '',
    isBlockedAccount = false
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return 'Only approved Organizers or Super Admins can delete accounts.';
    }
    if (userId === activeProfileUserId) {
      return 'Self deletion is strictly prohibited.';
    }
    const target =
      managedProfiles.find((p) => p.userId === userId) ??
      profileState.profiles.find((p) => p.userId === userId);
    if (!target) return 'Target user profile was not found.';
    if (target.role === 'Super Admin') {
      return 'Active Super Admin accounts cannot be deleted.';
    }
    if (target.role === 'Organizer' && activeRole !== 'Super Admin') {
      return 'Only a Super Admin can delete Organizer accounts.';
    }
    const hasActiveBlock =
      isBlockedAccount ||
      Boolean(findActiveUserBlock(userBlockState.records, userId)) ||
      target.accountStatus === 'Suspended';
    if (hasActiveBlock && activeRole !== 'Super Admin') {
      return 'Only a Super Admin can delete blocked or suspended accounts.';
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcStaffSoftDeleteUser(userId, notes, hasActiveBlock);
      } catch (error) {
        return `Could not delete user: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (refreshError) {
        showToast(
          `User moved to Recycle Bin, but directory refresh failed: ${refreshError}`
        );
      } else {
        showToast(`${target.fullName} moved to Recycle Bin (Deleted Items).`);
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const updatedProfile: UserProfile = {
      ...target,
      isDeleted: true,
      deletedAt: nowIso,
      deletedBy: actor.actorId,
      deletedByName: actor.actorName,
      isArchived: false,
      accountStatus: 'Deleted',
    };
    const auditLog: UserDeletionAuditLog = {
      id: `del-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      targetUserId: target.userId,
      targetUserEmail: target.email,
      targetUserName: target.fullName,
      targetUserRole: target.role,
      action: 'soft_deleted',
      actorId: actor.actorId,
      actorName: actor.actorName,
      notes: notes || 'Soft-deleted to Recycle Bin',
      deletedAt: nowIso,
      createdAt: nowIso,
    };
    if (
      !persistProfileState(
        {
          ...profileState,
          profiles: [
            ...profileState.profiles.filter((p) => p.userId !== userId),
            updatedProfile,
          ],
          deletionAuditLogs: [
            auditLog,
            ...(profileState.deletionAuditLogs ?? []),
          ].slice(0, 500),
        },
        'Could not soft-delete user locally.'
      )
    ) {
      return 'Could not soft-delete user locally.';
    }
    showToast(`${target.fullName} moved to Recycle Bin (Deleted Items).`);
    return null;
  };

  const handleRestoreLifecycleUser = async (
    userId: string,
    notes = ''
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can restore deleted or archived users.';
    }
    if (userId === activeProfileUserId) {
      return 'Invalid restore target.';
    }
    const target = profileState.profiles.find((p) => p.userId === userId);
    if (!target) return 'Target user was not found in Recycle Bin.';

    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminRestoreUser(userId, notes);
      } catch (error) {
        return `Could not restore user: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (refreshError) {
        showToast(
          `User restored, but directory refresh failed: ${refreshError}`
        );
      } else {
        showToast(`${target.fullName} restored to active users.`);
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const wasDeleted = Boolean(target.isDeleted || target.accountStatus === 'Deleted');
    const restoredProfile: UserProfile = {
      ...target,
      isDeleted: false,
      deletedAt: null,
      deletedBy: null,
      deletedByName: '',
      isArchived: false,
      archivedAt: null,
      archivedBy: null,
      archivedByName: '',
      restoredAt: nowIso,
      restoredBy: actor.actorId,
      restoredByName: actor.actorName,
      accountStatus: target.approvalStatus === 'Rejected' ? 'Rejected' : 'Active',
    };
    const auditLog: UserDeletionAuditLog = {
      id: `del-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      targetUserId: target.userId,
      targetUserEmail: target.email,
      targetUserName: target.fullName,
      targetUserRole: target.role,
      action: wasDeleted ? 'restored' : 'unarchived',
      actorId: actor.actorId,
      actorName: actor.actorName,
      notes: notes || 'Account restored by Super Admin',
      deletedAt: target.deletedAt ?? null,
      restoredAt: nowIso,
      restoredBy: actor.actorId,
      restoredByName: actor.actorName,
      createdAt: nowIso,
    };
    if (
      !persistProfileState(
        {
          ...profileState,
          profiles: [
            ...profileState.profiles.filter((p) => p.userId !== userId),
            restoredProfile,
          ],
          deletionAuditLogs: [
            auditLog,
            ...(profileState.deletionAuditLogs ?? []),
          ].slice(0, 500),
        },
        'Could not restore user locally.'
      )
    ) {
      return 'Could not restore user locally.';
    }
    showToast(`${target.fullName} restored to active users.`);
    return null;
  };

  const handlePermanentDeleteUser = async (
    userId: string,
    notes = ''
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can permanently delete user accounts.';
    }
    if (userId === activeProfileUserId) {
      return 'Self deletion is strictly prohibited.';
    }
    const target = profileState.profiles.find((p) => p.userId === userId);
    if (!target) return 'Target user was not found in Recycle Bin.';
    if (target.role === 'Super Admin') {
      return 'Active Super Admin accounts cannot be permanently deleted.';
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await invokeAdminPermanentDeleteUser(userId, notes);
      } catch (error) {
        return `Could not permanently delete user: ${getSupabaseFailureMessage(error)}`;
      }
      const refreshError = await handleRefreshCloudProfiles();
      broadcastWorkspaceSync('profiles');
      if (refreshError) {
        showToast(
          `User permanently deleted, but directory refresh failed: ${refreshError}`
        );
      } else {
        showToast(
          `${target.fullName} (${target.email}) was permanently deleted.`
        );
      }
      return null;
    }

    const nowIso = new Date().toISOString();
    const actor = getProfileActor();
    const auditLog: UserDeletionAuditLog = {
      id: `del-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      targetUserId: target.userId,
      targetUserEmail: target.email,
      targetUserName: target.fullName,
      targetUserRole: target.role,
      action: 'permanently_deleted',
      actorId: actor.actorId,
      actorName: actor.actorName,
      notes: notes || 'Permanently deleted from Recycle Bin',
      deletedAt: target.deletedAt ?? nowIso,
      permanentlyDeletedAt: nowIso,
      createdAt: nowIso,
    };

    const updatedRequests = registrationRequests.filter(
      (request) => request.id !== userId
    );
    try {
      saveRegistrationRequests(updatedRequests);
    } catch {
      return 'Could not purge registration record locally.';
    }
    setRegistrationRequests(updatedRequests);

    const demoUser = availableDemoUsers.find((user) => user.id === userId);
    if (demoUser && demoUser.role !== 'Organizer') {
      const updatedDeletedIds = [...deletedDemoUserIds, demoUser.id];
      try {
        saveDeletedDemoUserIds(updatedDeletedIds);
      } catch {
        return 'Could not purge demo account locally.';
      }
      setDeletedDemoUserIds(updatedDeletedIds);
    }

    persistProfileState(
      {
        ...profileState,
        profiles: profileState.profiles.filter((p) => p.userId !== userId),
        deletionAuditLogs: [
          auditLog,
          ...(profileState.deletionAuditLogs ?? []),
        ].slice(0, 500),
      },
      'User removed, but local audit log could not persist.'
    );
    showToast(`${target.fullName} and their account were permanently deleted.`);
    return null;
  };

  const handleBlockUser = async (
    userId: string,
    expiresAt: string | null,
    reason: UserBlockReason,
    note: string
  ) => {
    const canManageBlocks =
      activeRole === 'Organizer' || activeRole === 'Super Admin';
    const actorInfo = getProfileActor();
    const actor = { id: actorInfo.actorId, name: actorInfo.actorName };
    const targetProfile = managedProfiles.find(
      (profile) => profile.userId === userId
    );
    if (
      !canManageBlocks ||
      userId === actor.id ||
      targetProfile?.role === 'Super Admin' ||
      (targetProfile?.role === 'Organizer' && activeRole !== 'Super Admin')
    ) {
      return;
    }
    if (expiresAt !== null && Date.parse(expiresAt) <= Date.now()) {
      showToast('Choose a future expiry time for this block.');
      return;
    }
    if (findActiveUserBlock(userBlockState.records, userId)) {
      showToast('This user already has an active block.');
      return;
    }
    const registration = registrationRequests.find(
      (request) => request.id === userId
    );
    const demoUser = availableDemoUsers.find((user) => user.id === userId);
    const userName =
      targetProfile?.fullName ?? registration?.fullName ?? demoUser?.fullName;
    if (!userName) return;

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('admin_update_profile_flags', {
        target_user_id: userId,
        new_account_status: 'Suspended',
        new_verified: null,
      });
      if (error) {
        showToast(`Could not suspend & block user in Supabase: ${error.message}`);
        return;
      }
      setProfileState((previous) => ({
        ...previous,
        profiles: previous.profiles.map((profile) =>
          profile.userId === userId
            ? { ...profile, accountStatus: 'Suspended' }
            : profile
        ),
      }));
    }

    const now = new Date();
    const blockId = `user-block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const block = {
      id: blockId,
      userId,
      blockedAt: now.toISOString(),
      expiresAt,
      reason,
      note,
      blockedById: actor.id,
      blockedByName: actor.name,
    };
    const event: UserBlockAuditEvent = {
      id: `block-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      blockId,
      userId,
      action: 'blocked',
      actorId: actor.id,
      actorName: actor.name,
      occurredAt: now.toISOString(),
      reason,
      note: note || undefined,
      expiresAt,
    };
    const updatedState: UserBlockState = {
      records: [...userBlockState.records, block],
      events: [...userBlockState.events, event],
    };
    if (!isSupabaseConfigured) {
      try {
        saveUserBlockState(updatedState);
      } catch {
        showToast('Could not block the user. Check browser storage.');
        return;
      }
    }
    setUserBlockState(updatedState);
    showToast(
      expiresAt
        ? `${userName} is blocked until ${new Intl.DateTimeFormat('en-BD', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Dhaka',
          }).format(new Date(expiresAt))}.`
        : `${userName} is permanently blocked.`
    );
  };

  const handleUnblockUser = async (blockId: string) => {
    if (activeRole !== 'Organizer' && activeRole !== 'Super Admin') {
      return;
    }
    const actorInfo = getProfileActor();
    const actor = { id: actorInfo.actorId, name: actorInfo.actorName };
    const target = userBlockState.records.find(
      (record) => record.id === blockId && !record.endedAt
    );
    const targetProfile = target
      ? managedProfiles.find((profile) => profile.userId === target.userId)
      : undefined;
    if (
      !target ||
      (targetProfile?.role === 'Organizer' && activeRole !== 'Super Admin') ||
      targetProfile?.role === 'Super Admin' ||
      target.userId === actor.id
    ) {
      return;
    }

    if (isSupabaseConfigured && supabase) {
      const request = registrationRequests.find(
        (item) => item.id === target.userId
      );
      if (!request || request.status === 'Approved') {
        const { error } = await supabase.rpc('admin_update_profile_flags', {
          target_user_id: target.userId,
          new_account_status: 'Active',
          new_verified: null,
        });
        if (error) {
          showToast(
            `Could not restore user access in Supabase: ${error.message}`
          );
          return;
        }
        setProfileState((previous) => ({
          ...previous,
          profiles: previous.profiles.map((profile) =>
            profile.userId === target.userId
              ? { ...profile, accountStatus: 'Active' }
              : profile
          ),
        }));
      }
    }

    const now = new Date().toISOString();
    const event: UserBlockAuditEvent = {
      id: `block-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      blockId,
      userId: target.userId,
      action: 'unblocked',
      actorId: actor.id,
      actorName: actor.name,
      occurredAt: now,
      reason: target.reason,
      note: target.note || undefined,
      previousExpiresAt: target.expiresAt,
      expiresAt: target.expiresAt,
    };
    const updatedState: UserBlockState = {
      records: userBlockState.records.map((record) =>
        record.id === blockId
          ? {
              ...record,
              endedAt: now,
              endedById: actor.id,
              endedByName: actor.name,
              endReason: 'unblocked',
            }
          : record
      ),
      events: [...userBlockState.events, event],
    };
    if (!isSupabaseConfigured) {
      try {
        saveUserBlockState(updatedState);
      } catch {
        showToast('Could not unblock the user. Check browser storage.');
        return;
      }
    }
    setUserBlockState(updatedState);
    showToast('User access has been restored.');
  };

  const handleUpdateBlockExpiry = (
    blockId: string,
    expiresAt: string,
    action: Extract<UserBlockAction, 'extended' | 'expiry-changed'>
  ) => {
    if (
      (activeRole !== 'Organizer' && activeRole !== 'Super Admin') ||
      Date.parse(expiresAt) <= Date.now()
    ) {
      showToast('Choose a future expiry time.');
      return;
    }
    const actorInfo = getProfileActor();
    const actor = { id: actorInfo.actorId, name: actorInfo.actorName };
    const target = userBlockState.records.find(
      (record) => record.id === blockId && !record.endedAt
    );
    const targetProfile = target
      ? managedProfiles.find((profile) => profile.userId === target.userId)
      : undefined;
    if (
      !target ||
      (targetProfile?.role === 'Organizer' && activeRole !== 'Super Admin') ||
      targetProfile?.role === 'Super Admin' ||
      target.userId === actor.id
    ) {
      return;
    }
    const now = new Date().toISOString();
    const event: UserBlockAuditEvent = {
      id: `block-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      blockId,
      userId: target.userId,
      action,
      actorId: actor.id,
      actorName: actor.name,
      occurredAt: now,
      reason: target.reason,
      note: target.note || undefined,
      previousExpiresAt: target.expiresAt,
      expiresAt,
    };
    const updatedState: UserBlockState = {
      records: userBlockState.records.map((record) =>
        record.id === blockId ? { ...record, expiresAt } : record
      ),
      events: [...userBlockState.events, event],
    };
    if (!isSupabaseConfigured) {
      try {
        saveUserBlockState(updatedState);
      } catch {
        showToast('Could not update the block expiry. Check browser storage.');
        return;
      }
    }
    setUserBlockState(updatedState);
    showToast(
      action === 'extended' ? 'Block duration extended.' : 'Block expiry changed.'
    );
  };

  const pendingRequestCount = useMemo(
    () =>
      registrationRequests.filter(
        (request) =>
          !request.trashedAt &&
          (request.approvalStatus === 'Pending' ||
            request.status === 'Pending Approval')
      ).length,
    [registrationRequests]
  );
  const trashedRejectedCount = useMemo(
    () =>
      registrationRequests.filter((request) => Boolean(request.trashedAt))
        .length,
    [registrationRequests]
  );
  const analyticsNotificationEvents = useMemo(() => {
    if (!isSupabaseConfigured || !cloudUserId) {
      return notificationActionStore.events;
    }
    const validUserIds = new Set(managedProfiles.map((p) => p.userId));
    validUserIds.add(cloudUserId);
    return notificationActionStore.events.filter((event) =>
      validUserIds.has(event.userId)
    );
  }, [cloudUserId, managedProfiles, notificationActionStore.events]);
  const blockedUserCount = useMemo(
    () =>
      userBlockState.records
        .filter((record) =>
          findActiveUserBlock(userBlockState.records, record.userId)
        )
        .reduce((userIds, record) => userIds.add(record.userId), new Set<string>())
        .size,
    [userBlockState.records]
  );
  const activeAnnouncements = useMemo(
    () => announcements.filter((item) => !item.trashedAt),
    [announcements]
  );
  const trashedNoticeCount = useMemo(
    () => announcements.filter((item) => Boolean(item.trashedAt)).length,
    [announcements]
  );
  const deletedProfiles = useMemo(
    () =>
      profileState.profiles.filter(
        (profile) =>
          Boolean(profile.isDeleted) || profile.accountStatus === 'Deleted'
      ),
    [profileState.profiles]
  );
  const archivedProfiles = useMemo(
    () =>
      profileState.profiles.filter(
        (profile) =>
          !profile.isDeleted &&
          profile.accountStatus !== 'Deleted' &&
          (Boolean(profile.isArchived) || profile.accountStatus === 'Archived')
      ),
    [profileState.profiles]
  );

  const inboxRole: WorkspaceRole =
    activeRole === 'Organizer'
      ? lastAttendeeRole === 'Super Admin'
        ? 'Organizer'
        : lastAttendeeRole
      : activeRole;

  const activeProfileUserId = isSupabaseConfigured
    ? cloudUserId ?? ''
    : activeRole === 'Organizer'
      ? DEMO_USERS.Organizer.id
      : registeredUser?.id ?? DEMO_USERS[activeRole].id;

  const scopedManagementAnnouncements = useMemo(() => {
    if (activeRole === 'Super Admin') return announcements;
    return announcements.filter(
      (a) =>
        !a.senderId ||
        !activeProfileUserId ||
        a.senderId === activeProfileUserId
    );
  }, [activeProfileUserId, activeRole, announcements]);

  const scopedActiveAnnouncements = useMemo(
    () => scopedManagementAnnouncements.filter((item) => !item.trashedAt),
    [scopedManagementAnnouncements]
  );

  const scopedAnnouncementById = useMemo(
    () =>
      new Map(
        scopedManagementAnnouncements.map((item) => [item.id, item])
      ),
    [scopedManagementAnnouncements]
  );

  const scopedDeliveries = useMemo(
    () =>
      deliveries.filter((d) => scopedAnnouncementById.has(d.announcementId)),
    [deliveries, scopedAnnouncementById]
  );

  const scopedRetryHistory = useMemo(
    () =>
      retryHistory.filter((entry) =>
        scopedAnnouncementById.has(entry.announcementId)
      ),
    [retryHistory, scopedAnnouncementById]
  );

  const scopedFailedDeliveryCount = useMemo(
    () =>
      scopedDeliveries.filter((d) => {
        if (d.status !== 'Failed') return false;
        const ann = scopedAnnouncementById.get(d.announcementId);
        return Boolean(ann && !ann.trashedAt);
      }).length,
    [scopedAnnouncementById, scopedDeliveries]
  );

  const scopedTrashedNoticeCount = useMemo(
    () =>
      scopedManagementAnnouncements.filter((item) => Boolean(item.trashedAt))
        .length,
    [scopedManagementAnnouncements]
  );

  const scopedTrashItemCount =
    activeRole === 'Super Admin'
      ? trashedNoticeCount +
        trashedRejectedCount +
        deletedProfiles.length +
        archivedProfiles.length
      : scopedTrashedNoticeCount;

  const dashboardActivityFeed = useMemo<ActivityFeedEntry[]>(() => {
    if (activityFeed.length > 0 && !isSupabaseConfigured) {
      return activityFeed.filter((entry) =>
        scopedAnnouncementById.has(entry.announcementId)
      );
    }
    const items: ActivityFeedEntry[] = [];
    for (const ann of scopedActiveAnnouncements) {
      if (ann.status === 'Draft') continue;
      const ts = ann.publishedAt || ann.scheduledFor || ann.createdAt;
      items.push({
        id: `feed-ann-${ann.id}`,
        announcementId: ann.id,
        announcementTitle: ann.title,
        eventDescription:
          ann.status === 'Scheduled'
            ? `Scheduled in Asia/Dhaka (GMT+6) for ${ann.totalRecipients} recipients`
            : `${ann.deliveredCount}/${ann.totalRecipients} delivered${ann.failedCount > 0 ? ` · ${ann.failedCount} failed` : ''}`,
        channel: ann.channels[0] ?? 'In-App',
        status:
          ann.status === 'Scheduled'
            ? 'Scheduled'
            : ann.status === 'Failed'
              ? 'Failed'
              : 'Delivered',
        timestamp: formatDhakaTimeOnly(ts),
        recipientCount: ann.totalRecipients,
      });
    }
    for (const retry of scopedRetryHistory.slice(0, 12)) {
      const ann = scopedAnnouncementById.get(retry.announcementId);
      items.push({
        id: `feed-retry-${retry.id}`,
        announcementId: retry.announcementId,
        announcementTitle: ann?.title ?? 'Notification Retry',
        eventDescription: `${retry.channel} attempt #${retry.attemptNumber}: ${retry.previousStatus} → ${retry.newStatus}`,
        channel: retry.channel,
        status: retry.newStatus === 'Delivered' ? 'Retried' : 'Failed',
        timestamp: formatDhakaTimeOnly(retry.createdAt),
        recipientCount: 1,
      });
    }
    return items.slice(0, 25);
  }, [
    activityFeed,
    scopedActiveAnnouncements,
    scopedAnnouncementById,
    scopedRetryHistory,
  ]);

  const fallbackCloudUser: SystemUser = registeredUser ?? {
    id: cloudUserId ?? '',
    fullName: '',
    email: '',
    phone: '',
    role: activeRole,
    affiliation: '',
    badgeCode: cloudUserId ?? '',
  };
  const activeProfile =
    managedProfiles.find((profile) => profile.userId === activeProfileUserId) ??
    createDefaultUserProfile(
      isSupabaseConfigured
        ? fallbackCloudUser
        : registeredUser ?? DEMO_USERS[activeRole],
      'Active'
    );
  const activeProfileBlock = findActiveUserBlock(
    userBlockState.records,
    activeProfileUserId
  );
  const inboxUserBase: SystemUser = isSupabaseConfigured
    ? registeredUser ?? fallbackCloudUser
    : registeredUser ?? DEMO_USERS[inboxRole];
  const inboxUserProfile = managedProfiles.find(
    (profile) => profile.userId === inboxUserBase.id
  );
  const inboxUser: SystemUser = {
    ...inboxUserBase,
    fullName: inboxUserProfile?.fullName ?? inboxUserBase.fullName,
    phone: inboxUserProfile?.phone ?? inboxUserBase.phone,
    affiliation:
      inboxUserProfile?.institution ||
      inboxUserProfile?.department ||
      inboxUserBase.affiliation ||
      'BAUST CSE Fest 2026',
    assignedRoom:
      inboxUserBase.assignedRoom ||
      inboxUserProfile?.department ||
      undefined,
  };

  // Instant Real-Time Sync + Presence Tracker hooks (no polling)
  const isApprovedStaffSession = canAccessOrganizerWorkspace(
    activeRole,
    activeProfile.approvalStatus
  );

  useRealtimeWorkspaceSync({
    userId: isSupabaseConfigured ? cloudUserId : null,
    isStaff: isApprovedStaffSession,
    onProfilesChanged: () => {
      void handleRefreshCloudProfiles();
    },
    onAnnouncementsChanged: () => {
      void loadCloudAnnouncementsState();
    },
    onDeliveriesChanged: () => {
      void loadCloudDeliveriesState();
      void loadCloudAnnouncementsState();
    },
    onRoomsChanged: () => {
      void loadCloudRoomsState();
    },
    onNotificationActionsChanged: () => {
      void loadCloudNotificationActionsState();
    },
    onOpsChanged: () => {
      void loadCloudOperationsState();
    },
    onNotificationsChanged: () => {
      void loadCloudAnnouncementsState();
      void loadCloudOperationsState();
      void loadCloudStaffAlertsState();
    },
    onNotificationPrefsChanged: () => {
      void loadCloudNotificationPrefsState();
    },
    onRetentionChanged: () => {
      void loadCloudRetentionState();
    },
    onRolePromoted: (targetUserId) => {
      void handleRefreshCloudProfiles();
      if (targetUserId && targetUserId === cloudUserId) {
        void loadCloudAnnouncementsState();
        void loadCloudDeliveriesState();
        void loadCloudRoomsState();
        void loadCloudOperationsState();
        void loadCloudStaffAlertsState();
      }
    },
  });

  // Offline / Demo baseline hydration (prevents replaying old notices after reload)
  useEffect(() => {
    if (isSupabaseConfigured || showLoginPage || !activeProfileUserId) return;
    if (notificationBaselineReadyForRef.current === activeProfileUserId) return;
    setEnterpriseNotificationPrefs(
      loadLocalSoundPreferences(
        activeProfileUserId,
        activeProfile.notificationPreferences
      )
    );
    seedNotificationBaseline({
      userId: activeProfileUserId,
      approvalStatus: activeProfile.approvalStatus ?? 'Approved',
      announcementsList: announcements,
      messagesList: organizerMessages,
      requestsList: registrationRequests,
      incidentsList: incidentReports,
      infoReqList: infoRequests,
    });
  }, [
    activeProfile.approvalStatus,
    activeProfile.notificationPreferences,
    activeProfileUserId,
    announcements,
    incidentReports,
    infoRequests,
    organizerMessages,
    registrationRequests,
    showLoginPage,
  ]);

  // Realtime New Notification Audio + Popup Detector (never replays old items)
  useEffect(() => {
    if (showLoginPage || !activeProfileUserId) return;
    if (notificationBaselineReadyForRef.current !== activeProfileUserId) return;

    const seen = seenNotificationKeysRef.current;
    const isPendingAccount =
      (activeProfile.approvalStatus ?? 'Approved') === 'Pending';
    const incoming: { key: string; toast: EnterpriseNotificationToast }[] = [];

    // 1. Newly delivered announcements targeted to the active user
    for (const notice of announcements) {
      if (notice.trashedAt || notice.status !== 'Delivered') continue;
      if (selfDispatchedAnnouncementIdsRef.current.has(notice.id)) continue;
      if (notice.senderId && notice.senderId === activeProfileUserId) continue;

      const isVisible = isPendingAccount
        ? notice.targeting.everyoneAttending ||
          notice.targeting.roles.includes('Participant')
        : isAnnouncementVisibleToRole(notice, activeRole);
      if (!isVisible) continue;

      const key = `ann:${notice.id}:${notice.publishedAt || notice.createdAt}`;
      if (seen.has(key) || seen.has(`ann-id:${notice.id}`)) continue;

      const eventType: NotificationSoundEventType =
        notice.priority === 'Emergency' || notice.priority === 'High'
          ? 'high_priority'
          : notice.type === 'Emergency Alert'
            ? 'system_alert'
            : notice.type === 'General'
              ? 'general'
              : 'announcement';

      incoming.push({
        key,
        toast: {
          id: `toast-${key}`,
          eventType,
          title: notice.title,
          message:
            notice.summary ||
            notice.body.slice(0, 140) ||
            `${notice.senderName} published a new update.`,
          priority: notice.priority,
          receivedAt:
            notice.publishedAt || notice.createdAt || new Date().toISOString(),
          actionLabel: 'Open Notice',
          actionRoute: 'inbox',
          targetId: notice.id,
        },
      });
    }

    // 2. New organizer messages & thread replies
    for (const thread of organizerMessages) {
      const threadKey = `msg:${thread.id}`;
      if (
        isApprovedStaffSession &&
        thread.senderId !== activeProfileUserId &&
        !seen.has(threadKey)
      ) {
        incoming.push({
          key: threadKey,
          toast: {
            id: `toast-${threadKey}`,
            eventType: 'new_message',
            title: `Message from ${thread.senderName}`,
            message: thread.subject || thread.body.slice(0, 140),
            receivedAt: thread.createdAt,
            actionLabel: 'Open Support',
            actionRoute: 'operations-inbox',
            targetId: thread.id,
          },
        });
      }

      for (const reply of thread.replies) {
        const replyKey = `reply:${reply.id}`;
        if (seen.has(replyKey) || reply.authorId === activeProfileUserId) {
          continue;
        }
        const relevantToStaff = isApprovedStaffSession && !reply.isStaffReply;
        const relevantToMember =
          !isApprovedStaffSession && thread.senderId === activeProfileUserId;
        if (relevantToStaff || relevantToMember) {
          incoming.push({
            key: replyKey,
            toast: {
              id: `toast-${replyKey}`,
              eventType: 'new_message',
              title: `New reply from ${reply.authorName}`,
              message: reply.body.slice(0, 140),
              receivedAt: reply.createdAt,
              actionLabel: relevantToStaff ? 'Open Support' : 'View Reply',
              actionRoute: relevantToStaff ? 'operations-inbox' : 'inbox',
              targetId: thread.id,
            },
          });
        }
      }
    }

    // 3. New approval requests (for Organizers & Super Admins)
    if (isApprovedStaffSession) {
      for (const req of registrationRequests) {
        if (req.trashedAt || req.id === activeProfileUserId) continue;
        const isPendingReq =
          req.approvalStatus === 'Pending' || req.status === 'Pending Approval';
        if (!isPendingReq) continue;
        const reqKey = `req:${req.id}:${req.registeredAt}`;
        if (seen.has(reqKey)) continue;
        incoming.push({
          key: reqKey,
          toast: {
            id: `toast-${reqKey}`,
            eventType: 'approval_request',
            title: `Role Request: ${req.fullName}`,
            message: `Requested ${req.role} role (${req.affiliation || req.email}).`,
            receivedAt: req.registeredAt,
            actionLabel: 'Review',
            actionRoute: 'user-approvals',
            targetId: req.id,
          },
        });
      }
    }

    // 4. Own approval status transitions
    const prevApproval = previousApprovalStatusRef.current;
    const currentApproval = activeProfile.approvalStatus ?? 'Approved';
    if (prevApproval === 'Pending' && currentApproval === 'Approved') {
      const key = `self-approval:Approved:${activeProfileUserId}`;
      if (!seen.has(key)) {
        incoming.push({
          key,
          toast: {
            id: `toast-${key}`,
            eventType: 'approval_granted',
            title: 'Account Approved',
            message: `Your account is now approved with ${activeRole} access.`,
            receivedAt: new Date().toISOString(),
            actionLabel: 'View Dashboard',
            actionRoute: 'dashboard',
          },
        });
      }
    } else if (prevApproval === 'Pending' && currentApproval === 'Rejected') {
      const key = `self-approval:Rejected:${activeProfileUserId}`;
      if (!seen.has(key)) {
        incoming.push({
          key,
          toast: {
            id: `toast-${key}`,
            eventType: 'approval_rejected',
            title: 'Role Request Declined',
            message: 'Your role request status was updated to Rejected.',
            receivedAt: new Date().toISOString(),
          },
        });
      }
    }
    previousApprovalStatusRef.current = currentApproval;

    // 5. Incident reports & Event info requests
    for (const inc of incidentReports) {
      if (isApprovedStaffSession && inc.reporterId !== activeProfileUserId) {
        const incKey = `inc:${inc.id}`;
        if (!seen.has(incKey)) {
          const isHigh =
            inc.severity === 'Critical' || inc.severity === 'High';
          incoming.push({
            key: incKey,
            toast: {
              id: `toast-${incKey}`,
              eventType: isHigh ? 'high_priority' : 'system_alert',
              title: `${inc.severity} Incident ${inc.referenceCode}`,
              message: `${inc.category} at ${inc.location}: ${inc.description.slice(0, 110)}`,
              priority: isHigh ? 'Emergency' : 'Normal',
              receivedAt: inc.createdAt,
              actionLabel: 'Open Support',
              actionRoute: 'operations-inbox',
              targetId: inc.id,
            },
          });
        }
      } else if (
        inc.reporterId === activeProfileUserId &&
        (inc.status === 'Resolved' || inc.status === 'Closed')
      ) {
        const resKey = `inc-res:${inc.id}:${inc.updatedAt}`;
        if (!seen.has(resKey)) {
          incoming.push({
            key: resKey,
            toast: {
              id: `toast-${resKey}`,
              eventType: 'system_alert',
              title: `Incident ${inc.referenceCode} ${inc.status}`,
              message:
                inc.resolutionNotes ||
                'Your submitted incident report has been updated.',
              receivedAt: inc.updatedAt,
              actionLabel: 'View Update',
              actionRoute: 'inbox',
            },
          });
        }
      }
    }

    for (const info of infoRequests) {
      if (isApprovedStaffSession && info.requesterId !== activeProfileUserId) {
        const infoKey = `info:${info.id}`;
        if (!seen.has(infoKey)) {
          incoming.push({
            key: infoKey,
            toast: {
              id: `toast-${infoKey}`,
              eventType: 'general',
              title: `Info Request ${info.referenceCode}`,
              message: `${info.requesterName}: ${info.question.slice(0, 120)}`,
              receivedAt: info.createdAt,
              actionLabel: 'Answer',
              actionRoute: 'operations-inbox',
              targetId: info.id,
            },
          });
        }
      } else if (
        info.requesterId === activeProfileUserId &&
        info.status === 'Answered'
      ) {
        const ansKey = `info-ans:${info.id}:${info.updatedAt}`;
        if (!seen.has(ansKey)) {
          incoming.push({
            key: ansKey,
            toast: {
              id: `toast-${ansKey}`,
              eventType: 'new_message',
              title: `Response to ${info.referenceCode}`,
              message:
                info.responseText || 'An organizer answered your request.',
              receivedAt: info.updatedAt,
              actionLabel: 'View Response',
              actionRoute: 'inbox',
            },
          });
        }
      }
    }

    // 6. Newly arrived cloud direct notifications (`public.notifications`) addressed to current user
    const trashedAnnouncementIds = new Set(
      announcements.filter((a) => Boolean(a.trashedAt)).map((a) => a.id)
    );
    const pendingAnnouncementIds = new Set(
      incoming
        .map((item) => item.toast.targetId)
        .filter((id): id is string => Boolean(id))
    );
    for (const alert of staffNotificationAlerts) {
      if (
        alert.isDeleted ||
        alert.deletedBySuperAdmin ||
        alert.deletedByRole === 'Super Admin' ||
        alert.deletedByRole === 'Organizer' ||
        alert.isArchived ||
        alert.isRead
      ) {
        continue;
      }
      if (alert.userId !== activeProfileUserId) continue;
      if (
        alert.announcementId &&
        trashedAnnouncementIds.has(alert.announcementId)
      ) {
        seen.add(`alert:${alert.id}`);
        continue;
      }
      if (
        alert.announcementId &&
        (selfDispatchedAnnouncementIdsRef.current.has(alert.announcementId) ||
          pendingAnnouncementIds.has(alert.announcementId) ||
          seen.has(`ann-id:${alert.announcementId}`) ||
          announcements.some((a) => a.id === alert.announcementId))
      ) {
        seen.add(`alert:${alert.id}`);
        continue;
      }
      const alertKey = `alert:${alert.id}`;
      if (seen.has(alertKey)) continue;
      const catLower = `${alert.category ?? ''} ${alert.title}`.toLowerCase();
      const eventType: NotificationSoundEventType =
        alert.priority === 'Emergency' || alert.priority === 'High'
          ? 'high_priority'
          : catLower.includes('approv')
            ? 'approval_granted'
            : catLower.includes('message')
              ? 'new_message'
              : catLower.includes('security') || catLower.includes('system')
                ? 'system_alert'
                : 'general';
      incoming.push({
        key: alertKey,
        toast: {
          id: `toast-${alertKey}`,
          eventType,
          title: alert.title,
          message: alert.body.slice(0, 140),
          priority:
            alert.priority === 'Emergency'
              ? 'Emergency'
              : alert.priority === 'High'
                ? 'High'
                : 'Normal',
          receivedAt: alert.createdAt,
          actionLabel: activeRole === 'Super Admin' ? 'Open Center' : 'Open Notice',
          actionRoute: 'inbox',
          targetId: alert.announcementId || `cloud-alert:${alert.id}`,
        },
      });
    }

    if (incoming.length === 0) return;

    for (const item of incoming) {
      seen.add(item.key);
      if (
        item.toast.targetId &&
        (item.key.startsWith('ann:') || item.key.startsWith('alert:')) &&
        !item.toast.targetId.startsWith('cloud-alert:')
      ) {
        seen.add(`ann-id:${item.toast.targetId}`);
      }
    }

    const dedupedIncoming: typeof incoming = [];
    const batchSignatures = seenToastSignaturesRef.current;
    for (const item of incoming) {
      const sig = `${item.toast.eventType}::${item.toast.title.trim()}::${item.toast.message.trim()}`;
      if (batchSignatures.has(sig)) continue;
      batchSignatures.add(sig);
      dedupedIncoming.push(item);
    }

    if (dedupedIncoming.length === 0) return;

    let highestEventType: NotificationSoundEventType =
      dedupedIncoming[0].toast.eventType;
    for (const item of dedupedIncoming) {
      if (
        NOTIFICATION_EVENT_PRIORITY[item.toast.eventType] >
        NOTIFICATION_EVENT_PRIORITY[highestEventType]
      ) {
        highestEventType = item.toast.eventType;
      }
    }

    const prefsSnapshot = enterpriseNotificationPrefsRef.current;
    void playNotificationSound(highestEventType, prefsSnapshot).then(
      (outcome) => {
        if (prefsSnapshot.dndEnabled || prefsSnapshot.muteAll) {
          return;
        }
        const batchToasts = dedupedIncoming.slice(0, 3).map((item, idx) => ({
          ...item.toast,
          audioLocked: idx === 0 && outcome === 'locked',
        }));
        setEnterpriseToasts((prev) => {
          const existingSigs = new Set(
            prev.map(
              (t) => `${t.eventType}::${t.title.trim()}::${t.message.trim()}`
            )
          );
          const fresh = batchToasts.filter(
            (t) =>
              !existingSigs.has(
                `${t.eventType}::${t.title.trim()}::${t.message.trim()}`
              )
          );
          return [...fresh, ...prev].slice(0, 6);
        });
      }
    );
  }, [
    activeProfile.approvalStatus,
    activeProfileUserId,
    activeRole,
    announcements,
    incidentReports,
    infoRequests,
    isApprovedStaffSession,
    organizerMessages,
    registrationRequests,
    showLoginPage,
    staffNotificationAlerts,
  ]);

  // Enforce strict Organizer vs Super Admin route boundary
  useEffect(() => {
    if (mode !== 'organizer' || activeRole === 'Super Admin') return;
    const superAdminOnlyRoutes: AppRoute[] = [
      'inbox',
      'super-admin-users',
      'audit-logs',
      'activity-logs',
      'rooms',
      'system-settings',
      'integrations',
      'security-settings',
      'system-health',
    ];
    if (superAdminOnlyRoutes.includes(activeRoute)) {
      setActiveRoute('dashboard');
    }
  }, [activeRole, activeRoute, mode]);

  const presenceUser = useMemo(
    () =>
      isSupabaseConfigured && cloudUserId && !showLoginPage && activeProfile.userId
        ? {
            userId: activeProfile.userId,
            fullName: activeProfile.fullName || registeredUser?.fullName || 'User',
            email: activeProfile.email || registeredUser?.email || '',
            role: activeRole,
            avatarUrl: activeProfile.photoDataUrl || undefined,
            department: activeProfile.department || undefined,
            institution: activeProfile.institution || undefined,
            lastLoginAt: activeProfile.lastLoginAt ?? null,
          }
        : null,
    [
      activeProfile.department,
      activeProfile.email,
      activeProfile.fullName,
      activeProfile.institution,
      activeProfile.lastLoginAt,
      activeProfile.photoDataUrl,
      activeProfile.userId,
      activeRole,
      cloudUserId,
      registeredUser?.email,
      registeredUser?.fullName,
      showLoginPage,
    ]
  );

  const { livePresenceMap, isPresenceConnected } = usePresenceTracker({
    currentUser: presenceUser,
    currentRoute: activeRoute,
  });

  const { onlineUsersCount, onlineOrganizersCount, onlineParticipantsCount } =
    useMemo(() => {
      let totalOnline = 0;
      let organizersOnline = 0;
      let participantsOnline = 0;
      if (isSupabaseConfigured) {
        for (const entry of Object.values(livePresenceMap)) {
          if (entry.status !== 'Online') continue;
          totalOnline += 1;
          if (entry.role === 'Organizer' || entry.role === 'Super Admin') {
            organizersOnline += 1;
          } else {
            participantsOnline += 1;
          }
        }
      }
      return {
        onlineUsersCount: totalOnline,
        onlineOrganizersCount: organizersOnline,
        onlineParticipantsCount: participantsOnline,
      };
    }, [livePresenceMap]);

  const openOpsCount = useMemo(
    () =>
      organizerMessages.filter(
        (m) => m.status === 'Sent' || m.status === 'Delivered'
      ).length +
      incidentReports.filter(
        (i) => i.status === 'Open' || i.status === 'Investigating'
      ).length +
      infoRequests.filter((r) => r.status === 'Pending').length,
    [incidentReports, infoRequests, organizerMessages]
  );

  // Instant Role Promotion / Demotion Sync without page reload or re-login
  useEffect(() => {
    if (!isSupabaseConfigured || !cloudUserId || showLoginPage) return;
    const currentProfile = managedProfiles.find(
      (profile) => profile.userId === cloudUserId
    );
    if (!currentProfile) return;
    if (
      currentProfile.accountStatus !== 'Active' ||
      currentProfile.approvalStatus === 'Rejected'
    ) {
      return;
    }

    const nextRole = currentProfile.role;
    const roleChanged = nextRole !== activeRole;
    const isNowStaff = canAccessOrganizerWorkspace(
      nextRole,
      currentProfile.approvalStatus
    );

    if (roleChanged) {
      setActiveRole(nextRole);
      setRegisteredUser((prev) =>
        prev
          ? {
              ...prev,
              role: nextRole,
              fullName: currentProfile.fullName,
              phone: currentProfile.phone,
              affiliation:
                currentProfile.institution || currentProfile.department,
            }
          : prev
      );
      if (isNowStaff) {
        setMode('organizer');
        setOrganizerProfile({
          ...createEmptyOrganizerProfile(),
          fullName: currentProfile.fullName,
          organizerId: cloudUserId,
          email: currentProfile.email,
          phone: currentProfile.phone,
          department: currentProfile.department,
          accountStatus: 'Active',
        });
        void handleRefreshCloudProfiles();
        void loadCloudAnnouncementsState();
        void loadCloudOperationsState();
        showToast(
          `Your role was updated to ${nextRole} — staff workspace unlocked!`
        );
      } else {
        setMode('inbox');
        setOrganizerProfile(createEmptyOrganizerProfile());
        showToast(`Your account role was updated to ${nextRole}.`);
      }
      return;
    }

    if (!isNowStaff) {
      if (mode !== 'inbox') {
        setMode('inbox');
      }
      if (!['dashboard', 'inbox', 'profile', 'settings'].includes(activeRoute)) {
        setActiveRoute('dashboard');
      }
    }
  }, [
    activeRole,
    activeRoute,
    cloudUserId,
    managedProfiles,
    mode,
    showLoginPage,
  ]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    if (canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    if (mode !== 'inbox') {
      setMode('inbox');
    }
    if (!['dashboard', 'inbox', 'profile', 'settings'].includes(activeRoute)) {
      setActiveRoute('dashboard');
    }
  }, [activeProfile.approvalStatus, activeRole, activeRoute, mode]);

  useEffect(() => {
    if (isSupabaseConfigured) {
      if (!cloudUserId) return;
      const currentProfile = managedProfiles.find(
        (profile) => profile.userId === cloudUserId
      );
      if (
        currentProfile &&
        currentProfile.accountStatus === 'Active' &&
        currentProfile.approvalStatus !== 'Rejected'
      ) {
        return;
      }

      authActivationRequestRef.current += 1;
      void supabase?.auth.signOut().then(({ error }) => {
        if (error) {
          showToast(`Could not end the unavailable account session: ${error.message}`);
        }
      });
      clearAuthenticatedWorkspaceState();
      setShowLoginPage(true);
      showToast(
        currentProfile?.accountStatus === 'Suspended'
          ? 'Your account has been suspended. You have been signed out.'
          : 'Your account profile is unavailable. You have been signed out.'
      );
      return;
    }

    const userId =
      activeRole === 'Organizer'
        ? DEMO_USERS.Organizer.id
        : registeredUser?.id ?? DEMO_USERS[activeRole].id;
    const blockMessage = getUserBlockMessage(userBlockState.records, userId);
    const rawProfile = profileState.profiles.find(
      (profile) => profile.userId === userId
    );
    const isLifecycleRemoved = Boolean(
      rawProfile?.isDeleted ||
        rawProfile?.isArchived ||
        rawProfile?.accountStatus === 'Deleted' ||
        rawProfile?.accountStatus === 'Archived'
    );
    const currentProfile = managedProfiles.find(
      (profile) => profile.userId === userId
    );
    const accountIsAvailable =
      !isLifecycleRemoved &&
      (activeRole === 'Organizer' ||
        (registeredUser
          ? registrationRequests.some(
              (request) =>
                request.id === registeredUser.id &&
                request.status !== 'Rejected'
            )
          : !deletedDemoUserIds.includes(userId)));
    const isSuspended = currentProfile?.accountStatus === 'Suspended';
    if (!blockMessage && accountIsAvailable && !isSuspended) return;

    setShowLoginPage(true);
    setRegisteredUser(null);
    setActiveRole('Organizer');
    setMode('organizer');
    setActiveRoute('dashboard');
    setMobileMenuOpen(false);
    showToast(
      blockMessage
        ? `${blockMessage} You have been signed out.`
        : isSuspended
          ? 'Your account has been suspended. You have been signed out.'
          : 'Your account is no longer available. You have been signed out.'
    );
  }, [
    activeRole,
    cloudUserId,
    deletedDemoUserIds,
    managedProfiles,
    profileState.profiles,
    registeredUser,
    registrationRequests,
    userBlockState.records,
  ]);

  const unreadCount = useMemo(() => {
    const userNotifications =
      notificationActionStore.byUserId[inboxUser.id] ?? {};
    const isPending = (activeProfile.approvalStatus ?? 'Approved') === 'Pending';
    const nowMs = Date.now();
    const countedAnnouncementIds = new Set<string>();
    const trashedAnnouncementIds = new Set(
      announcements.filter((a) => Boolean(a.trashedAt)).map((a) => a.id)
    );

    const visibleUnreadAnnouncements = activeAnnouncements.filter((a) => {
      if (isPending) {
        if (
          a.trashedAt ||
          a.status !== 'Delivered' ||
          (!a.targeting.everyoneAttending &&
            !a.targeting.roles.includes('Participant'))
        ) {
          return false;
        }
      } else if (!isAnnouncementVisibleToRole(a, inboxRole)) {
        return false;
      }
      countedAnnouncementIds.add(a.id);
      const personalState = userNotifications[a.id];
      if (personalState?.deleted || personalState?.archived) {
        return false;
      }
      if (
        typeof personalState?.snoozedUntil === 'string' &&
        personalState.snoozedUntil.length > 0 &&
        Date.parse(personalState.snoozedUntil) > nowMs
      ) {
        return false;
      }
      const isRead =
        personalState?.read ??
        a.isReadByUserId?.[inboxUser.id] ??
        a.isReadByCurrentRole?.[inboxRole] ??
        false;
      return !isRead;
    }).length;

    const standaloneUnreadAlerts = staffNotificationAlerts.filter((alert) => {
      if (alert.userId !== inboxUser.id) return false;
      if (
        alert.isDeleted ||
        alert.deletedBySuperAdmin ||
        alert.deletedByRole === 'Super Admin' ||
        alert.deletedByRole === 'Organizer' ||
        alert.isArchived ||
        alert.isRead
      ) {
        return false;
      }
      if (alert.announcementId) {
        if (trashedAnnouncementIds.has(alert.announcementId)) return false;
        if (countedAnnouncementIds.has(alert.announcementId)) return false;
      }
      return true;
    }).length;

    return visibleUnreadAnnouncements + standaloneUnreadAlerts;
  }, [
    activeAnnouncements,
    activeProfile.approvalStatus,
    announcements,
    inboxRole,
    inboxUser.id,
    notificationActionStore,
    staffNotificationAlerts,
  ]);

  const selectedAnnouncement = useMemo(() => {
    const pool =
      mode === 'organizer' ? scopedManagementAnnouncements : announcements;
    const activePool =
      mode === 'organizer' ? scopedActiveAnnouncements : activeAnnouncements;
    return (
      pool.find((a) => a.id === selectedAnnouncementId) ??
      activePool[0] ??
      pool[0]
    );
  }, [
    activeAnnouncements,
    announcements,
    mode,
    scopedActiveAnnouncements,
    scopedManagementAnnouncements,
    selectedAnnouncementId,
  ]);

  const handleInspectAnnouncement = (id: string) => {
    setSelectedAnnouncementId(id);
    setActiveRoute('delivery-detail');
  };

  const handleCreateNew = () => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    setEditingAnnouncement(null);
    setActiveRoute('composer');
  };

  const handleEditAnnouncement = (ann: Announcement) => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    if (isAnnouncementLockedBySuperAdmin(ann)) {
      showToast(
        'This notice was deleted by a Super Admin and cannot be edited by an Organizer.'
      );
      return;
    }
    if (
      activeRole !== 'Super Admin' &&
      ann.senderId &&
      activeProfileUserId &&
      ann.senderId !== activeProfileUserId
    ) {
      showToast('Organizers can only edit notices they created.');
      return;
    }
    setEditingAnnouncement(ann);
    setActiveRoute('composer');
  };

  const handleDuplicateAnnouncement = (ann: Announcement) => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    const duplicate: Announcement = {
      ...ann,
      id: `ann-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      title: `${ann.title} (Copy)`,
      senderId: activeProfileUserId || undefined,
      senderName: activeProfile.fullName,
      senderRole: activeRole,
      status: 'Draft',
      publishedAt: undefined,
      totalRecipients: 0,
      deliveredCount: 0,
      failedCount: 0,
      pendingCount: 0,
      readCount: 0,
      clickCount: 0,
      channelBreakdown: [],
      trashedAt: undefined,
      trashedBy: undefined,
      trashedById: undefined,
    };
    setEditingAnnouncement(duplicate);
    setActiveRoute('composer');
  };

  const isAnnouncementLockedBySuperAdmin = (ann: Announcement): boolean => {
    if (activeRole === 'Super Admin') return false;
    if (ann.trashedByRole === 'Super Admin' || ann.senderRole === 'Super Admin') {
      return true;
    }
    if (ann.trashedById) {
      const deleter = profileState.profiles.find(
        (p) => p.userId === ann.trashedById
      );
      if (deleter?.role === 'Super Admin') return true;
    }
    if (ann.senderId) {
      const author = profileState.profiles.find(
        (p) => p.userId === ann.senderId
      );
      if (author?.role === 'Super Admin') return true;
    }
    return false;
  };

  const handleDeleteAnnouncement = async (
    id: string
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg = 'You do not have permission to delete announcements.';
      showToast(msg);
      return msg;
    }
    const target = announcements.find((a) => a.id === id);
    if (!target) return 'Announcement not found.';
    if (
      activeRole !== 'Super Admin' &&
      target.senderId &&
      activeProfileUserId &&
      target.senderId !== activeProfileUserId
    ) {
      const msg =
        'Organizers can only delete notices they created. Contact a Super Admin to delete another author’s notice.';
      showToast(msg);
      return msg;
    }

    const actor = getProfileActor();
    const trashedAt = new Date().toISOString();

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        await rpcSoftDeleteAnnouncement(id, '');
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not delete announcement: ${msg}`);
        return msg;
      }
    }

    setAnnouncements((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              trashedAt,
              trashedBy: actor.actorName,
              trashedById: activeProfileUserId || actor.actorId,
              trashedByRole: activeRole,
            }
          : a
      )
    );
    setStaffNotificationAlerts((prev) =>
      prev.map((item) =>
        item.announcementId === id
          ? {
              ...item,
              isDeleted: true,
              deletedAt: trashedAt,
              isArchived: false,
              archivedAt: null,
              deletedBySuperAdmin: activeRole === 'Super Admin',
              deletedBy: actor.actorId,
              deletedByName: actor.actorName,
            }
          : item
      )
    );

    if (!isSupabaseConfigured) {
      const localAudit: AnnouncementAuditLog = {
        id: `ann-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        announcementId: target.id,
        announcementTitle: target.title,
        action: 'soft_deleted',
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: activeRole,
        notes: 'Moved to Notification Trash Bin for all users',
        createdAt: trashedAt,
      };
      setProfileState((prev) => ({
        ...prev,
        announcementAuditLogs: [
          localAudit,
          ...(prev.announcementAuditLogs ?? []),
        ].slice(0, 500),
      }));
    } else {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('retention');
    }

    if (selectedAnnouncementId === id) {
      const next = activeAnnouncements.find((a) => a.id !== id);
      if (next) setSelectedAnnouncementId(next.id);
    }
    showToast(
      activeRole === 'Super Admin'
        ? 'Notification moved to Recycle Bin and hidden for all users.'
        : 'Announcement moved to Notification Trash Bin.'
    );
    return null;
  };

  const handleRestoreAnnouncement = async (
    id: string
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg = 'You do not have permission to restore announcements.';
      showToast(msg);
      return msg;
    }
    const target = announcements.find((a) => a.id === id);
    if (!target) return 'Announcement not found.';
    if (isAnnouncementLockedBySuperAdmin(target)) {
      const msg =
        'This notice was deleted by a Super Admin and can only be restored by a Super Admin.';
      showToast(msg);
      return msg;
    }
    if (
      activeRole !== 'Super Admin' &&
      target.senderId &&
      activeProfileUserId &&
      target.senderId !== activeProfileUserId
    ) {
      const msg =
        'Organizers can only restore notices they created. Contact a Super Admin to restore this notice.';
      showToast(msg);
      return msg;
    }

    const actor = getProfileActor();
    const restoredAt = new Date().toISOString();

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        await rpcRestoreAnnouncement(id, '');
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not restore announcement: ${msg}`);
        return msg;
      }
    }

    setAnnouncements((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              trashedAt: undefined,
              trashedBy: undefined,
              trashedById: undefined,
              trashedByRole: undefined,
              restoredAt,
              restoredBy: actor.actorName,
            }
          : a
      )
    );
    setStaffNotificationAlerts((prev) =>
      prev.map((item) =>
        item.announcementId === id
          ? {
              ...item,
              isDeleted: false,
              deletedAt: null,
              deletedBySuperAdmin: false,
              deletedBy: null,
              deletedByName: '',
            }
          : item
      )
    );
    if (activeProfileUserId) {
      const currentPersonal =
        notificationActionStoreRef.current.byUserId[activeProfileUserId]?.[id];
      if (currentPersonal?.deleted) {
        handleUpdateNotificationAction(
          activeProfileUserId,
          id,
          { deleted: false, deletedAt: null, archived: false },
          'restored'
        );
      }
    }

    if (!isSupabaseConfigured) {
      const localAudit: AnnouncementAuditLog = {
        id: `ann-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        announcementId: target.id,
        announcementTitle: target.title,
        action: 'restored',
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: activeRole,
        notes: 'Restored from Notification Trash Bin',
        createdAt: restoredAt,
      };
      setProfileState((prev) => ({
        ...prev,
        announcementAuditLogs: [
          localAudit,
          ...(prev.announcementAuditLogs ?? []),
        ].slice(0, 500),
      }));
    } else {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('retention');
    }

    showToast('Announcement restored for all recipients.');
    return null;
  };

  const handlePermanentDeleteAnnouncement = async (
    id: string
  ): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg = 'You do not have permission to permanently delete announcements.';
      showToast(msg);
      return msg;
    }
    const target = announcements.find((a) => a.id === id);
    if (!target) return 'Announcement not found.';
    if (isAnnouncementLockedBySuperAdmin(target)) {
      const msg =
        'This notice was deleted by a Super Admin and can only be permanently purged by a Super Admin.';
      showToast(msg);
      return msg;
    }
    if (
      activeRole !== 'Super Admin' &&
      target.senderId &&
      activeProfileUserId &&
      target.senderId !== activeProfileUserId
    ) {
      const msg =
        'Organizers can only permanently delete notices they created. Contact a Super Admin to delete another author’s notice.';
      showToast(msg);
      return msg;
    }

    const actor = getProfileActor();
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        await rpcPermanentDeleteAnnouncement(id, '');
      } catch (error) {
        const msg = getSupabaseFailureMessage(error);
        showToast(`Could not permanently delete announcement: ${msg}`);
        return msg;
      }
    }

    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    setStaffNotificationAlerts((prev) =>
      prev.filter((item) => item.announcementId !== id)
    );
    setDeliveries((prev) => prev.filter((d) => d.announcementId !== id));
    setActivityFeed((prev) => prev.filter((entry) => entry.announcementId !== id));

    if (!isSupabaseConfigured) {
      const localAudit: AnnouncementAuditLog = {
        id: `ann-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        announcementId: target.id,
        announcementTitle: target.title,
        action: 'permanently_deleted',
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: activeRole,
        notes: 'Permanently deleted',
        createdAt: nowIso,
      };
      setProfileState((prev) => ({
        ...prev,
        announcementAuditLogs: [
          localAudit,
          ...(prev.announcementAuditLogs ?? []),
        ].slice(0, 500),
      }));
    } else {
      void Promise.all([
        loadCloudAnnouncementsState(),
        loadCloudStaffAlertsState(),
        loadCloudDeliveriesState(),
        loadCloudRetentionState(),
      ]);
      broadcastWorkspaceSync('announcements');
      broadcastWorkspaceSync('notifications');
      broadcastWorkspaceSync('deliveries');
      broadcastWorkspaceSync('retention');
    }

    if (selectedAnnouncementId === id) {
      const next = activeAnnouncements.find((a) => a.id !== id);
      if (next) setSelectedAnnouncementId(next.id);
    }
    showToast('Announcement permanently deleted across all users.');
    return null;
  };

  const handleEmptyAnnouncementTrash = async (): Promise<string | null> => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      const msg = 'You do not have permission to empty announcement trash.';
      showToast(msg);
      return msg;
    }
    const trashedItems = announcements.filter((a) => Boolean(a.trashedAt));
    if (trashedItems.length === 0) return null;

    const allowedItems = trashedItems.filter(
      (a) =>
        activeRole === 'Super Admin' ||
        (!isAnnouncementLockedBySuperAdmin(a) &&
          (!a.senderId ||
            !activeProfileUserId ||
            a.senderId === activeProfileUserId))
    );
    if (allowedItems.length === 0) {
      const msg =
        'No trashed announcements you have permission to permanently delete.';
      showToast(msg);
      return msg;
    }

    const succeededIds = new Set<string>();
    let firstError: string | null = null;

    if (isSupabaseConfigured && supabase && cloudUserId) {
      for (const item of allowedItems) {
        try {
          await rpcPermanentDeleteAnnouncement(
            item.id,
            'Emptied Notification Trash Bin'
          );
          succeededIds.add(item.id);
        } catch (error) {
          if (!firstError) firstError = getSupabaseFailureMessage(error);
        }
      }
    } else {
      for (const item of allowedItems) succeededIds.add(item.id);
    }

    if (succeededIds.size > 0) {
      setAnnouncements((prev) => prev.filter((a) => !succeededIds.has(a.id)));
      setStaffNotificationAlerts((prev) =>
        prev.filter((item) => !succeededIds.has(item.announcementId))
      );
      setDeliveries((prev) =>
        prev.filter((d) => !succeededIds.has(d.announcementId))
      );
      setActivityFeed((prev) =>
        prev.filter((entry) => !succeededIds.has(entry.announcementId))
      );
      if (isSupabaseConfigured) {
        void Promise.all([
          loadCloudAnnouncementsState(),
          loadCloudStaffAlertsState(),
          loadCloudDeliveriesState(),
          loadCloudRetentionState(),
        ]);
        broadcastWorkspaceSync('announcements');
        broadcastWorkspaceSync('notifications');
        broadcastWorkspaceSync('deliveries');
        broadcastWorkspaceSync('retention');
      }
    }

    if (firstError) {
      showToast(
        `Deleted ${succeededIds.size}/${allowedItems.length} notices. Error: ${firstError}`
      );
      return firstError;
    }

    showToast(
      `Permanently deleted ${succeededIds.size} trashed announcement${succeededIds.size === 1 ? '' : 's'}.`
    );
    return null;
  };

  const handleSaveAnnouncement = async (
    saved: Announcement,
    targetStatus: DeliveryStatus
  ) => {
    if (!canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)) {
      return;
    }
    const existingAnn = announcements.find((a) => a.id === saved.id);
    if (existingAnn && isAnnouncementLockedBySuperAdmin(existingAnn)) {
      showToast(
        'This notice was deleted by a Super Admin and cannot be modified by an Organizer.'
      );
      return;
    }
    const isEdit = Boolean(existingAnn);
    const enrichedSaved: Announcement = {
      ...saved,
      senderId: saved.senderId || activeProfileUserId || undefined,
      senderName: saved.senderName || activeProfile.fullName,
      senderRole: saved.senderRole || activeRole,
    };

    if (targetStatus === 'Delivered') {
      selfDispatchedAnnouncementIdsRef.current.add(enrichedSaved.id);
      seenNotificationKeysRef.current.add(`ann-id:${enrichedSaved.id}`);
      seenNotificationKeysRef.current.add(
        `ann:${enrichedSaved.id}:${enrichedSaved.publishedAt || enrichedSaved.createdAt}`
      );
      const evtType: NotificationSoundEventType =
        enrichedSaved.priority === 'Emergency' || enrichedSaved.priority === 'High'
          ? 'high_priority'
          : enrichedSaved.type === 'Emergency Alert'
            ? 'system_alert'
            : enrichedSaved.type === 'General'
              ? 'general'
              : 'announcement';
      const selfMsg =
        enrichedSaved.summary ||
        enrichedSaved.body.slice(0, 140) ||
        `${enrichedSaved.senderName} published a new update.`;
      seenToastSignaturesRef.current.add(
        `${evtType}::${enrichedSaved.title.trim()}::${selfMsg.trim()}`
      );
    }

    setAnnouncements((prev) => {
      const exists = prev.some((a) => a.id === enrichedSaved.id);
      if (exists) {
        return prev.map((a) => (a.id === enrichedSaved.id ? enrichedSaved : a));
      }
      return [enrichedSaved, ...prev];
    });

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        await saveCloudAnnouncements([enrichedSaved], cloudUserId);
        const auditAction =
          targetStatus === 'Delivered' && !isEdit
            ? 'published'
            : isEdit
              ? 'updated'
              : 'created';
        await rpcLogAnnouncementAudit(
          enrichedSaved.id,
          enrichedSaved.title,
          auditAction,
          `Saved as ${targetStatus}`
        );
        if (targetStatus === 'Delivered') {
          await rpcDispatchAnnouncementDeliveries(enrichedSaved.id);
          await loadCloudDeliveriesState();
          broadcastWorkspaceSync('deliveries');
        }
        await loadCloudAnnouncementsState();
        broadcastWorkspaceSync('announcements');
      } catch (error: unknown) {
        showToast(
          `Could not save announcement to Supabase: ${getSupabaseFailureMessage(error)}`
        );
      }
    } else if (targetStatus === 'Delivered') {
      const nowIso = new Date().toISOString();
      const targetUserIds = new Set(enrichedSaved.targeting.targetUserIds ?? []);
      const matchingProfiles = managedProfiles.filter((profile) => {
        if (profile.isDeleted || profile.accountStatus !== 'Active') return false;
        if (targetUserIds.size > 0) return targetUserIds.has(profile.userId);
        if (enrichedSaved.targeting.everyoneAttending) return true;
        return enrichedSaved.targeting.roles.includes(profile.role as UserRole);
      });
      const localLogs: NotificationDelivery[] = [];
      for (const recipient of matchingProfiles) {
        for (const ch of enrichedSaved.channels) {
          const isInApp = ch === 'In-App';
          localLogs.push({
            id: `del-${enrichedSaved.id}-${recipient.userId}-${ch}-${Date.now()}`,
            announcementId: enrichedSaved.id,
            recipientId: recipient.userId,
            recipientName: recipient.fullName,
            recipientRole: recipient.role as UserRole,
            recipientContact:
              ch === 'SMS'
                ? recipient.phone || recipient.email || 'No phone on file'
                : recipient.email || 'In-App session',
            recipientEmail: recipient.email,
            recipientPhone: recipient.phone,
            channel: ch,
            status: isInApp ? 'Delivered' : 'Gateway Not Configured',
            gatewayProvider: isInApp ? 'baust-in-app' : `${ch.toLowerCase().replaceAll(' ', '_')}_unconfigured`,
            errorCode: isInApp ? undefined : 'GATEWAY_NOT_CONFIGURED',
            errorMessage: isInApp
              ? undefined
              : `${ch} delivery gateway is not configured in local mode.`,
            attemptCount: 1,
            lastAttemptAt: nowIso,
            deliveredAt: isInApp ? nowIso : undefined,
          });
        }
      }
      if (localLogs.length > 0) {
        setDeliveries((prev) => [
          ...localLogs,
          ...prev.filter((d) => d.announcementId !== enrichedSaved.id),
        ]);
      }
    }

    setEditingAnnouncement(null);
    setSelectedAnnouncementId(enrichedSaved.id);
    setActiveRoute(targetStatus === 'Draft' ? 'announcements' : 'delivery-detail');

    const label =
      targetStatus === 'Draft'
        ? 'Saved announcement draft.'
        : targetStatus === 'Scheduled'
          ? 'Announcement scheduled (GMT+6).'
          : 'Notice published and dispatched.';
    showToast(label);
  };

  const handlePublishScheduledNow = async (announcementId: string) => {
    const existingAnnouncement = announcements.find(
      (a) => a.id === announcementId
    );
    if (!existingAnnouncement) return;
    if (
      activeRole !== 'Super Admin' &&
      existingAnnouncement.senderId &&
      activeProfileUserId &&
      existingAnnouncement.senderId !== activeProfileUserId
    ) {
      showToast('Organizers can only dispatch notices they created.');
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedAnnouncement: Announcement = {
      ...existingAnnouncement,
      status: 'Delivered',
      publishedAt: nowIso,
      pendingCount: 0,
    };
    selfDispatchedAnnouncementIdsRef.current.add(updatedAnnouncement.id);
    seenNotificationKeysRef.current.add(`ann-id:${updatedAnnouncement.id}`);
    seenNotificationKeysRef.current.add(
      `ann:${updatedAnnouncement.id}:${updatedAnnouncement.publishedAt || updatedAnnouncement.createdAt}`
    );
    setAnnouncements((prev) =>
      prev.map((a) => (a.id === announcementId ? updatedAnnouncement : a))
    );
    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        await saveCloudAnnouncements([updatedAnnouncement], cloudUserId);
        await rpcLogAnnouncementAudit(
          updatedAnnouncement.id,
          updatedAnnouncement.title,
          'published',
          'Published scheduled announcement immediately'
        );
        await rpcDispatchAnnouncementDeliveries(updatedAnnouncement.id);
        await Promise.all([
          loadCloudAnnouncementsState(),
          loadCloudDeliveriesState(),
        ]);
        broadcastWorkspaceSync('deliveries');
        broadcastWorkspaceSync('announcements');
      } catch (error: unknown) {
        showToast(
          `Could not dispatch notice via Supabase: ${getSupabaseFailureMessage(error)}`
        );
        return;
      }
    }
    showToast('Notice dispatched and published.');
  };

  const handleRetryDelivery = async (deliveryId: string) => {
    const target = deliveries.find((d) => d.id === deliveryId);
    if (
      !target ||
      (target.status !== 'Failed' &&
        target.status !== 'Pending' &&
        target.status !== 'Gateway Not Configured')
    ) {
      return;
    }
    const parentAnn = announcements.find((a) => a.id === target.announcementId);
    if (
      activeRole !== 'Super Admin' &&
      parentAnn?.senderId &&
      activeProfileUserId &&
      parentAnn.senderId !== activeProfileUserId
    ) {
      showToast('Organizers can only retry deliveries for their own notices.');
      return;
    }

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        const summary = await rpcRetryFailedDeliveries(
          target.announcementId,
          deliveryId
        );
        await Promise.all([
          loadCloudDeliveriesState(),
          loadCloudAnnouncementsState(),
        ]);
        broadcastWorkspaceSync('deliveries');
        broadcastWorkspaceSync('announcements');
        if (summary.deliveredCount > 0) {
          showToast(
            `Retry delivered ${target.recipientName} via ${target.channel}.`
          );
        } else if (summary.notConfiguredCount > 0) {
          showToast(
            `${target.channel} gateway is not configured on the backend yet (status recorded).`
          );
        } else {
          showToast(`Retry logged for ${target.recipientName}.`);
        }
      } catch (error: unknown) {
        showToast(
          `Could not retry delivery: ${getSupabaseFailureMessage(error)}`
        );
      }
      return;
    }

    const nowIso = new Date().toISOString();
    const isInApp = target.channel === 'In-App';
    const nextStatus = isInApp ? 'Delivered' : 'Gateway Not Configured';
    setDeliveries((prev) =>
      prev.map((d) =>
        d.id === deliveryId
          ? {
              ...d,
              status: nextStatus,
              errorCode: isInApp ? undefined : 'GATEWAY_NOT_CONFIGURED',
              errorMessage: isInApp
                ? undefined
                : `${target.channel} gateway is not configured in local mode.`,
              attemptCount: d.attemptCount + 1,
              lastAttemptAt: nowIso,
              deliveredAt: isInApp ? nowIso : undefined,
            }
          : d
      )
    );
    showToast(
      isInApp
        ? `Delivered to ${target.recipientName}.`
        : `${target.channel} gateway is not configured in local mode.`
    );
  };

  const handleRetryAllFailedForAnnouncement = async (announcementId: string) => {
    const parentAnn = announcements.find((a) => a.id === announcementId);
    if (
      activeRole !== 'Super Admin' &&
      parentAnn?.senderId &&
      activeProfileUserId &&
      parentAnn.senderId !== activeProfileUserId
    ) {
      showToast('Organizers can only retry deliveries for their own notices.');
      return;
    }

    if (isSupabaseConfigured && supabase && cloudUserId) {
      try {
        const summary = await rpcRetryFailedDeliveries(announcementId);
        await Promise.all([
          loadCloudDeliveriesState(),
          loadCloudAnnouncementsState(),
        ]);
        broadcastWorkspaceSync('deliveries');
        broadcastWorkspaceSync('announcements');
        if (summary.retriedCount === 0) {
          showToast('No retryable failed or pending deliveries found.');
          return;
        }
        if (summary.deliveredCount > 0 && summary.notConfiguredCount === 0) {
          showToast(`Retried and delivered ${summary.deliveredCount} dispatch(es).`);
        } else {
          showToast(
            `Processed ${summary.retriedCount} retries: ${summary.deliveredCount} delivered, ${summary.notConfiguredCount} unconfigured gateway.`
          );
        }
      } catch (error: unknown) {
        showToast(
          `Could not execute batch retry: ${getSupabaseFailureMessage(error)}`
        );
      }
      return;
    }

    const targets = deliveries.filter(
      (d) =>
        d.announcementId === announcementId &&
        (d.status === 'Failed' || d.status === 'Pending')
    );
    if (targets.length === 0) return;
    const nowIso = new Date().toISOString();
    setDeliveries((prev) =>
      prev.map((d) => {
        if (
          d.announcementId !== announcementId ||
          (d.status !== 'Failed' && d.status !== 'Pending')
        ) {
          return d;
        }
        const isInApp = d.channel === 'In-App';
        return {
          ...d,
          status: isInApp ? 'Delivered' : 'Gateway Not Configured',
          errorCode: isInApp ? undefined : 'GATEWAY_NOT_CONFIGURED',
          errorMessage: isInApp
            ? undefined
            : `${d.channel} gateway is not configured in local mode.`,
          attemptCount: d.attemptCount + 1,
          lastAttemptAt: nowIso,
          deliveredAt: isInApp ? nowIso : undefined,
        };
      })
    );
    showToast(`Processed ${targets.length} delivery retry attempts.`);
  };

  const handleUpsertRoom = async (params: {
    id?: string | null;
    name: string;
    building: string;
    capacity: number | null;
    isActive: boolean;
  }): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can manage campus rooms.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminUpsertRoom(params);
        await loadCloudRoomsState();
        broadcastWorkspaceSync('rooms');
        showToast(params.id ? `Updated room "${params.name}".` : `Created room "${params.name}".`);
        return null;
      } catch (error) {
        return getSupabaseFailureMessage(error);
      }
    }
    const nowIso = new Date().toISOString();
    if (params.id) {
      setRooms((prev) =>
        prev.map((r) =>
          r.id === params.id
            ? {
                ...r,
                name: params.name,
                building: params.building,
                capacity: params.capacity,
                isActive: params.isActive,
                updatedAt: nowIso,
              }
            : r
        )
      );
    } else {
      setRooms((prev) => [
        ...prev,
        {
          id: `room-${Date.now()}`,
          name: params.name,
          building: params.building,
          capacity: params.capacity,
          isActive: params.isActive,
          createdBy: activeProfileUserId || null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ]);
    }
    showToast(params.id ? `Updated room "${params.name}".` : `Created room "${params.name}".`);
    return null;
  };

  const handleToggleRoomActive = async (
    roomId: string,
    isActive: boolean
  ): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can change room availability.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminToggleRoomActive(roomId, isActive);
        await loadCloudRoomsState();
        broadcastWorkspaceSync('rooms');
        showToast(isActive ? 'Room enabled.' : 'Room disabled.');
        return null;
      } catch (error) {
        return getSupabaseFailureMessage(error);
      }
    }
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, isActive } : r))
    );
    showToast(isActive ? 'Room enabled.' : 'Room disabled.');
    return null;
  };

  const handleDeleteRoom = async (roomId: string): Promise<string | null> => {
    if (activeRole !== 'Super Admin') {
      return 'Only a Super Admin can delete rooms.';
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await rpcSuperAdminDeleteRoom(roomId);
        await loadCloudRoomsState();
        broadcastWorkspaceSync('rooms');
        showToast('Room deleted.');
        return null;
      } catch (error) {
        return getSupabaseFailureMessage(error);
      }
    }
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
    showToast('Room deleted.');
    return null;
  };

  // Real-time Participant Quick Actions & Staff Operations Handlers
  const handleSendOrganizerMessage = async (
    recipientId: string | null,
    subject: string,
    body: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to send messages to organizers.';
    }
    try {
      await rpcSubmitOrganizerMessage(recipientId, subject, body);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast('Message delivered to the organizer team.');
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const handleReplyOrganizerMessage = async (
    threadId: string,
    body: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to reply to messages.';
    }
    try {
      await rpcReplyOrganizerMessage(threadId, body);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast('Reply sent.');
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const handleMarkOrganizerThreadRead = async (
    threadId: string
  ): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      await rpcMarkOrganizerThreadRead(threadId);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
    } catch (error) {
      console.warn('Could not mark thread read:', error);
    }
  };

  const handleSubmitIncidentReport = async (
    category: string,
    location: string,
    severity: IncidentSeverity,
    description: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to submit incident reports.';
    }
    try {
      await rpcSubmitIncidentReport(category, location, severity, description);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast('Incident report logged for the organizing desk.');
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const handleUpdateIncidentReport = async (
    incidentId: string,
    status: IncidentStatus,
    resolutionNotes: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to update incident reports.';
    }
    try {
      await rpcStaffUpdateIncidentReport(incidentId, status, resolutionNotes);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast(`Incident updated to ${status}.`);
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const handleSubmitInfoRequest = async (
    topic: string,
    question: string
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to submit event info requests.';
    }
    try {
      await rpcSubmitEventInfoRequest(topic, question);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast('Event info request submitted.');
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const handleRespondEventInfoRequest = async (
    requestId: string,
    responseText: string,
    status: InfoRequestStatus
  ): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return 'Connect to Supabase to respond to event info requests.';
    }
    try {
      await rpcStaffRespondEventInfoRequest(requestId, responseText, status);
      await loadCloudOperationsState();
      broadcastWorkspaceSync('ops');
      showToast('Official response published to requester.');
      return null;
    } catch (error) {
      return getSupabaseFailureMessage(error);
    }
  };

  const persistCloudNotificationActions = (
    userId: string,
    notificationIds: string[],
    store: NotificationActionStore
  ) => {
    if (!supabase || userId !== cloudUserId) return;
    for (const notificationId of new Set(notificationIds)) {
      const state = store.byUserId[userId]?.[notificationId];
      if (!state) continue;
      const events = store.events.filter(
        (event) =>
          event.userId === userId && event.notificationId === notificationId
      );
      void saveCloudNotificationAction(
        userId,
        notificationId,
        state,
        events
      ).catch((error: unknown) => {
        if (isSigningOutRef.current) return;
        const message = getSupabaseFailureMessage(error);
        showToast(`Could not sync notification actions: ${message}`);
      });
    }
  };

  const handleToggleRead = (
    announcementId: string,
    role: WorkspaceRole,
    nextRead: boolean,
    userId: string
  ) => {
    const currentStore = notificationActionStoreRef.current;
    const previousState =
      currentStore.byUserId[userId]?.[announcementId] ??
      createDefaultPersonalNotificationState();
    const nextState: NotificationActionStore = {
      ...currentStore,
      byUserId: {
        ...currentStore.byUserId,
        [userId]: {
          ...currentStore.byUserId[userId],
          [announcementId]: {
            ...previousState,
            read: nextRead,
          },
        },
      },
      events: [
        {
          id: `notification-action-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          userId,
          notificationId: announcementId,
          action: nextRead ? ('read' as const) : ('unread' as const),
          occurredAt: new Date().toISOString(),
        },
        ...currentStore.events,
      ].slice(0, 5000),
    };
    if (!isSupabaseConfigured) {
      try {
        saveNotificationActionStore(nextState);
      } catch {
        showToast('Could not save your notification status. Check browser storage.');
        return;
      }
    }
    notificationActionStoreRef.current = nextState;
    setNotificationActionStore(nextState);
    persistCloudNotificationActions(userId, [announcementId], nextState);

    setAnnouncements((prev) =>
      prev.map((ann) => {
        if (ann.id !== announcementId) return ann;
        const wasRead =
          ann.isReadByUserId?.[userId] ??
          ann.isReadByCurrentRole?.[role] ??
          false;
        const delta = nextRead && !wasRead ? 1 : !nextRead && wasRead ? -1 : 0;

        return {
          ...ann,
          readCount: Math.max(0, ann.readCount + delta),
          isReadByUserId: {
            ...(ann.isReadByUserId ?? {}),
            [userId]: nextRead,
          },
          isReadByCurrentRole: {
            ...(ann.isReadByCurrentRole ?? {}),
            [role]: nextRead,
          },
        };
      })
    );
  };

  const handleUpdateNotificationAction = (
    userId: string,
    notificationId: string,
    patch: Partial<PersonalNotificationState>,
    action: NotificationActionName,
    detail?: string
  ) => {
    const nowIso = new Date().toISOString();
    const normalizedPatch: Partial<PersonalNotificationState> = {
      ...patch,
      ...(typeof patch.deleted === 'boolean' && patch.deletedAt === undefined
        ? { deletedAt: patch.deleted ? nowIso : null }
        : {}),
      ...(typeof patch.archived === 'boolean' && patch.archivedAt === undefined
        ? { archivedAt: patch.archived ? nowIso : null }
        : {}),
    };
    const currentStore = notificationActionStoreRef.current;
    const previous =
      currentStore.byUserId[userId]?.[notificationId] ??
      createDefaultPersonalNotificationState();
    const event = {
      id: `notification-action-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId,
      notificationId,
      action,
      occurredAt: nowIso,
      detail,
    };
    const nextState: NotificationActionStore = {
      ...currentStore,
      byUserId: {
        ...currentStore.byUserId,
        [userId]: {
          ...currentStore.byUserId[userId],
          [notificationId]: { ...previous, ...normalizedPatch },
        },
      },
      events: [event, ...currentStore.events].slice(0, 5000),
    };
    if (!isSupabaseConfigured) {
      try {
        saveNotificationActionStore(nextState);
      } catch {
        showToast('Could not save this notification action. Check browser storage.');
        return;
      }
    }
    notificationActionStoreRef.current = nextState;
    setNotificationActionStore(nextState);
    persistCloudNotificationActions(userId, [notificationId], nextState);
  };

  const handleBulkUpdateNotificationActions = (
    userId: string,
    notificationIds: string[],
    patch: Partial<PersonalNotificationState>,
    action: NotificationActionName,
    role: WorkspaceRole = inboxRole
  ) => {
    if (notificationIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const normalizedPatch: Partial<PersonalNotificationState> = {
      ...patch,
      ...(typeof patch.deleted === 'boolean' && patch.deletedAt === undefined
        ? { deletedAt: patch.deleted ? nowIso : null }
        : {}),
      ...(typeof patch.archived === 'boolean' && patch.archivedAt === undefined
        ? { archivedAt: patch.archived ? nowIso : null }
        : {}),
    };
    const currentStore = notificationActionStoreRef.current;
    const userNotifications = {
      ...currentStore.byUserId[userId],
    };
    const events = [...currentStore.events];
    const changedIds = new Set(notificationIds);
    for (const notificationId of notificationIds) {
      const previous =
        userNotifications[notificationId] ??
        createDefaultPersonalNotificationState();
      userNotifications[notificationId] = { ...previous, ...normalizedPatch };
      events.unshift({
        id: `notification-action-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId,
        notificationId,
        action,
        occurredAt: nowIso,
      });
    }

    const nextState: NotificationActionStore = {
      byUserId: {
        ...currentStore.byUserId,
        [userId]: userNotifications,
      },
      events: events.slice(0, 5000),
    };
    if (!isSupabaseConfigured) {
      try {
        saveNotificationActionStore(nextState);
      } catch {
        showToast('Could not save bulk notification actions. Check browser storage.');
        return;
      }
    }
    notificationActionStoreRef.current = nextState;
    setNotificationActionStore(nextState);
    persistCloudNotificationActions(userId, notificationIds, nextState);

    if (typeof patch.read === 'boolean') {
      const nextRead = patch.read;
      setAnnouncements((previous) =>
        previous.map((announcement) => {
          if (!changedIds.has(announcement.id)) return announcement;
          const wasRead =
            announcement.isReadByUserId?.[userId] ??
            announcement.isReadByCurrentRole?.[role] ??
            false;
          const delta =
            nextRead && !wasRead ? 1 : !nextRead && wasRead ? -1 : 0;
          return {
            ...announcement,
            readCount: Math.max(0, announcement.readCount + delta),
            isReadByUserId: {
              ...(announcement.isReadByUserId ?? {}),
              [userId]: nextRead,
            },
            isReadByCurrentRole: {
              ...(announcement.isReadByCurrentRole ?? {}),
              [role]: nextRead,
            },
          };
        })
      );
    }
  };

  const handleRecordNotificationView = (userId: string, notificationId: string) => {
    const previous =
      notificationActionStoreRef.current.byUserId[userId]?.[notificationId] ??
      createDefaultPersonalNotificationState();
    handleUpdateNotificationAction(
      userId,
      notificationId,
      {
        viewCount: previous.viewCount + 1,
        lastOpenedAt: new Date().toISOString(),
      },
      'viewed'
    );
  };

  const handleRecordNotificationReadTime = (
    userId: string,
    notificationId: string,
    seconds: number
  ) => {
    if (seconds <= 0) return;
    const previous =
      notificationActionStoreRef.current.byUserId[userId]?.[notificationId] ??
      createDefaultPersonalNotificationState();
    handleUpdateNotificationAction(
      userId,
      notificationId,
      { readTimeSeconds: previous.readTimeSeconds + seconds },
      'read-time',
      `${seconds} seconds`
    );
  };

  const handleMarkAllRead = (role: WorkspaceRole, userId: string) => {
    const now = new Date().toISOString();
    const currentStore = notificationActionStoreRef.current;
    const nextByUser = {
      ...currentStore.byUserId,
      [userId]: { ...currentStore.byUserId[userId] },
    };
    const events = [...currentStore.events];
    const nextAnnouncements = announcements.map((ann) => {
      if (!isAnnouncementVisibleToRole(ann, role)) return ann;
      const previous =
        nextByUser[userId][ann.id] ??
        createDefaultPersonalNotificationState();
      if (previous.deleted || previous.archived) return ann;
      nextByUser[userId][ann.id] = { ...previous, read: true };
      events.unshift({
        id: `notification-action-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId,
        notificationId: ann.id,
        action: 'read',
        occurredAt: now,
      });
      const wasRead =
        ann.isReadByUserId?.[userId] ??
        ann.isReadByCurrentRole?.[role] ??
        false;
      return {
        ...ann,
        readCount: wasRead ? ann.readCount : ann.readCount + 1,
        isReadByUserId: {
          ...(ann.isReadByUserId ?? {}),
          [userId]: true,
        },
        isReadByCurrentRole: {
          ...(ann.isReadByCurrentRole ?? {}),
          [role]: true,
        },
      };
    });
    const nextState: NotificationActionStore = {
      byUserId: nextByUser,
      events: events.slice(0, 5000),
    };
    if (!isSupabaseConfigured) {
      try {
        saveNotificationActionStore(nextState);
      } catch {
        showToast('Could not mark notifications read. Check browser storage.');
        return;
      }
    }
    notificationActionStoreRef.current = nextState;
    setNotificationActionStore(nextState);
    persistCloudNotificationActions(
      userId,
      nextAnnouncements
        .filter((announcement) => isAnnouncementVisibleToRole(announcement, role))
        .map((announcement) => announcement.id),
      nextState
    );
    setAnnouncements(nextAnnouncements);
    setStaffNotificationAlerts((prev) =>
      prev.map((item) =>
        item.userId === userId && !item.isDeleted && !item.isArchived
          ? { ...item, isRead: true, readAt: now }
          : item
      )
    );
    if (isSupabaseConfigured && supabase) {
      void rpcMarkAllMyNotificationsRead().catch(() => {});
    }
    showToast(`Marked all notices read for ${role}.`);
  };

  const handleTrackClick = (
    announcementId: string,
    attachmentId?: string,
    attachmentAction: 'view' | 'download' = 'download'
  ) => {
    setAnnouncements((prev) =>
      prev.map((ann) => {
        if (ann.id !== announcementId) return ann;
        return {
          ...ann,
          clickCount: ann.clickCount + 1,
          attachments: attachmentId
            ? ann.attachments.map((att) =>
                att.id === attachmentId
                  ? {
                      ...att,
                      viewCount:
                        (att.viewCount ?? 0) +
                        (attachmentAction === 'view' ? 1 : 0),
                      downloadCount:
                        att.downloadCount +
                        (attachmentAction === 'download' ? 1 : 0),
                    }
                  : att
              )
            : ann.attachments,
        };
      })
    );
  };

  const toastBanner = toastMessage ? (
    <div
      role="status"
      className="toast-enter fixed bottom-5 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] sm:max-w-xl -translate-x-1/2 items-start sm:items-center gap-2.5 rounded-xl border border-emerald-800 bg-[#042419] dark:bg-[#06291D] dark:border-emerald-700/70 px-4 py-2.5 text-xs font-medium text-white shadow-xl"
    >
      <CheckCircle2
        className="mt-0.5 sm:mt-0 h-4 w-4 text-emerald-400 shrink-0"
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 break-words leading-relaxed">{toastMessage}</span>
      <button
        type="button"
        onClick={() => setToastMessage(null)}
        aria-label="Dismiss notification"
        className="ml-1 shrink-0 text-emerald-200/70 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  const handleSignOut = async () => {
    isSigningOutRef.current = true;
    authActivationRequestRef.current += 1;
    try {
      if (supabase) {
        await rpcEndMyActiveSession().catch(() => {});
        clearAuthenticatedWorkspaceState();
        setShowLoginPage(true);
        const { error } = await supabase.auth.signOut();
        if (
          error &&
          !error.message.toLowerCase().includes('session missing') &&
          !error.message.toLowerCase().includes('auth session missing')
        ) {
          showToast(`Could not sign out of Supabase: ${error.message}`);
        }
        return;
      }
      clearAuthenticatedWorkspaceState();
      setShowLoginPage(true);
    } finally {
      isSigningOutRef.current = false;
    }
  };

  if (!cloudAuthReady) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F8F6] px-4 text-sm text-emerald-900 dark:bg-[#02120C] dark:text-emerald-100">
        Connecting securely to Supabase…
      </main>
    );
  }

  if (showLoginPage) {
    return (
      <>
        <LoginPage
          canRegister={isSupabaseConfigured}
          isPasswordRecovery={passwordRecoveryMode}
          onSignIn={handleCredentialSignIn}
          onRegister={handleRegisterUser}
          onRequestPasswordReset={handleRequestPasswordReset}
          onCompletePasswordReset={handleCompletePasswordReset}
        />
        {toastBanner}
      </>
    );
  }

  return (
    <div className="app-shell flex min-w-0 flex-col overflow-hidden bg-[#F4F8F6] text-[#052E1F] dark:bg-[#02120C] dark:text-emerald-50 transition-colors duration-150">
      <TopHeader
        mode={mode}
        activeRole={activeRole}
        approvalStatus={activeProfile.approvalStatus ?? 'Approved'}
        activeAttendeeRoute={activeRoute}
        unreadCount={unreadCount}
        dndEnabled={enterpriseNotificationPrefs.dndEnabled}
        soundSilenced={
          enterpriseNotificationPrefs.muteAll ||
          !enterpriseNotificationPrefs.soundEnabled ||
          enterpriseNotificationPrefs.volume === 0
        }
        isDark={darkMode}
        userName={activeProfile.fullName}
        avatarUrl={activeProfile.photoDataUrl || undefined}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        onToggleDnd={handleToggleDnd}
        onChangeMode={handleChangeMode}
        onNavigateAttendeeRoute={(route) => {
          setInboxTargetNoticeId(null);
          setActiveRoute(route);
        }}
        onOpenLogin={handleSignOut}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onNavigateProfile={handleNavigateProfile}
        onManageProfiles={handleNavigateProfileManagement}
        onNavigateSettings={handleNavigateSettings}
      />

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {mode === 'organizer' &&
          canAccessOrganizerWorkspace(
            activeRole,
            activeProfile.approvalStatus
          ) && (
            <Sidebar
              activeRole={activeRole}
              activeRoute={activeRoute}
              failedDeliveryCount={scopedFailedDeliveryCount}
              unreadNotificationCount={unreadCount}
              pendingRequestCount={pendingRequestCount}
              blockedUserCount={blockedUserCount}
              trashItemCount={scopedTrashItemCount}
              onlineUserCount={onlineUsersCount}
              openOpsCount={openOpsCount}
              mobileOpen={mobileMenuOpen}
              onCloseMobile={() => setMobileMenuOpen(false)}
              onNavigate={(route) => {
                if (route === 'security-settings') {
                  setSettingsSection('security');
                } else if (route === 'system-settings') {
                  setSettingsSection('account');
                }
                setActiveRoute(route);
              }}
              onNavigateSettings={handleNavigateSettings}
            />
          )}

        <main
          ref={mainContentRef}
          className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6">
            <div key={`${mode}-${activeRoute}`} className="page-enter min-w-0">
              {activeRoute === 'profile' ? (
                <UserProfilePage
                  profile={activeProfile}
                  events={profileState.events}
                  loginHistory={profileState.loginHistory}
                  approvalLogs={profileState.approvalLogs ?? []}
                  activityLogs={profileState.activityLogs ?? []}
                  blockedUntil={
                    activeProfileBlock
                      ? activeProfileBlock.expiresAt
                        ? `Blocked until ${new Intl.DateTimeFormat('en-BD', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                            timeZone: 'Asia/Dhaka',
                          }).format(new Date(activeProfileBlock.expiresAt))}`
                        : 'Permanently blocked'
                      : null
                  }
                  passwordResetRequired={profileState.passwordResetRequired.includes(
                    activeProfile.userId
                  )}
                  hasPasswordCredential={
                    isSupabaseConfigured ||
                    Boolean(profileState.credentials[activeProfile.userId]) ||
                    (activeProfile.role === 'Organizer' &&
                      organizerPassword !== null) ||
                    registrationRequests.some(
                      (request) => request.id === activeProfile.userId
                    )
                  }
                  onSave={handleSaveUserProfile}
                  onSaveNotifications={handleSaveProfileNotifications}
                  onOpenNotificationSettings={() =>
                    handleNavigateSettings('notifications')
                  }
                  onChangePassword={(currentPassword, newPassword) =>
                    handleChangeUserPassword(
                      activeProfile.userId,
                      currentPassword,
                      newPassword
                    )
                  }
                  isDark={darkMode}
                  onToggleTheme={() => setDarkMode((prev) => !prev)}
                />
              ) : activeRoute === 'settings' ||
                activeRoute === 'system-settings' ||
                activeRoute === 'security-settings' ? (
                !isSupabaseConfigured &&
                activeRole === 'Organizer' &&
                canAccessOrganizerWorkspace(
                  activeRole,
                  activeProfile.approvalStatus
                ) ? (
                  <SettingsPage
                    profile={organizerProfile}
                    settings={organizerSettings}
                    section={
                      activeRoute === 'security-settings'
                        ? 'security'
                        : settingsSection
                    }
                    isDark={darkMode}
                    hasPassword={
                      organizerPassword !== null ||
                      Boolean(profileState.credentials[DEMO_USERS.Organizer.id])
                    }
                    enterpriseNotificationPrefs={enterpriseNotificationPrefs}
                    onSaveProfile={handleSaveOrganizerProfile}
                    onUpdateSettings={setOrganizerSettings}
                    onUpdateEnterpriseNotificationPrefs={
                      handleUpdateEnterpriseNotificationPrefs
                    }
                    onTestNotificationSound={handleTestNotificationToast}
                    onChangeSection={(nextSection) => {
                      setSettingsSection(nextSection);
                      setActiveRoute(
                        nextSection === 'security'
                          ? 'security-settings'
                          : 'system-settings'
                      );
                    }}
                    onToggleTheme={() => setDarkMode((prev) => !prev)}
                    onPasswordUpdated={handlePasswordUpdated}
                  />
                ) : (
                  <UserSettingsPage
                    profile={activeProfile}
                    section={
                      activeRoute === 'security-settings'
                        ? 'security'
                        : settingsSection
                    }
                    isDark={darkMode}
                    hasPasswordCredential={
                      isSupabaseConfigured ||
                      Boolean(profileState.credentials[activeProfile.userId]) ||
                      registrationRequests.some(
                        (request) => request.id === activeProfile.userId
                      )
                    }
                    enterpriseNotificationPrefs={enterpriseNotificationPrefs}
                    onSaveProfile={handleSaveUserProfile}
                    onUpdateEnterpriseNotificationPrefs={
                      handleUpdateEnterpriseNotificationPrefs
                    }
                    onTestNotificationSound={handleTestNotificationToast}
                    onChangePassword={(currentPassword, newPassword) =>
                      handleChangeUserPassword(
                        activeProfile.userId,
                        currentPassword,
                        newPassword
                      )
                    }
                    onChangeSection={(nextSection) => {
                      setSettingsSection(nextSection);
                      if (mode === 'organizer' && activeRole === 'Super Admin') {
                        setActiveRoute(
                          nextSection === 'security'
                            ? 'security-settings'
                            : 'system-settings'
                        );
                      } else {
                        setActiveRoute('settings');
                      }
                    }}
                    onToggleTheme={() => setDarkMode((prev) => !prev)}
                  />
                )
              ) : mode === 'organizer' &&
                canAccessOrganizerWorkspace(
                  activeRole,
                  activeProfile.approvalStatus
                ) ? (
                <>
                  {activeRoute === 'dashboard' && (
                    <DashboardPage
                      title={
                        activeRole === 'Super Admin'
                          ? 'Super Admin Dashboard'
                          : 'Organizer Dashboard'
                      }
                      announcements={scopedActiveAnnouncements}
                      activityFeed={dashboardActivityFeed}
                      failedCount={scopedFailedDeliveryCount}
                      onlineUsersCount={onlineUsersCount}
                      onlineOrganizersCount={onlineOrganizersCount}
                      onlineParticipantsCount={onlineParticipantsCount}
                      onViewOnlineUsers={() => setActiveRoute('online-users')}
                      onCreateAnnouncement={handleCreateNew}
                      onInspectAnnouncement={handleInspectAnnouncement}
                      onViewAllAnnouncements={() =>
                        setActiveRoute('announcements')
                      }
                    />
                  )}

                  {activeRoute === 'announcements' && (
                    <AnnouncementsPage
                      key={activeRoute}
                      announcements={scopedManagementAnnouncements}
                      rooms={rooms}
                      initialTab="All"
                      activeRole={activeRole}
                      currentUserId={activeProfileUserId}
                      onInspectAnnouncement={handleInspectAnnouncement}
                      onEditAnnouncement={handleEditAnnouncement}
                      onDuplicateAnnouncement={handleDuplicateAnnouncement}
                      onDeleteAnnouncement={handleDeleteAnnouncement}
                      onRestoreAnnouncement={handleRestoreAnnouncement}
                      onPermanentDeleteAnnouncement={
                        handlePermanentDeleteAnnouncement
                      }
                      onEmptyAnnouncementTrash={handleEmptyAnnouncementTrash}
                      onCreateNew={handleCreateNew}
                    />
                  )}

                  {activeRoute === 'inbox' && activeRole === 'Super Admin' && (
                    <UserInboxPage
                      activeRole={activeRole}
                      approvalStatus={activeProfile.approvalStatus ?? 'Approved'}
                      activeUser={inboxUser}
                      announcements={announcements}
                      rooms={rooms}
                      initialSelectedNoticeId={inboxTargetNoticeId}
                      preferences={
                        preferencesByRole[inboxRole] ??
                        createDefaultPreferencesForRole(inboxRole)
                      }
                      notificationStates={
                        notificationActionStore.byUserId[inboxUser.id] ?? {}
                      }
                      notificationEvents={notificationActionStore.events.filter(
                        (event) => event.userId === inboxUser.id
                      )}
                      organizerContacts={organizerContacts}
                      messageThreads={organizerMessages.filter(
                        (thread) => thread.senderId === inboxUser.id
                      )}
                      incidentReports={incidentReports.filter(
                        (report) => report.reporterId === inboxUser.id
                      )}
                      infoRequests={infoRequests.filter(
                        (request) => request.requesterId === inboxUser.id
                      )}
                      presenceByUserId={livePresenceMap}
                      staffNotifications={staffNotificationAlerts.filter(
                        (alert) => alert.userId === inboxUser.id
                      )}
                      notificationRetentionDays={
                        retentionPolicies.find(
                          (p) => p.scope === 'notifications'
                        )?.retentionDays ?? 30
                      }
                      roleChangeLogs={profileState.roleChangeLogs ?? []}
                      approvalLogs={profileState.approvalLogs ?? []}
                      activityLogs={profileState.activityLogs ?? []}
                      enterpriseNotificationPrefs={enterpriseNotificationPrefs}
                      onUpdateEnterpriseNotificationPrefs={
                        handleUpdateEnterpriseNotificationPrefs
                      }
                      onTestNotificationToast={handleTestNotificationToast}
                      onUpdateStaffNotificationState={
                        handleUpdateStaffNotificationState
                      }
                      onNotify={showToast}
                      onSendOrganizerMessage={handleSendOrganizerMessage}
                      onReplyOrganizerMessage={handleReplyOrganizerMessage}
                      onSubmitIncident={handleSubmitIncidentReport}
                      onSubmitInfoRequest={handleSubmitInfoRequest}
                      onUpdatePreferences={(next) => {
                        setPreferencesByRole((prev) => ({
                          ...prev,
                          [inboxRole]: next,
                        }));
                      }}
                      onResetPreferences={() => {
                        setPreferencesByRole((prev) => ({
                          ...prev,
                          [inboxRole]: createDefaultPreferencesForRole(inboxRole),
                        }));
                        showToast(
                          `Reset notification preferences for ${inboxRole}.`
                        );
                      }}
                      onToggleRead={(id, role, nextRead) =>
                        handleToggleRead(id, role, nextRead, inboxUser.id)
                      }
                      onMarkAllRead={(role) =>
                        handleMarkAllRead(role, inboxUser.id)
                      }
                      onUpdateNotificationAction={(id, patch, action, detail) =>
                        handleUpdateNotificationAction(
                          inboxUser.id,
                          id,
                          patch,
                          action,
                          detail
                        )
                      }
                      onBulkUpdateNotifications={(ids, patch, action) =>
                        handleBulkUpdateNotificationActions(
                          inboxUser.id,
                          ids,
                          patch,
                          action
                        )
                      }
                      onRecordNotificationView={(id) =>
                        handleRecordNotificationView(inboxUser.id, id)
                      }
                      onRecordNotificationReadTime={(id, seconds) =>
                        handleRecordNotificationReadTime(
                          inboxUser.id,
                          id,
                          seconds
                        )
                      }
                      onTrackClick={handleTrackClick}
                      onGlobalDeleteAnnouncement={handleDeleteAnnouncement}
                      onGlobalRestoreAnnouncement={handleRestoreAnnouncement}
                      onGlobalPermanentDeleteAnnouncement={
                        handlePermanentDeleteAnnouncement
                      }
                      onGlobalDeleteNotification={handleGlobalDeleteNotification}
                      onGlobalRestoreNotification={handleGlobalRestoreNotification}
                      onEmptyNotificationTrash={handleEmptyNotificationTrash}
                    />
                  )}

                  {activeRoute === 'operations-inbox' && (
                    <OperationsInboxPage
                      messageThreads={organizerMessages}
                      incidentReports={incidentReports}
                      infoRequests={infoRequests}
                      onReplyMessage={handleReplyOrganizerMessage}
                      onMarkThreadRead={handleMarkOrganizerThreadRead}
                      onUpdateIncident={handleUpdateIncidentReport}
                      onRespondInfoRequest={handleRespondEventInfoRequest}
                      onRefresh={loadCloudOperationsState}
                      onNotify={showToast}
                    />
                  )}

                  {activeRoute === 'online-users' && (
                    <OnlineUsersPage
                      profiles={managedProfiles}
                      livePresenceMap={livePresenceMap}
                      isPresenceConnected={isPresenceConnected}
                      currentUserId={activeProfileUserId}
                    />
                  )}

                  {activeRoute === 'composer' && (
                    <ComposerPage
                      key={editingAnnouncement?.id ?? 'new-notice'}
                      editingAnnouncement={editingAnnouncement}
                      senderId={activeProfileUserId}
                      senderName={activeProfile.fullName}
                      senderRole={activeRole}
                      profiles={managedProfiles}
                      rooms={rooms}
                      onNavigateRooms={
                        activeRole === 'Super Admin'
                          ? () => setActiveRoute('rooms')
                          : undefined
                      }
                      onSaveAnnouncement={handleSaveAnnouncement}
                      onCancel={() => {
                        setEditingAnnouncement(null);
                        setActiveRoute('announcements');
                      }}
                    />
                  )}

                  {activeRoute === 'delivery-detail' &&
                    selectedAnnouncement && (
                      <DeliveryDetailPage
                        announcements={scopedActiveAnnouncements}
                        selectedAnnouncement={selectedAnnouncement}
                        deliveries={scopedDeliveries}
                        retryHistory={scopedRetryHistory}
                        activeRole={activeRole}
                        currentUserId={activeProfileUserId}
                        onSelectAnnouncement={(id) =>
                          setSelectedAnnouncementId(id)
                        }
                        onBackToList={() => setActiveRoute('announcements')}
                        onEditAnnouncement={handleEditAnnouncement}
                        onDeleteAnnouncement={handleDeleteAnnouncement}
                        onRestoreAnnouncement={handleRestoreAnnouncement}
                        onPermanentDeleteAnnouncement={
                          handlePermanentDeleteAnnouncement
                        }
                        onRetryDelivery={handleRetryDelivery}
                        onRetryAllFailedForAnnouncement={
                          handleRetryAllFailedForAnnouncement
                        }
                        onPublishScheduledNow={handlePublishScheduledNow}
                        personalStatus={{
                          ...createDefaultPersonalNotificationState(),
                          ...notificationActionStore.byUserId[activeProfileUserId]?.[
                            selectedAnnouncement.id
                          ],
                          read:
                            notificationActionStore.byUserId[activeProfileUserId]?.[
                              selectedAnnouncement.id
                            ]?.read ??
                            selectedAnnouncement.isReadByUserId?.[
                              activeProfileUserId
                            ] ??
                            selectedAnnouncement.isReadByCurrentRole?.[
                              activeRole
                            ] ??
                            false,
                        }}
                        onToggleRead={(nextRead) =>
                          handleToggleRead(
                            selectedAnnouncement.id,
                            activeRole,
                            nextRead,
                            activeProfileUserId
                          )
                        }
                        onUpdatePersonalStatus={(patch, action) =>
                          handleUpdateNotificationAction(
                            activeProfileUserId,
                            selectedAnnouncement.id,
                            patch,
                            action
                          )
                        }
                        onNotify={showToast}
                      />
                    )}

                  {activeRoute === 'analytics' && (
                    <AnalyticsPage
                      announcements={scopedActiveAnnouncements}
                      notificationEvents={analyticsNotificationEvents}
                      profiles={managedProfiles}
                      rooms={rooms}
                    />
                  )}

                  {activeRoute === 'rooms' &&
                    activeRole === 'Super Admin' &&
                    activeProfile.approvalStatus === 'Approved' && (
                      <RoomsManagementPage
                        rooms={rooms}
                        onUpsertRoom={handleUpsertRoom}
                        onToggleRoomActive={handleToggleRoomActive}
                        onDeleteRoom={handleDeleteRoom}
                      />
                    )}

                  {(activeRoute === 'audit-logs' ||
                    activeRoute === 'activity-logs') &&
                    activeRole === 'Super Admin' && (
                    <MonitoringLogsPage
                      view={activeRoute === 'audit-logs' ? 'audit' : 'activity'}
                      profiles={managedProfiles}
                      deletionAuditLogs={profileState.deletionAuditLogs ?? []}
                      announcementAuditLogs={
                        profileState.announcementAuditLogs ?? []
                      }
                      roleChangeLogs={profileState.roleChangeLogs ?? []}
                      approvalLogs={profileState.approvalLogs ?? []}
                      verificationLogs={profileState.verificationLogs ?? []}
                      activityLogs={profileState.activityLogs ?? []}
                      retentionLogs={retentionLogs}
                      profileEvents={profileState.events}
                      blockEvents={userBlockState.events}
                      onRefreshData={
                        isSupabaseConfigured
                          ? handleRefreshCloudProfiles
                          : undefined
                      }
                      onNotify={showToast}
                    />
                  )}

                  {activeRoute === 'user-approvals' &&
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    ) && (
                      <UserApprovalsPage
                        requests={registrationRequests}
                        existingAccountCount={availableDemoUsers.length}
                        canManageTrash={activeRole === 'Super Admin'}
                        currentUserRole={activeRole}
                        canChangeApprovalStatus={
                          activeRole === 'Super Admin' ||
                          Boolean(activeProfile.canManageApprovals)
                        }
                        currentUserId={activeProfileUserId}
                        onUpdateStatus={handleUpdateRegistrationStatus}
                        onBulkUpdateStatus={async (ids, status) => {
                          await handleBulkUpdateRegistrationStatus(ids, status);
                        }}
                        onRecommendRegistration={handleRecommendRegistration}
                        onUpdateVerification={handleUpdateVerificationStatus}
                        onTrashRejectedUser={handleTrashRejectedUser}
                        onRestoreTrashedUser={handleRestoreTrashedUser}
                        onRefreshProfiles={
                          isSupabaseConfigured
                            ? handleRefreshCloudProfiles
                            : undefined
                        }
                        onNotify={showToast}
                      />
                    )}

                  {activeRoute === 'super-admin-users' &&
                    activeRole === 'Super Admin' &&
                    activeProfile.approvalStatus === 'Approved' && (
                      <SuperAdminUsersPage
                        profiles={managedProfiles}
                        currentUserId={activeProfileUserId}
                        roleChangeLogs={profileState.roleChangeLogs ?? []}
                        approvalLogs={profileState.approvalLogs ?? []}
                        verificationLogs={profileState.verificationLogs ?? []}
                        activityLogs={profileState.activityLogs ?? []}
                        rolePermissions={profileState.rolePermissions ?? []}
                        onAssignRole={handleAssignUserRole}
                        onBulkAssignRoles={handleBulkAssignUserRoles}
                        onReviewRegistration={async (
                          userId,
                          approve,
                          assignedRole,
                          notes,
                          markVerified
                        ) => {
                          await handleUpdateRegistrationStatus(
                            userId,
                            approve ? 'Approved' : 'Rejected',
                            {
                              assignedRole,
                              approvalNotes: notes,
                              markVerified,
                            }
                          );
                          return null;
                        }}
                        onBulkReviewRegistrations={async (
                          userIds,
                          approve,
                          notes
                        ) =>
                          handleBulkUpdateRegistrationStatus(
                            userIds,
                            approve ? 'Approved' : 'Rejected',
                            notes ?? ''
                          )
                        }
                        onUpdateVerification={handleUpdateVerificationStatus}
                        onBulkVerifyUsers={handleBulkVerifyUsers}
                        onSetOrganizerPermission={handleSetOrganizerPermission}
                        onSetAccountStatus={handleSetProfileStatus}
                        onRefreshData={
                          isSupabaseConfigured
                            ? handleRefreshCloudProfiles
                            : undefined
                        }
                        onNotify={showToast}
                      />
                    )}

                  {(activeRoute === 'recycle-bin' ||
                    activeRoute === 'notification-trash' ||
                    activeRoute === 'rejected-trash') && (
                    <RecycleBinPage
                      initialTab={
                        activeRoute === 'notification-trash'
                          ? 'notifications'
                          : activeRoute === 'rejected-trash'
                            ? 'rejected'
                            : 'deleted'
                      }
                      activeRole={activeRole}
                      announcements={scopedManagementAnnouncements}
                      personalNotifications={staffNotificationAlerts}
                      requests={registrationRequests}
                      deletedProfiles={deletedProfiles}
                      archivedProfiles={archivedProfiles}
                      retentionPolicies={retentionPolicies}
                      retentionLogs={retentionLogs}
                      onInspectAnnouncement={handleInspectAnnouncement}
                      onRestoreAnnouncement={handleRestoreAnnouncement}
                      onPermanentDeleteAnnouncement={
                        handlePermanentDeleteAnnouncement
                      }
                      onEmptyAnnouncementTrash={handleEmptyAnnouncementTrash}
                      onRestorePersonalNotification={
                        handleRestorePersonalNotification
                      }
                      onPermanentDeletePersonalNotification={
                        canAccessOrganizerWorkspace(
                          activeRole,
                          activeProfile.approvalStatus
                        )
                          ? (notificationId) =>
                              handleGlobalDeleteNotification(notificationId, true)
                          : undefined
                      }
                      onEmptyNotificationTrash={
                        canAccessOrganizerWorkspace(
                          activeRole,
                          activeProfile.approvalStatus
                        )
                          ? handleEmptyNotificationTrash
                          : undefined
                      }
                      onTrashRejectedUser={handleTrashRejectedUser}
                      onRestoreTrashedRejectedUser={handleRestoreTrashedUser}
                      onBulkTrashRejectedUsers={handleBulkTrashRejectedUsers}
                      onBulkRestoreTrashedRejectedUsers={
                        handleBulkRestoreTrashedUsers
                      }
                      onReapproveRejectedUser={(userId) =>
                        handleUpdateRegistrationStatus(userId, 'Approved')
                      }
                      onRestoreLifecycleUser={handleRestoreLifecycleUser}
                      onPermanentDeleteUser={handlePermanentDeleteUser}
                      onMoveArchivedToDeleted={(userId, notes) =>
                        handleSoftDeleteUser(userId, notes, false)
                      }
                      onUpdateRetentionPolicy={handleUpdateRetentionPolicy}
                      onRunRetentionCleanup={handleRunRetentionCleanup}
                      onRefreshProfiles={
                        isSupabaseConfigured
                          ? handleRefreshCloudProfiles
                          : undefined
                      }
                      onNotify={showToast}
                    />
                  )}

                  {activeRoute === 'users' &&
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    ) && (
                    <UsersPage
                      currentUser={{
                        id: activeProfile.userId,
                        fullName: activeProfile.fullName,
                        email: activeProfile.email,
                        phone: activeProfile.phone,
                        role: activeProfile.role,
                        affiliation:
                          activeProfile.institution || activeProfile.department,
                        badgeCode: activeProfile.userId,
                        createdAt: activeProfile.createdAt,
                      }}
                      staffUsers={availableDemoUsers}
                      profiles={managedProfiles}
                      requests={registrationRequests}
                      blocks={userBlockState.records}
                      canChangeApprovalStatus={
                        activeRole === 'Super Admin' ||
                        Boolean(activeProfile.canManageApprovals)
                      }
                      isSupabaseConfigured={isSupabaseConfigured}
                      onBlockUser={handleBlockUser}
                      onUnblockUser={handleUnblockUser}
                      onSaveProfile={handleSaveUserProfile}
                      onUpdateVerification={handleUpdateVerificationStatus}
                      onAssignRole={
                        activeRole === 'Super Admin'
                          ? handleAssignUserRole
                          : undefined
                      }
                      onResetPassword={handleResetUserPassword}
                      onSendResetEmail={
                        isSupabaseConfigured
                          ? handleSendPasswordResetEmail
                          : undefined
                      }
                      onArchiveUser={handleArchiveUser}
                      onSoftDeleteUser={handleSoftDeleteUser}
                      onSetProfileStatus={handleSetProfileStatus}
                      onUpdateRegistrationStatus={handleUpdateRegistrationStatus}
                      onRefreshProfiles={
                        isSupabaseConfigured
                          ? handleRefreshCloudProfiles
                          : undefined
                      }
                      onBulkUpdateRegistrationStatus={async (ids, status) => {
                        await handleBulkUpdateRegistrationStatus(ids, status);
                      }}
                      onBulkSetProfileStatus={handleBulkSetProfileStatus}
                      onNotify={showToast}
                    />
                  )}

                  {activeRoute === 'blocked-users' &&
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    ) && (
                      <BlockedUsersPage
                        users={availableDemoUsers}
                        requests={registrationRequests}
                        records={userBlockState.records}
                        events={userBlockState.events}
                        onUnblock={handleUnblockUser}
                        onUpdateExpiry={handleUpdateBlockExpiry}
                      />
                    )}

                  {activeRoute === 'profiles' &&
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    ) && (
                    <ProfileManagementPage
                      profiles={managedProfiles}
                      blocks={userBlockState.records}
                      events={profileState.events}
                      canManage={canAccessOrganizerWorkspace(
                        activeRole,
                        activeProfile.approvalStatus
                      )}
                      canVerify
                      currentUserRole={activeRole}
                      onSaveProfile={handleSaveUserProfile}
                      onSetVerified={handleSetProfileVerification}
                      onSetStatus={handleSetProfileStatus}
                      onBlock={handleBlockUser}
                      onUnblock={handleUnblockUser}
                      onResetPassword={handleResetUserPassword}
                      onSendResetEmail={
                        isSupabaseConfigured
                          ? handleSendPasswordResetEmail
                          : undefined
                      }
                      onRefreshProfiles={
                        isSupabaseConfigured
                          ? handleRefreshCloudProfiles
                          : undefined
                      }
                      onNotify={showToast}
                      canPromoteToOrganizer={
                        isSupabaseConfigured && activeRole === 'Super Admin'
                      }
                      currentUserId={activeProfileUserId}
                      onPromoteToOrganizer={handlePromoteUserToOrganizer}
                    />
                  )}

                  {(activeRoute === 'integrations' ||
                    activeRoute === 'system-health') &&
                    activeRole === 'Super Admin' &&
                    activeProfile.approvalStatus === 'Approved' && (
                      <SystemHealthPage
                        activeRole={activeRole}
                        profiles={managedProfiles}
                        profileEvents={profileState.events}
                        blockEvents={userBlockState.events}
                        onRefreshProfiles={handleRefreshCloudProfiles}
                        onNotify={showToast}
                      />
                    )}

                </>
              ) : activeRoute === 'dashboard' ? (
                <PendingApprovalDashboard
                  profile={activeProfile}
                  announcements={activeAnnouncements}
                  notificationStates={
                    notificationActionStore.byUserId[inboxUser.id] ?? {}
                  }
                  approvalLogs={profileState.approvalLogs ?? []}
                  activityLogs={profileState.activityLogs ?? []}
                  onNavigate={(route) => {
                    setInboxTargetNoticeId(null);
                    setActiveRoute(route);
                  }}
                  onOpenNotification={(id) => {
                    setInboxTargetNoticeId(id);
                    setActiveRoute('inbox');
                  }}
                />
              ) : (
                <UserInboxPage
                  activeRole={inboxRole}
                  managementRole={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? activeRole
                      : undefined
                  }
                  approvalStatus={activeProfile.approvalStatus ?? 'Approved'}
                  activeUser={inboxUser}
                  announcements={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? announcements
                      : activeAnnouncements
                  }
                  rooms={rooms}
                  initialSelectedNoticeId={inboxTargetNoticeId}
                  preferences={
                    preferencesByRole[inboxRole] ??
                    createDefaultPreferencesForRole(inboxRole)
                  }
                  notificationStates={
                    notificationActionStore.byUserId[inboxUser.id] ?? {}
                  }
                  notificationEvents={notificationActionStore.events.filter(
                    (event) => event.userId === inboxUser.id
                  )}
                  organizerContacts={organizerContacts}
                  messageThreads={organizerMessages.filter(
                    (thread) => thread.senderId === inboxUser.id
                  )}
                  incidentReports={incidentReports.filter(
                    (report) => report.reporterId === inboxUser.id
                  )}
                  infoRequests={infoRequests.filter(
                    (request) => request.requesterId === inboxUser.id
                  )}
                  presenceByUserId={livePresenceMap}
                  trashedAnnouncementIds={announcements
                    .filter((a) => Boolean(a.trashedAt))
                    .map((a) => a.id)}
                  staffNotifications={staffNotificationAlerts.filter((alert) => {
                    if (alert.userId !== inboxUser.id) return false;
                    if (
                      activeRole !== 'Super Admin' &&
                      (alert.deletedBySuperAdmin ||
                        alert.deletedByRole === 'Super Admin')
                    ) {
                      return false;
                    }
                    if (
                      !canAccessOrganizerWorkspace(
                        activeRole,
                        activeProfile.approvalStatus
                      ) &&
                      alert.deletedByRole === 'Organizer'
                    ) {
                      return false;
                    }
                    if (
                      alert.announcementId &&
                      announcements.some(
                        (ann) =>
                          ann.id === alert.announcementId &&
                          Boolean(ann.trashedAt)
                      )
                    ) {
                      return false;
                    }
                    return true;
                  })}
                  notificationRetentionDays={
                    retentionPolicies.find((p) => p.scope === 'notifications')
                      ?.retentionDays ?? 30
                  }
                  roleChangeLogs={
                    activeRole === 'Super Admin'
                      ? profileState.roleChangeLogs ?? []
                      : []
                  }
                  approvalLogs={
                    activeRole === 'Super Admin'
                      ? profileState.approvalLogs ?? []
                      : []
                  }
                  activityLogs={
                    activeRole === 'Super Admin'
                      ? profileState.activityLogs ?? []
                      : []
                  }
                  enterpriseNotificationPrefs={enterpriseNotificationPrefs}
                  onUpdateEnterpriseNotificationPrefs={
                    handleUpdateEnterpriseNotificationPrefs
                  }
                  onTestNotificationToast={handleTestNotificationToast}
                  onUpdateStaffNotificationState={
                    handleUpdateStaffNotificationState
                  }
                  onNotify={showToast}
                  onSendOrganizerMessage={handleSendOrganizerMessage}
                  onReplyOrganizerMessage={handleReplyOrganizerMessage}
                  onSubmitIncident={handleSubmitIncidentReport}
                  onSubmitInfoRequest={handleSubmitInfoRequest}
                  onUpdatePreferences={(next) => {
                    setPreferencesByRole((prev) => ({
                      ...prev,
                      [inboxRole]: next,
                    }));
                  }}
                  onResetPreferences={() => {
                    setPreferencesByRole((prev) => ({
                      ...prev,
                      [inboxRole]: createDefaultPreferencesForRole(inboxRole),
                    }));
                    showToast(`Reset notification preferences for ${inboxRole}.`);
                  }}
                  onToggleRead={(id, role, nextRead) =>
                    handleToggleRead(id, role, nextRead, inboxUser.id)
                  }
                  onMarkAllRead={(role) =>
                    handleMarkAllRead(role, inboxUser.id)
                  }
                  onUpdateNotificationAction={(id, patch, action, detail) =>
                    handleUpdateNotificationAction(
                      inboxUser.id,
                      id,
                      patch,
                      action,
                      detail
                    )
                  }
                  onBulkUpdateNotifications={(ids, patch, action) =>
                    handleBulkUpdateNotificationActions(
                      inboxUser.id,
                      ids,
                      patch,
                      action
                    )
                  }
                  onRecordNotificationView={(id) =>
                    handleRecordNotificationView(inboxUser.id, id)
                  }
                  onRecordNotificationReadTime={(id, seconds) =>
                    handleRecordNotificationReadTime(
                      inboxUser.id,
                      id,
                      seconds
                    )
                  }
                  onTrackClick={handleTrackClick}
                  onGlobalDeleteAnnouncement={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handleDeleteAnnouncement
                      : undefined
                  }
                  onGlobalRestoreAnnouncement={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handleRestoreAnnouncement
                      : undefined
                  }
                  onGlobalPermanentDeleteAnnouncement={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handlePermanentDeleteAnnouncement
                      : undefined
                  }
                  onGlobalDeleteNotification={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handleGlobalDeleteNotification
                      : undefined
                  }
                  onGlobalRestoreNotification={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handleGlobalRestoreNotification
                      : undefined
                  }
                  onEmptyNotificationTrash={
                    canAccessOrganizerWorkspace(
                      activeRole,
                      activeProfile.approvalStatus
                    )
                      ? handleEmptyNotificationTrash
                      : undefined
                  }
                />
              )}
            </div>
          </div>
        </main>
      </div>

      <EnterpriseNotificationToastStack
        toasts={enterpriseToasts}
        onDismiss={(id) =>
          setEnterpriseToasts((prev) => prev.filter((t) => t.id !== id))
        }
        onOpenToast={(toast) => {
          if (toast.actionRoute === 'inbox') {
            setInboxTargetNoticeId(toast.targetId ?? null);
            if (activeRole !== 'Super Admin') {
              setMode('inbox');
            }
            setActiveRoute('inbox');
          } else if (
            toast.actionRoute &&
            canAccessOrganizerWorkspace(activeRole, activeProfile.approvalStatus)
          ) {
            setMode('organizer');
            setActiveRoute(toast.actionRoute as AppRoute);
          } else if (toast.actionRoute === 'dashboard') {
            setActiveRoute('dashboard');
          }
        }}
        onAudioUnlocked={() => {
          setEnterpriseToasts((prev) =>
            prev.map((t) => ({ ...t, audioLocked: false }))
          );
          showToast('Notification browser sound enabled.');
        }}
      />

      {toastBanner}
    </div>
  );
}
