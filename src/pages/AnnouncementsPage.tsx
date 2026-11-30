import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Edit3,
  Eye,
  Lock,
  Megaphone,
  PenSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { PriorityBadge, StatusBadge } from '../components/Badge';
import { ChannelPill } from '../components/ChannelPill';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import {
  ALL_CHANNELS,
  ALL_NOTIFICATION_TYPES,
  BAUST_ROOMS,
  DEMO_ACCESS_ROLES,
} from '../data/mockData';
import type {
  Announcement,
  DeliveryStatus,
  NotificationChannel,
  NotificationType,
  RoomRecord,
  UserRole,
  WorkspaceRole,
} from '../types';
import {
  formatDhakaDateOnly,
  formatDhakaDateTime,
  formatDhakaTimeOnly,
  formatPercent,
  summarizeTargeting,
} from '../utils/formatters';

export type AnnouncementTab = DeliveryStatus | 'All' | 'Trash';

interface AnnouncementsPageProps {
  announcements: Announcement[];
  rooms?: RoomRecord[];
  initialTab?: AnnouncementTab;
  activeRole?: WorkspaceRole;
  currentUserId?: string | null;
  onInspectAnnouncement: (id: string) => void;
  onEditAnnouncement: (announcement: Announcement) => void;
  onDuplicateAnnouncement: (announcement: Announcement) => void;
  onDeleteAnnouncement: (id: string) => Promise<string | null> | string | null | void;
  onRestoreAnnouncement: (id: string) => Promise<string | null> | string | null | void;
  onPermanentDeleteAnnouncement: (id: string) => Promise<string | null> | string | null | void;
  onEmptyAnnouncementTrash: () => Promise<string | null> | string | null | void;
  onCreateNew: () => void;
}

const STATUS_TABS: AnnouncementTab[] = [
  'All',
  'Delivered',
  'Scheduled',
  'Failed',
  'Draft',
  'Trash',
];

