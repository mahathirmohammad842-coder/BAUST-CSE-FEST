import type { RetentionDaysOption } from '../types';

export interface RetentionCountdownInfo {
  label: string;
  daysRemaining: number | null;
  expiresAtIso: string | null;
  isExpiringSoon: boolean;
  isExpired: boolean;
}

export const RETENTION_OPTIONS: {
  value: RetentionDaysOption;
  label: string;
}[] = [
  { value: 7, label: '7 days' },
  { value: 15, label: '15 days' },
  { value: 30, label: '30 days (Default)' },
  { value: 60, label: '60 days' },
  { value: 90, label: '90 days' },
  { value: null, label: 'Never delete' },
];

export function formatRetentionPeriodLabel(days: RetentionDaysOption): string {
  if (days === null) return 'Never delete';
  return `${days} days`;
}

export function computeRetentionCountdown(
  deletedAt: string | null | undefined,
  retentionDays: RetentionDaysOption = 30
): RetentionCountdownInfo {
  if (retentionDays === null) {
    return {
      label: 'Never expires (retention disabled)',
      daysRemaining: null,
      expiresAtIso: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  const parsedMs = deletedAt ? Date.parse(deletedAt) : Number.NaN;
  if (Number.isNaN(parsedMs)) {
    return {
      label: `Deletes permanently in ${retentionDays} days`,
      daysRemaining: retentionDays,
      expiresAtIso: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  const expiresAtMs = parsedMs + retentionDays * 86_400_000;
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  const remainingMs = expiresAtMs - Date.now();
  const daysRemaining = Math.ceil(remainingMs / 86_400_000);

  if (daysRemaining <= 0) {
    return {
      label: 'Deletes permanently today (pending purge)',
      daysRemaining: 0,
      expiresAtIso,
      isExpiringSoon: true,
      isExpired: true,
    };
  }

  return {
    label:
      daysRemaining === 1
        ? 'Deletes permanently in 1 day'
        : `Deletes permanently in ${daysRemaining} days`,
    daysRemaining,
    expiresAtIso,
    isExpiringSoon: daysRemaining <= 5,
    isExpired: false,
  };
}
