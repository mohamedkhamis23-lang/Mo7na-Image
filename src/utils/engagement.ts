import type {
  ExplorerStats,
  FollowedEntityEntry,
  ReactionKey,
  ViewingProgressMap,
} from '../types';

export const REACTION_META: {
  key: ReactionKey;
  emoji: string;
  label: string;
}[] = [
  { key: 'amazing', emoji: '🔥', label: 'مذهل' },
  { key: 'creative', emoji: '😍', label: 'إبداع' },
  { key: 'quality', emoji: '💎', label: 'جودة فائقة' },
  { key: 'loved', emoji: '❤️', label: 'رائع' },
];

export const STORAGE_EXPLORER_STATS_KEY = 'marid_explorer_stats';
export const STORAGE_VIEWING_PROGRESS_KEY = 'marid_viewing_progress';
export const STORAGE_FOLLOWED_PEOPLE_KEY = 'marid_followed_people';
export const STORAGE_FOLLOWED_CATEGORIES_KEY = 'marid_followed_categories';
export const STORAGE_REACTIONS_KEY = 'marid_reactions';
export const STORAGE_PWA_DISMISSED_KEY = 'marid_pwa_dismissed';

export function getLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPreviousDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) - 1);
  return getLocalDayKey(dt);
}

export function createInitialExplorerStats(): ExplorerStats {
  const today = getLocalDayKey();
  return {
    streakDays: 0,
    longestStreak: 0,
    lastActiveDay: '',
    todayDay: today,
    todayAlbumsViewed: 0,
    dailyGoal: 3,
    totalAlbumsViewed: 0,
    totalPhotosViewed: 0,
    completedAlbumIds: [],
    exploreFeedSessions: 0,
  };
}

export function normalizeExplorerStats(
  raw: Partial<ExplorerStats> | null | undefined
): ExplorerStats {
  const today = getLocalDayKey();
  const yesterday = getPreviousDayKey(today);
  const base = createInitialExplorerStats();
  if (!raw || typeof raw !== 'object') return base;

  const lastActiveDay = typeof raw.lastActiveDay === 'string' ? raw.lastActiveDay : '';
  const streakAlive = lastActiveDay === today || lastActiveDay === yesterday;
  const streakDays = streakAlive ? Math.max(0, Number(raw.streakDays) || 0) : 0;

  return {
    streakDays,
    longestStreak: Math.max(streakDays, Number(raw.longestStreak) || 0),
    lastActiveDay,
    todayDay: today,
    todayAlbumsViewed:
      raw.todayDay === today ? Math.max(0, Number(raw.todayAlbumsViewed) || 0) : 0,
    dailyGoal: Math.min(20, Math.max(1, Number(raw.dailyGoal) || 3)),
    totalAlbumsViewed: Math.max(0, Number(raw.totalAlbumsViewed) || 0),
    totalPhotosViewed: Math.max(0, Number(raw.totalPhotosViewed) || 0),
    completedAlbumIds: Array.isArray(raw.completedAlbumIds)
      ? raw.completedAlbumIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [],
    exploreFeedSessions: Math.max(0, Number(raw.exploreFeedSessions) || 0),
  };
}

/**
 * Records viewing an album (updates daily streak, today goal, and totals).
 */
export function recordAlbumVisit(
  prev: ExplorerStats,
  albumId: string
): {
  nextStats: ExplorerStats;
  streakIncremented: boolean;
  goalJustReached: boolean;
} {
  const normalized = normalizeExplorerStats(prev);
  const today = getLocalDayKey();
  const yesterday = getPreviousDayKey(today);

  let nextStreak = normalized.streakDays;
  let streakIncremented = false;

  if (normalized.lastActiveDay !== today) {
    if (normalized.lastActiveDay === yesterday && normalized.streakDays > 0) {
      nextStreak = normalized.streakDays + 1;
    } else {
      nextStreak = 1;
    }
    streakIncremented = true;
  }

  const nextTodayCount = normalized.todayAlbumsViewed + 1;
  const goalJustReached =
    normalized.todayAlbumsViewed < normalized.dailyGoal &&
    nextTodayCount >= normalized.dailyGoal;

  return {
    nextStats: {
      ...normalized,
      streakDays: nextStreak,
      longestStreak: Math.max(normalized.longestStreak, nextStreak),
      lastActiveDay: today,
      todayDay: today,
      todayAlbumsViewed: nextTodayCount,
      totalAlbumsViewed: normalized.totalAlbumsViewed + 1,
      totalPhotosViewed: normalized.totalPhotosViewed + (albumId ? 1 : 0),
    },
    streakIncremented,
    goalJustReached,
  };
}