export function AnnouncementsPage({
  announcements,
  rooms = [],
  initialTab = 'All',
  activeRole = 'Organizer',
  currentUserId,
  onInspectAnnouncement,
  onEditAnnouncement,
  onDuplicateAnnouncement,
  onDeleteAnnouncement,
  onRestoreAnnouncement,
  onPermanentDeleteAnnouncement,
  onEmptyAnnouncementTrash,
  onCreateNew,
}: AnnouncementsPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AnnouncementTab>(initialTab);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  useEffect(() => {
    setStatusFilter(initialTab);
  }, [initialTab]);
  const [typeFilter, setTypeFilter] = useState<NotificationType | 'All'>('All');
  const [channelFilter, setChannelFilter] = useState<NotificationChannel | 'All'>(
    'All'
  );
  const [audienceFilter, setAudienceFilter] = useState<UserRole | 'All'>('All');
  const [roomFilter, setRoomFilter] = useState<string>('All');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<Announcement | null>(null);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Strict RBAC: Super Admin sees all announcements; Organizer sees only own announcements
  const scopedAnnouncements = useMemo(() => {
    if (activeRole === 'Super Admin') return announcements;
    if (activeRole === 'Organizer' && currentUserId) {
      return announcements.filter(
        (ann) => !ann.senderId || ann.senderId === currentUserId
      );
    }
    return announcements;
  }, [activeRole, announcements, currentUserId]);

  const roomOptions = useMemo(() => {
    if (rooms.length > 0) {
      return rooms.filter((r) => r.isActive).map((r) => r.name);
    }
    return BAUST_ROOMS;
  }, [rooms]);

  const isLockedBySuperAdmin = (ann: Announcement) =>
    activeRole !== 'Super Admin' &&
    (ann.trashedByRole === 'Super Admin' || ann.senderRole === 'Super Admin');

  const canDeleteNotice = (ann: Announcement) => {
    if (isLockedBySuperAdmin(ann)) return false;
    if (activeRole === 'Super Admin') return true;
    if (activeRole === 'Organizer') {
      return !ann.senderId || !currentUserId || ann.senderId === currentUserId;
    }
    return false;
  };

  const purgableTrashCount = useMemo(
    () =>
      scopedAnnouncements.filter(
        (a) => Boolean(a.trashedAt) && canDeleteNotice(a)
      ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeRole, currentUserId, scopedAnnouncements]
  );

  const statusCounts = useMemo(() => {
    const activeNotices = scopedAnnouncements.filter((a) => !a.trashedAt);
    const trashedNotices = scopedAnnouncements.filter((a) => Boolean(a.trashedAt));
    const counts: Record<string, number> = {
      All: activeNotices.length,
      Delivered: 0,
      Scheduled: 0,
      Failed: 0,
      Draft: 0,
      Trash: trashedNotices.length,
    };
    for (const a of activeNotices) {
      counts[a.status] = (counts[a.status] ?? 0) + 1;
    }
    return counts;
  }, [scopedAnnouncements]);

  const activeAdvancedCount = [
    typeFilter !== 'All',
    channelFilter !== 'All',
    audienceFilter !== 'All',
    roomFilter !== 'All',
    dateFilter !== '',
  ].filter(Boolean).length;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'All' ||
    activeAdvancedCount > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setTypeFilter('All');
    setChannelFilter('All');
    setAudienceFilter('All');
    setRoomFilter('All');
    setDateFilter('');
  };

  const filteredAnnouncements = useMemo(() => {
    return scopedAnnouncements.filter((ann) => {
      if (statusFilter === 'Trash') {
        if (!ann.trashedAt) return false;
      } else {
        if (ann.trashedAt) return false;
        if (statusFilter !== 'All' && ann.status !== statusFilter) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesText =
          ann.title.toLowerCase().includes(q) ||
          ann.body.toLowerCase().includes(q) ||
          ann.senderName.toLowerCase().includes(q) ||
          ann.targeting.rooms.some((r) => r.toLowerCase().includes(q)) ||
          ann.targeting.competitions.some((c) => c.toLowerCase().includes(q));
        if (!matchesText) return false;
      }

      if (typeFilter !== 'All' && ann.type !== typeFilter) return false;
      if (channelFilter !== 'All' && !ann.channels.includes(channelFilter))
        return false;
      if (
        audienceFilter !== 'All' &&
        !ann.targeting.everyoneAttending &&
        !ann.targeting.roles.includes(audienceFilter)
      ) {
        return false;
      }
      if (roomFilter !== 'All' && !ann.targeting.rooms.includes(roomFilter)) {
        return false;
      }
      if (dateFilter) {
        const refDate = (
          ann.publishedAt ||
          ann.scheduledFor ||
          ann.createdAt
        ).slice(0, 10);
        if (refDate !== dateFilter) return false;
      }
      return true;
    });
  }, [
    scopedAnnouncements,
    searchQuery,
    statusFilter,
    typeFilter,
    channelFilter,
    audienceFilter,
    roomFilter,
    dateFilter,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-emerald-950 dark:text-emerald-50">
            {statusFilter === 'Trash' ? 'Notification Trash Bin' : 'Announcements'}
          </h1>
          <p className="text-xs text-emerald-900/60 dark:text-emerald-300/65">
            {statusFilter === 'Trash'
              ? 'Soft-deleted notifications live here until restored or permanently purged'
              : 'Select a notice to inspect delivery logs or retry failed dispatches'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {statusFilter === 'Trash' && purgableTrashCount > 0 && (
            <button
              type="button"
              onClick={() => setEmptyTrashOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Empty Trash ({purgableTrashCount})
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Create Notice
          </button>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 dark:text-red-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <section className="rounded-xl border border-emerald-200/70 bg-white p-3.5 space-y-3 dark:border-emerald-800/60 dark:bg-[#061D15]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter by delivery status"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-emerald-50/70 p-1 dark:bg-[#041811] dark:border dark:border-emerald-800/50"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-emerald-950 shadow-sm dark:bg-[#0B2E22] dark:text-emerald-50'
                      : 'text-emerald-900/70 hover:text-emerald-950 dark:text-emerald-300/75 dark:hover:text-emerald-50'
                  }`}
                >
                  <span>{tab}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-emerald-900/45 dark:text-emerald-400/55'
                    }`}
                  >
                    {statusCounts[tab] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 lg:justify-end">
            <div className="relative flex-1 min-w-[210px] lg:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-700/60 dark:text-emerald-400/60"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, room, or sender..."
                className="w-full rounded-lg border border-emerald-200/80 bg-emerald-50/35 py-1.5 pl-8 pr-8 text-xs text-emerald-950 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:placeholder:text-emerald-400/45 dark:focus:border-emerald-400 dark:focus:bg-[#041811]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-700/60 hover:text-emerald-950 dark:text-emerald-400/70 dark:hover:text-emerald-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              aria-expanded={showAdvancedFilters}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                showAdvancedFilters || activeAdvancedCount > 0
                  ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-100 dark:hover:bg-[#09291E]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Filters
              {activeAdvancedCount > 0 && (
                <span className="font-mono text-[11px] text-emerald-300 dark:text-emerald-100 tabular-nums">
                  ({activeAdvancedCount})
                </span>
              )}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-100 dark:hover:bg-[#09291E] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>

        {showAdvancedFilters && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-emerald-100 pt-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 dark:border-emerald-800/60">
            <select
              aria-label="Filter by category"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as NotificationType | 'All')
              }
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 focus:border-emerald-700 focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:focus:border-emerald-400"
            >
              <option value="All">Category: All</option>
              {ALL_NOTIFICATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) =>
                setChannelFilter(
                  e.target.value as NotificationChannel | 'All'
                )
              }
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 focus:border-emerald-700 focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:focus:border-emerald-400"
            >
              <option value="All">Channel: All</option>
              {ALL_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by audience role"
              value={audienceFilter}
              onChange={(e) =>
                setAudienceFilter(e.target.value as UserRole | 'All')
              }
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 focus:border-emerald-700 focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:focus:border-emerald-400"
            >
              <option value="All">Role: All</option>
              {DEMO_ACCESS_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by campus room"
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 focus:border-emerald-700 focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:focus:border-emerald-400"
            >
              <option value="All">Room: All</option>
              {roomOptions.map((room) => (
                <option key={room} value={room}>
                  {room}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 focus:border-emerald-700 focus:outline-none dark:border-emerald-800/70 dark:bg-[#041811] dark:text-emerald-50 dark:focus:border-emerald-400"
            />
          </div>
        )}
      </section>

      {filteredAnnouncements.length === 0 ? (
        statusFilter === 'Trash' ? (
          <EmptyState
            icon={Trash2}
            title="Notification trash bin is empty"
            description="Deleted announcements are moved here first so you can restore or permanently remove them."
            actionLabel="View All Announcements"
            onAction={() => setStatusFilter('All')}
          />
        ) : (
          <EmptyState
            icon={Megaphone}
            title="No matching announcements found"
            description="Try clearing one or more filters, or compose a new announcement for BAUST CSE Fest attendees."
            actionLabel={hasActiveFilters ? 'Clear All Filters' : 'Create Notice'}
            onAction={hasActiveFilters ? resetFilters : onCreateNew}
          />
        )
      ) : (
        <div className="rounded-xl border border-emerald-200/70 bg-white overflow-hidden dark:border-emerald-800/60 dark:bg-[#061D15]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-emerald-100 bg-emerald-50/45 text-xs font-semibold text-emerald-900/70 dark:border-emerald-800/60 dark:bg-[#041811] dark:text-emerald-200/80">
                  <th className="px-4 py-3">Notice &amp; Targeting</th>
                  <th className="px-3 py-3">Channels</th>
                  <th className="px-3 py-3">Priority &amp; Status</th>
                  <th className="px-3 py-3">Time (GMT+6)</th>
                  <th className="px-3 py-3 text-right">Engagement</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-100/70 dark:divide-emerald-800/50">
                {filteredAnnouncements.map((ann) => {
                  const refTime =
                    ann.publishedAt || ann.scheduledFor || ann.createdAt;
                  return (
                    <tr
                      key={ann.id}
                      onClick={() => onInspectAnnouncement(ann.id)}
                      className="cursor-pointer transition-colors hover:bg-emerald-50/35 dark:hover:bg-[#09291E]/70"
                    >
                      <td className="px-4 py-3.5 max-w-md">
                        <div className="font-semibold text-emerald-950 dark:text-emerald-50 line-clamp-1">
                          {ann.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-emerald-900/60 dark:text-emerald-300/65">
                          <span>{ann.type}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-900/80 dark:text-emerald-200/80">
                            {summarizeTargeting(ann)}
                          </span>
                        </div>
                        {ann.trashedAt && (
                          <div className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                            Trashed {formatDhakaDateTime(ann.trashedAt)}
                            {ann.trashedBy ? ` · by ${ann.trashedBy}` : ''}
                            {ann.trashedByRole ? ` (${ann.trashedByRole})` : ''}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {ann.channels.map((ch) => (
                            <ChannelPill key={ch} channel={ch} compact />
                          ))}
                        </div>
                      </td>

                      <td className="px-3 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <PriorityBadge priority={ann.priority} />
                          <StatusBadge status={ann.status} />
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-xs text-emerald-900/70 dark:text-emerald-200/80 tabular-nums whitespace-nowrap">
                        <div>{formatDhakaDateOnly(refTime)}</div>
                        <div className="font-mono text-[11px] text-emerald-900/55 dark:text-emerald-300/60">
                          {formatDhakaTimeOnly(refTime)}
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {ann.status === 'Draft' || ann.status === 'Scheduled' ? (
                          <span className="text-emerald-900/45 dark:text-emerald-300/55">
                            {ann.totalRecipients} queued
                          </span>
                        ) : (
                          <div>
                            <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                              {ann.deliveredCount}/{ann.totalRecipients} deliv
                            </div>
                            <div className="text-emerald-900/60 dark:text-emerald-300/65">
                              {formatPercent(ann.readCount, ann.deliveredCount)}{' '}
                              read · {ann.clickCount} clicks
                            </div>
                            {ann.failedCount > 0 && (
                              <div className="font-semibold text-red-600 dark:text-red-400">
                                {ann.failedCount} failed
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td
                        className="px-4 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Inspect Delivery & Retry Queue"
                            aria-label={`Inspect ${ann.title}`}
                            onClick={() => onInspectAnnouncement(ann.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200/80 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/60 dark:hover:text-emerald-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {ann.trashedAt ? (
                            isLockedBySuperAdmin(ann) ? (
                              <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                                <Lock className="h-3 w-3" />
                                Super Admin Only
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  title="Restore Announcement"
                                  aria-label={`Restore ${ann.title}`}
                                  onClick={async () => {
                                    setActionBusy(true);
                                    setActionError(null);
                                    try {
                                      const err = await onRestoreAnnouncement(ann.id);
                                      if (typeof err === 'string' && err) {
                                        setActionError(err);
                                      }
                                    } finally {
                                      setActionBusy(false);
                                    }
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200/80 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 disabled:opacity-50 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/60 dark:hover:text-emerald-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Restore
                                </button>
                                {canDeleteNotice(ann) && (
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    title="Delete Forever"
                                    aria-label={`Permanently delete ${ann.title}`}
                                    onClick={() => setPermanentTarget(ann)}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/60"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                )}
                              </>
                            )
                          ) : (
                            <>
                              {canDeleteNotice(ann) && (
                                <button
                                  type="button"
                                  title="Edit Notice"
                                  aria-label={`Edit ${ann.title}`}
                                  onClick={() => onEditAnnouncement(ann)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200/80 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/60 dark:hover:text-emerald-50"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Duplicate Notice"
                                aria-label={`Duplicate ${ann.title}`}
                                onClick={() => onDuplicateAnnouncement(ann)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200/80 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 dark:border-emerald-800/70 dark:text-emerald-200 dark:hover:bg-emerald-900/60 dark:hover:text-emerald-50"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              {canDeleteNotice(ann) && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  title="Move Notice to Trash Bin"
                                  aria-label={`Move ${ann.title} to trash bin`}
                                  onClick={() => setDeleteTarget(ann)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200/80 text-red-600 hover:border-red-200 hover:bg-red-50 disabled:opacity-50 dark:border-emerald-800/70 dark:text-red-400 dark:hover:border-red-800/70 dark:hover:bg-red-950/60"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Move Notice to Trash Bin"
        subtitle="Soft-delete this notice from active lists and attendee inboxes."
        dangerHeader
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={async () => {
                if (!deleteTarget) return;
                setActionBusy(true);
                setActionError(null);
                try {
                  const err = await onDeleteAnnouncement(deleteTarget.id);
                  if (typeof err === 'string' && err) {
                    setActionError(err);
                  } else {
                    setDeleteTarget(null);
                  }
                } finally {
                  setActionBusy(false);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {actionBusy ? 'Moving…' : 'Move to Trash Bin'}
            </button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-2 text-xs text-emerald-900/80 dark:text-emerald-200/80">
            <p className="font-semibold text-emerald-950 dark:text-emerald-50">{deleteTarget.title}</p>
            <p className="text-emerald-900/65 dark:text-emerald-300/65">
              This moves the announcement into the Notification Trash Bin. You can restore it or permanently delete it later from the Trash tab.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(permanentTarget)}
        onClose={() => setPermanentTarget(null)}
        title="Permanently Delete Announcement"
        subtitle="This action cannot be undone and removes delivery logs permanently."
        dangerHeader
        footer={
          <>
            <button
              type="button"
              onClick={() => setPermanentTarget(null)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={async () => {
                if (!permanentTarget) return;
                setActionBusy(true);
                setActionError(null);
                try {
                  const err = await onPermanentDeleteAnnouncement(permanentTarget.id);
                  if (typeof err === 'string' && err) {
                    setActionError(err);
                  } else {
                    setPermanentTarget(null);
                  }
                } finally {
                  setActionBusy(false);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {actionBusy ? 'Deleting…' : 'Delete Forever'}
            </button>
          </>
        }
      >
        {permanentTarget && (
          <div className="space-y-2 text-xs text-emerald-900/80 dark:text-emerald-200/80">
            <p className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {permanentTarget.title}
            </p>
            <p className="text-emerald-900/65 dark:text-emerald-300/65">
              This announcement and its delivery telemetry will be permanently purged from storage.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={emptyTrashOpen}
        onClose={() => setEmptyTrashOpen(false)}
        title="Empty Notification Trash Bin"
        subtitle="Permanently delete all trashed announcements."
        dangerHeader
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmptyTrashOpen(false)}
              className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#061D15] dark:text-emerald-100 dark:hover:bg-[#09291E]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={async () => {
                setActionBusy(true);
                setActionError(null);
                try {
                  const err = await onEmptyAnnouncementTrash();
                  if (typeof err === 'string' && err) {
                    setActionError(err);
                  } else {
                    setEmptyTrashOpen(false);
                  }
                } finally {
                  setActionBusy(false);
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {actionBusy ? 'Emptying…' : `Empty Trash (${statusCounts.Trash ?? 0})`}
            </button>
          </>
        }
      >
        <p className="text-xs text-emerald-900/75 dark:text-emerald-200/80">
          Are you sure you want to permanently remove all {statusCounts.Trash ?? 0} trashed announcement{(statusCounts.Trash ?? 0) === 1 ? '' : 's'}? This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
