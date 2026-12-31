import React from 'react';
import {
  ArrowLeft,
  BellRinging,
  Clock,
  DownloadSimple,
  Eye,
  Flame,
  Images,
  Lightning,
  Shuffle,
  Sparkle,
  Stack,
  TrendUp,
  User,
  X,
} from '@phosphor-icons/react';
import type {
  DiscoverPayload,
  ExplorerStats,
  FollowUpdateItem,
  GalleryAlbum,
  ViewingProgressEntry,
} from '../types';
import { formatScheduledCountdown } from '../utils/engagement';
import { formatCompactNumber } from '../utils/format';
import {
  albumHref,
  categoryHref,
  isPlainLeftClick,
  personHref,
  resolveAssetUrl,
} from '../utils/paths';

export interface FollowUpdateAlert {
  item: FollowUpdateItem;
  newAlbumsCount: number;
}

interface DiscoveryRailsProps {
  siteName: string;
  discover: DiscoverPayload | null;
  explorerStats: ExplorerStats;
  continueViewingList: { album: GalleryAlbum; progress: ViewingProgressEntry }[];
  personalized: {
    items: GalleryAlbum[];
    reasonAlbumTitle: string | null;
  };
  updateAlerts: FollowUpdateAlert[];
  onOpenAlbum: (album: GalleryAlbum, startPhotoIndex?: number) => void;
  onOpenAlbumBySlug: (slug: string) => void;
  onSelectPerson: (personName: string) => void;
  onSelectCategory: (catName: string) => void;
  onOpenCollection: () => void;
  onOpenExploreFeed: () => void;
  onApplyQuickMood: (mood: 'trending' | 'big' | 'newest' | 'random') => void;
  pickingRandom?: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onDismissPwa: () => void;
}

const CompactRailCard: React.FC<{
  album: GalleryAlbum;
  rank?: number;
  badge?: string | null;
  onOpen: (album: GalleryAlbum) => void;
}> = ({ album, rank, badge, onOpen }) => (
  <a
    href={albumHref(album.slug)}
    onClick={(e) => {
      if (isPlainLeftClick(e)) {
        e.preventDefault();
        onOpen(album);
      }
    }}
    className="surface-card group flex w-[186px] shrink-0 snap-start cursor-pointer flex-col overflow-hidden rounded-2xl text-right active:scale-[0.98] sm:w-[232px]"
  >
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-200 dark:bg-neutral-800">
      <img
        src={resolveAssetUrl(album.coverImage)}
        alt={album.title}
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
        style={{
          background:
            'linear-gradient(to top, rgba(16,14,12,0.78) 0%, rgba(16,14,12,0) 100%)',
        }}
      />
      {typeof rank === 'number' && (
        <span
          className="font-display absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-xl text-sm font-extrabold shadow-md backdrop-blur-md sm:right-2.5 sm:top-2.5 sm:h-8 sm:w-8 sm:text-base"
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.85)',
            color: '#f39b6e',
            border: '1px solid rgba(229, 122, 68, 0.55)',
          }}
        >
          {rank}
        </span>
      )}
      <span className="tabular-nums-ar absolute left-2 top-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
        <Images size={11} weight="bold" aria-hidden="true" />
        {album.photoCount ?? album.photos.length}
      </span>
      {badge && (
        <span className="absolute bottom-2 right-2 inline-flex max-w-[88%] truncate rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 backdrop-blur-md">
          {badge}
        </span>
      )}
    </div>

    <div className="flex flex-1 flex-col p-3">
      <div
        className="flex items-center justify-between gap-1 text-[11px] font-semibold"
        style={{ color: 'var(--text-muted)' }}
      >
        <span className="truncate">{album.category}</span>
        <span className="tabular-nums-ar inline-flex shrink-0 items-center gap-1">
          <Eye size={11} weight="bold" aria-hidden="true" />
          {formatCompactNumber(album.views)}
        </span>
      </div>
      <h3 className="font-display mt-1 line-clamp-2 text-sm font-bold leading-snug group-hover:text-[var(--accent-text)] sm:text-[15px]">
        {album.title}
      </h3>
      {album.people.length > 0 && (
        <p
          className="mt-1 inline-flex items-center gap-1 truncate text-[11px] font-semibold"
          style={{ color: 'var(--accent-text)' }}
        >
          <User size={11} weight="bold" aria-hidden="true" />
          <span className="truncate">{album.people.slice(0, 2).join('، ')}</span>
        </p>
      )}
    </div>
  </a>
);