export function recordAlbumCompleted(prev: ExplorerStats, albumId: string): ExplorerStats {
  const normalized = normalizeExplorerStats(prev);
  if (normalized.completedAlbumIds.includes(albumId)) {
    return normalized;
  }
  return {
    ...normalized,
    completedAlbumIds: [albumId, ...normalized.completedAlbumIds],
  };
}

export function getExplorerRank(stats: ExplorerStats): {
  title: string;
  nextMilestone: number;
  icon: string;
} {
  const n = stats.totalAlbumsViewed;
  if (n >= 100) return { title: 'أسطورة مَعرِض', nextMilestone: 200, icon: '👑' };
  if (n >= 40) return { title: 'خبير المعرض', nextMilestone: 100, icon: '🏆' };
  if (n >= 15) return { title: 'عاشق الصور', nextMilestone: 40, icon: '🎞️' };
  if (n >= 5) return { title: 'متذوق بصري', nextMilestone: 15, icon: '📷' };
  return { title: 'مستكشف جديد', nextMilestone: 5, icon: '✨' };
}

export interface ExplorerBadge {
  id: string;
  title: string;
  description: string;
  emoji: string;
  unlocked: boolean;
}

export function computeExplorerBadges(
  stats: ExplorerStats,
  favAlbumsCount: number,
  favPhotosCount: number,
  followedCount: number
): ExplorerBadge[] {
  return [
    {
      id: 'first-album',
      title: 'أول ألبوم',
      description: 'تصفحت أول ألبوم في المعرض',
      emoji: '🌱',
      unlocked: stats.totalAlbumsViewed >= 1,
    },
    {
      id: 'streak-3',
      title: 'سلسلة ٣ أيام',
      description: 'زرت المعرض لـ ٣ أيام متتالية',
      emoji: '🔥',
      unlocked: stats.longestStreak >= 3,
    },
    {
      id: 'streak-7',
      title: 'عادة أسبوعية',
      description: 'حافظت على سلسلة تصفح لمدة ٧ أيام',
      emoji: '🏆',
      unlocked: stats.longestStreak >= 7,
    },
    {
      id: 'completed-10',
      title: '١٠ ألبومات مكتملة',
      description: 'أكملت مشاهدة ١٠ ألبومات حتى آخر صورة',
      emoji: '🖼️',
      unlocked: stats.completedAlbumIds.length >= 10,
    },
    {
      id: 'photo-collector',
      title: 'جامع الصور',
      description: 'حفظت ٥ صور أو ألبومات في مجموعتك',
      emoji: '💎',
      unlocked: favPhotosCount + favAlbumsCount >= 5,
    },
    {
      id: 'loyal-follower',
      title: 'متابع وفيّ',
      description: 'تتابع شخصيات أو تصنيفات ليصلك جديدها',
      emoji: '🔔',
      unlocked: followedCount >= 1,
    },
    {
      id: 'quick-explorer',
      title: 'عاشق العرض السريع',
      description: 'جرّبت وضع التصفح السريع للصور مرتين',
      emoji: '⚡',
      unlocked: stats.exploreFeedSessions >= 2,
    },
  ];
}

export function formatScheduledCountdown(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  const targetMs = new Date(isoString).getTime();
  if (Number.isNaN(targetMs)) return null;
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return 'قريباً جداً';

  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return `خلال ${totalMinutes} دقيقة`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    if (remMinutes >= 15) {
      return `خلال ${totalHours} ساعة و${remMinutes} دقيقة`;
    }
    return `خلال ${totalHours} ساعة`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (remHours > 0) {
    return `خلال ${days} يوم و${remHours} ساعة`;
  }
  return `خلال ${days} يوم`;
}

export function loadExplorerStats(): ExplorerStats {
  try {
    const raw = localStorage.getItem(STORAGE_EXPLORER_STATS_KEY);
    if (!raw) return createInitialExplorerStats();
    return normalizeExplorerStats(JSON.parse(raw));
  } catch {
    return createInitialExplorerStats();
  }
}

export function loadViewingProgress(): ViewingProgressMap {
  try {
    const raw = localStorage.getItem(STORAGE_VIEWING_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ViewingProgressMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadFollowedEntities(key: string): Record<string, FollowedEntityEntry> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FollowedEntityEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadUserReactions(): Record<string, ReactionKey[]> {
  try {
    const raw = localStorage.getItem(STORAGE_REACTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ReactionKey[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