export const DiscoveryRails: React.FC<DiscoveryRailsProps> = ({
  siteName,
  discover,
  explorerStats,
  continueViewingList,
  personalized,
  updateAlerts,
  onOpenAlbum,
  onOpenAlbumBySlug,
  onSelectPerson,
  onSelectCategory,
  onOpenCollection,
  onOpenExploreFeed,
  onApplyQuickMood,
  pickingRandom = false,
  canInstallPwa,
  onInstallPwa,
  onDismissPwa,
}) => {
  const showStreakBar =
    explorerStats.streakDays > 0 || explorerStats.todayAlbumsViewed > 0;
  const dailyGoalPct = Math.min(
    100,
    Math.round((explorerStats.todayAlbumsViewed / Math.max(1, explorerStats.dailyGoal)) * 100)
  );

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* 1. Explorer Streak & Daily Goal Strip */}
      {showStreakBar && (
        <button
          type="button"
          onClick={onOpenCollection}
          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-right transition-colors hover:border-[var(--accent)] sm:px-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-bold sm:text-sm">
            <Flame size={18} weight="fill" className="text-orange-500" aria-hidden="true" />
            <span>
              سلسلة زياراتك: {explorerStats.streakDays}{' '}
              {explorerStats.streakDays === 1 ? 'يوم' : 'أيام'}
            </span>
            <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
              • هدف اليوم: {explorerStats.todayAlbumsViewed} من {explorerStats.dailyGoal} ألبومات
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-black/10 dark:bg-white/10 sm:w-32">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${dailyGoalPct}%`,
                  backgroundColor: dailyGoalPct >= 100 ? 'var(--rating-high)' : 'var(--accent)',
                }}
              />
            </div>
            <span
              className="tabular-nums-ar text-[11px] font-extrabold"
              style={{ color: dailyGoalPct >= 100 ? 'var(--rating-high)' : 'var(--accent-text)' }}
            >
              {dailyGoalPct >= 100 ? 'أنجزت هدف اليوم ✓' : `${dailyGoalPct}%`}
            </span>
          </div>
        </button>
      )}

      {/* 2. New Albums Alert Banner for Followed People & Categories */}
      {updateAlerts.length > 0 && (
        <section
          aria-label="ألبومات جديدة لمتابَعاتك"
          className="rounded-3xl border p-4 sm:p-5"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <BellRinging size={18} weight="fill" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold sm:text-xl">
                ألبومات جديدة لشخصيات وتصنيفات تتابعها!
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                عدت في الوقت المناسب — شاهد أحدث ما أُضيف منذ زيارتك السابقة
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {updateAlerts.slice(0, 5).map((alert) => {
              const targetHref = alert.item.latestAlbum
                ? albumHref(alert.item.latestAlbum.slug)
                : alert.item.kind === 'person'
                  ? personHref(alert.item.name)
                  : categoryHref(alert.item.name);
              return (
                <a
                  key={`${alert.item.kind}-${alert.item.name}`}
                  href={targetHref}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      if (alert.item.latestAlbum) {
                        onOpenAlbumBySlug(alert.item.latestAlbum.slug);
                      } else if (alert.item.kind === 'person') {
                        onSelectPerson(alert.item.name);
                      } else {
                        onSelectCategory(alert.item.name);
                      }
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span className="max-w-[180px] truncate">{alert.item.name}</span>
                  <span
                    className="tabular-nums-ar rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    +{alert.newAlbumsCount} جديد
                  </span>
                  <ArrowLeft
                    size={13}
                    weight="bold"
                    style={{ color: 'var(--accent-text)' }}
                    aria-hidden="true"
                  />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Continue Viewing Shelf (Zeigarnik Loop — up to 3 in-progress albums) */}
      {continueViewingList.length > 0 && (
        <section aria-label="تابع من حيث توقفت">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-base font-extrabold sm:text-lg">
              <Clock size={18} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>تابع التصفح من حيث توقفت</span>
            </h2>
            <button
              type="button"
              onClick={onOpenCollection}
              className="cursor-pointer text-xs font-bold hover:underline"
              style={{ color: 'var(--accent-text)' }}
            >
              سجل التصفح
            </button>
          </div>

          <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0">
            {continueViewingList.slice(0, 3).map(({ album, progress }) => (
              <button
                key={album.id}
                type="button"
                onClick={() => onOpenAlbum(album, progress.lastPhotoIndex)}
                className="surface-card group flex w-[260px] shrink-0 snap-start cursor-pointer items-center gap-3 rounded-2xl p-2.5 text-right active:scale-[0.98] sm:w-auto"
              >
                <div className="h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-neutral-200 dark:bg-neutral-800">
                  <img
                    src={resolveAssetUrl(
                      album.photos[progress.lastPhotoIndex]?.src || album.coverImage
                    )}
                    alt={album.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="tabular-nums-ar truncate text-[11px] font-bold"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    صورة {progress.lastPhotoIndex + 1} من {album.photoCount ?? album.photos.length} •{' '}
                    {progress.percent}%
                  </p>
                  <p className="font-display truncate text-sm font-extrabold group-hover:underline">
                    {album.title}
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, progress.percent)}%`,
                        backgroundColor: 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 4. Quick Mood & Session Discovery Pills */}
      <section aria-label="اختر مزاج التصفح">
        <div className="no-scrollbar -mx-3 flex flex-nowrap items-center gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          <button
            type="button"
            onClick={onOpenExploreFeed}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold text-white shadow-sm transition-all hover:opacity-95 active:scale-95"
            style={{
              background: 'linear-gradient(135deg, var(--accent) 0%, #9b3d14 100%)',
            }}
          >
            <Lightning size={15} weight="fill" aria-hidden="true" />
            <span>عرض سريع للصور (ملء الشاشة)</span>
          </button>

          <button
            type="button"
            onClick={() => onApplyQuickMood('trending')}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Flame size={15} weight="fill" className="text-orange-500" aria-hidden="true" />
            <span>الأكثر تفاعلاً</span>
          </button>

          <button
            type="button"
            onClick={() => onApplyQuickMood('big')}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Stack size={15} weight="duotone" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>ألبومات غنية بالصور</span>
          </button>

          <button
            type="button"
            onClick={() => onApplyQuickMood('newest')}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Sparkle size={15} weight="fill" className="text-amber-500" aria-hidden="true" />
            <span>أحدث الإضافات</span>
          </button>

          <button
            type="button"
            disabled={pickingRandom}
            onClick={() => onApplyQuickMood('random')}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-extrabold transition-all hover:opacity-90 disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            <Shuffle size={15} weight="bold" aria-hidden="true" />
            <span>{pickingRandom ? 'جاري الاختيار...' : 'فاجئني بألبوم'}</span>
          </button>
        </div>
      </section>

      {/* 5. Album of the Day (Daily Midnight Rotation) */}
      {discover?.albumOfTheDay && (
        <section
          aria-label="ألبوم اليوم"
          className="overflow-hidden rounded-3xl border p-3.5 sm:p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
            {/* Mini 3-photo collage preview */}
            <a
              href={albumHref(discover.albumOfTheDay.slug)}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onOpenAlbum(discover.albumOfTheDay!);
                }
              }}
              aria-label={`افتح ألبوم اليوم: ${discover.albumOfTheDay.title}`}
              className="grid h-44 w-full shrink-0 cursor-pointer grid-cols-3 gap-1.5 overflow-hidden rounded-2xl sm:h-40 sm:w-64"
            >
              <div className="col-span-2 overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                <img
                  src={resolveAssetUrl(discover.albumOfTheDay.coverImage)}
                  alt={discover.albumOfTheDay.title}
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                />
              </div>
              <div className="grid grid-rows-2 gap-1.5">
                {[1, 2].map((idx) => {
                  const src =
                    discover.albumOfTheDay!.photos[idx]?.src ||
                    discover.albumOfTheDay!.coverImage;
                  return (
                    <div
                      key={idx}
                      className="overflow-hidden bg-neutral-200 dark:bg-neutral-800"
                    >
                      <img src={resolveAssetUrl(src)} alt="" className="h-full w-full object-cover" />
                    </div>
                  );
                })}
              </div>
            </a>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-extrabold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <Sparkle size={12} weight="fill" aria-hidden="true" />
                  <span>ألبوم اليوم المختار</span>
                </span>
                <span className="tabular-nums-ar text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {discover.albumOfTheDay.category} • {discover.albumOfTheDay.photoCount ?? discover.albumOfTheDay.photos.length} صورة •{' '}
                  {formatCompactNumber(discover.albumOfTheDay.views)} مشاهدة
                </span>
              </div>

              <h2 className="font-display mt-1.5 line-clamp-2 text-xl font-extrabold sm:text-2xl">
                {discover.albumOfTheDay.title}
              </h2>
              {discover.albumOfTheDay.description && (
                <p
                  className="mt-1 line-clamp-2 whitespace-pre-line text-xs leading-relaxed sm:text-sm"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {discover.albumOfTheDay.description}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a
                  href={albumHref(discover.albumOfTheDay.slug)}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onOpenAlbum(discover.albumOfTheDay!);
                    }
                  }}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-extrabold text-white transition-opacity hover:opacity-95 active:scale-95"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <span>استعرض الألبوم الآن</span>
                  <ArrowLeft size={14} weight="bold" aria-hidden="true" />
                </a>
                {discover.albumOfTheDay.people.slice(0, 2).map((p) => (
                  <a
                    key={p}
                    href={personHref(p)}
                    onClick={(e) => {
                      if (isPlainLeftClick(e)) {
                        e.preventDefault();
                        onSelectPerson(p);
                      }
                    }}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <User size={12} weight="bold" />
                    <span>{p}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 6. Upcoming Scheduled Album Drops (Countdown Teasers) */}
      {discover && discover.upcomingDrops.length > 0 && (
        <section
          aria-label="ألبومات قادمة قريباً"
          className="rounded-2xl border p-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="mb-3 flex items-center gap-2">
            <Clock size={18} weight="fill" style={{ color: 'var(--accent)' }} />
            <h2 className="font-display text-base font-extrabold sm:text-lg">
              إصدارات مجدولة قريباً
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {discover.upcomingDrops.map((drop) => (
              <div
                key={drop.id}
                className="flex items-center gap-3 rounded-xl border p-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-neutral-300 dark:bg-neutral-700">
                  <img
                    src={resolveAssetUrl(drop.coverImage)}
                    alt=""
                    className="h-full w-full object-cover blur-[2px]"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{drop.title}</p>
                  <p
                    className="mt-0.5 text-[11px] font-extrabold"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    يُنشر {formatScheduledCountdown(drop.scheduledAt)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Personalized "Because You Viewed…" Rail */}
      {personalized.items.length > 0 && (
        <section aria-label="مختارات مخصصة لذوقك">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold sm:text-xl">
                <Sparkle size={19} weight="fill" style={{ color: 'var(--accent)' }} />
                <span>مختارات تناسب ذوقك</span>
              </h2>
              {personalized.reasonAlbumTitle && (
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  لأنك شاهدت «{personalized.reasonAlbumTitle}» وتفاعلت معه
                </p>
              )}
            </div>
          </div>

          <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:gap-4 sm:px-0">
            {personalized.items.map((album) => (
              <CompactRailCard key={album.id} album={album} onOpen={(a) => onOpenAlbum(a)} />
            ))}
          </div>
        </section>
      )}

      {/* 8. Trending This Week Rail */}
      {discover && discover.trending.length > 0 && (
        <section aria-label="الأكثر تفاعلاً هذا الأسبوع">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold sm:text-xl">
                <TrendUp size={19} weight="bold" style={{ color: 'var(--accent)' }} />
                <span>الأكثر تفاعلاً هذا الأسبوع</span>
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                الألبومات التي تجذب الزوار الآن
              </p>
            </div>
          </div>

          <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:gap-4 sm:px-0">
            {discover.trending.map((album, idx) => (
              <CompactRailCard
                key={album.id}
                album={album}
                rank={idx + 1}
                onOpen={(a) => onOpenAlbum(a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 9. Popular People / Models Quick Rail */}
      {discover && discover.popularPeople.length > 0 && (
        <section aria-label="شخصيات شائعة">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold sm:text-xl">
              <User size={19} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>أبرز الشخصيات والموديلز</span>
            </h2>
          </div>
          <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
            {discover.popularPeople.map((person) => (
              <a
                key={person.id}
                href={personHref(person.name)}
                onClick={(e) => {
                  if (isPlainLeftClick(e)) {
                    e.preventDefault();
                    onSelectPerson(person.name);
                  }
                }}
                className="surface-card group flex shrink-0 snap-start cursor-pointer items-center gap-2.5 rounded-2xl py-2 pl-4 pr-2.5 text-right active:scale-95"
              >
                {person.avatar ? (
                  <img
                    src={resolveAssetUrl(person.avatar)}
                    alt={person.name}
                    loading="lazy"
                    className="h-11 w-11 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-xl font-display text-base font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {person.name.charAt(0)}
                  </div>
                )}
                <div>
                  <p className="font-display text-sm font-extrabold group-hover:text-[var(--accent-text)]">
                    {person.name}
                  </p>
                  <p className="tabular-nums-ar text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {person.albumCount} ألبوم • {person.photoCount} صورة
                  </p>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* 10. Subtle PWA Install Banner (Home Screen Return Hook) */}
      {canInstallPwa && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              <DownloadSimple size={20} weight="bold" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-extrabold">أضف {siteName} إلى شاشتك الرئيسية</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                وصول فوري بنقرة واحدة لتجربة تصفح تشبه التطبيق ومتابعة أحدث الألبومات يومياً
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onInstallPwa}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <DownloadSimple size={14} weight="bold" aria-hidden="true" />
              <span>تثبيت الآن</span>
            </button>
            <button
              type="button"
              onClick={onDismissPwa}
              aria-label="إخفاء"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <X size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
