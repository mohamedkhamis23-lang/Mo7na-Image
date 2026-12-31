import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRinging,
  Clock,
  DownloadSimple,
  Flame,
  Heart,
  Images,
  Medal,
  SquaresFour,
  Trash,
  User,
} from '@phosphor-icons/react';
import type {
  ExplorerStats,
  FollowUpdateItem,
  FollowedEntityEntry,
  GalleryAlbum,
  PhotoItem,
  ViewingProgressMap,
} from '../types';
import { computeExplorerBadges, getExplorerRank } from '../utils/engagement';
import { resolveAssetUrl } from '../utils/paths';
import { AlbumCard } from './AlbumCard';

interface MyCollectionViewProps {
  siteName: string;
  albums: GalleryAlbum[];
  favoriteAlbumIds: Set<string>;
  favoritePhotoIds: Set<string>;
  viewingProgress: ViewingProgressMap;
  explorerStats: ExplorerStats;
  followedPeople: Record<string, FollowedEntityEntry>;
  followedCategories: Record<string, FollowedEntityEntry>;
  followUpdatesMap: Record<string, FollowUpdateItem>;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateDailyGoal: (goal: number) => void;
  onOpenAlbum: (album: GalleryAlbum, startPhotoIndex?: number) => void;
  onToggleFavoriteAlbum: (albumId: string) => void;
  onToggleFavoritePhoto: (photoId: string) => void;
  onSelectPerson: (personName: string) => void;
  onSelectCategory: (catName: string) => void;
  onUnfollowPerson: (personName: string) => void;
  onUnfollowCategory: (catName: string) => void;
  onSelectTag: (tag: string) => void;
  onExploreGallery: () => void;
  onShowToast: (msg: string) => void;
}

type CollectionTab = 'albums' | 'photos' | 'history' | 'following';

export const MyCollectionView: React.FC<MyCollectionViewProps> = ({
  siteName,
  albums,
  favoriteAlbumIds,
  favoritePhotoIds,
  viewingProgress,
  explorerStats,
  followedPeople,
  followedCategories,
  followUpdatesMap,
  canInstallPwa,
  onInstallPwa,
  onUpdateDailyGoal,
  onOpenAlbum,
  onToggleFavoriteAlbum,
  onToggleFavoritePhoto,
  onSelectPerson,
  onSelectCategory,
  onUnfollowPerson,
  onUnfollowCategory,
  onSelectTag,
  onExploreGallery,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<CollectionTab>('albums');

  const albumById = useMemo(() => {
    const map = new Map<string, GalleryAlbum>();
    for (const a of albums) map.set(a.id, a);
    return map;
  }, [albums]);

  const savedAlbums = useMemo(
    () => albums.filter((a) => favoriteAlbumIds.has(a.id)),
    [albums, favoriteAlbumIds]
  );

  const savedPhotos = useMemo(() => {
    const list: { photo: PhotoItem; album: GalleryAlbum; photoIndex: number }[] = [];
    for (const album of albums) {
      album.photos.forEach((photo, idx) => {
        if (favoritePhotoIds.has(photo.id)) {
          list.push({ photo, album, photoIndex: idx });
        }
      });
    }
    return list;
  }, [albums, favoritePhotoIds]);

  const historyItems = useMemo(() => {
    return Object.values(viewingProgress)
      .sort((a, b) => b.lastViewedAt.localeCompare(a.lastViewedAt))
      .map((entry) => {
        const album = albumById.get(entry.albumId);
        return album ? { album, progress: entry } : null;
      })
      .filter(
        (x): x is { album: GalleryAlbum; progress: ViewingProgressMap[string] } => x !== null
      );
  }, [viewingProgress, albumById]);

  const followedPeopleList = useMemo(
    () => Object.values(followedPeople).sort((a, b) => b.followedAt.localeCompare(a.followedAt)),
    [followedPeople]
  );

  const followedCategoriesList = useMemo(
    () =>
      Object.values(followedCategories).sort((a, b) => b.followedAt.localeCompare(a.followedAt)),
    [followedCategories]
  );

  const hasFollowUpdates = useMemo(() => {
    for (const p of followedPeopleList) {
      const upd = followUpdatesMap[`person:${p.name}`];
      if (upd && upd.albumCount > p.lastSeenAlbumCount) return true;
    }
    for (const c of followedCategoriesList) {
      const upd = followUpdatesMap[`category:${c.name}`];
      if (upd && upd.albumCount > c.lastSeenAlbumCount) return true;
    }
    return false;
  }, [followedPeopleList, followedCategoriesList, followUpdatesMap]);

  const rank = getExplorerRank(explorerStats);
  const badges = computeExplorerBadges(
    explorerStats,
    savedAlbums.length,
    savedPhotos.length,
    followedPeopleList.length + followedCategoriesList.length
  );
  const unlockedBadgesCount = badges.filter((b) => b.unlocked).length;
  const dailyGoalPct = Math.min(
    100,
    Math.round((explorerStats.todayAlbumsViewed / Math.max(1, explorerStats.dailyGoal)) * 100)
  );

  const handleDownloadPhoto = (
    e: React.MouseEvent,
    photo: PhotoItem,
    albumSlug: string,
    idx: number
  ) => {
    e.stopPropagation();
    const link = document.createElement('a');
    link.href = resolveAssetUrl(photo.src);
    link.download = `${albumSlug}-${idx + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('جاري تنزيل الصورة عالية الدقة');
  };

  const tabs: {
    id: CollectionTab;
    label: string;
    count: number;
    alert?: boolean;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'albums',
      label: 'الألبومات المحفوظة',
      count: savedAlbums.length,
      icon: <Heart size={16} weight="duotone" />,
    },
    {
      id: 'photos',
      label: 'الصور المحفوظة',
      count: savedPhotos.length,
      icon: <Images size={16} weight="duotone" />,
    },
    {
      id: 'history',
      label: 'سجل التصفح',
      count: historyItems.length,
      icon: <Clock size={16} weight="duotone" />,
    },
    {
      id: 'following',
      label: 'المتابَعة',
      count: followedPeopleList.length + followedCategoriesList.length,
      alert: hasFollowUpdates,
      icon: <BellRinging size={16} weight="duotone" />,
    },
  ];

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            مجموعتي في {siteName}
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            إحصاءات تصفحك اليومية، ألبوماتك وصورك المحفوظة، والشخصيات التي تتابعها.
          </p>
        </div>

        {canInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-extrabold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            <DownloadSimple size={16} weight="bold" />
            <span>تثبيت التطبيق على جهازك</span>
          </button>
        )}
      </div>

      {/* Explorer Streak, Rank, Daily Goal & Badges Dashboard */}
      <section
        aria-label="إحصاءات التصفح والأوسمة"
        className="rounded-3xl border p-4 sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Streak & Rank Summary */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="flex items-center gap-3.5">
              <span
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl"
                style={{ backgroundColor: 'var(--accent-soft)' }}
                aria-hidden="true"
              >
                {rank.icon}
              </span>
              <div>
                <p className="text-xs font-bold" style={{ color: 'var(--accent-text)' }}>
                  رتبتك الحالية
                </p>
                <h2 className="font-display text-2xl font-extrabold">{rank.title}</h2>
                <p className="tabular-nums-ar text-xs" style={{ color: 'var(--text-muted)' }}>
                  تصفحت {explorerStats.totalAlbumsViewed} ألبوماً • {explorerStats.totalPhotosViewed}{' '}
                  صورة
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div
                className="rounded-2xl border p-3 text-center"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-center gap-1 text-orange-500">
                  <Flame size={17} weight="fill" aria-hidden="true" />
                  <span
                    className="tabular-nums-ar font-display text-2xl font-extrabold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {explorerStats.streakDays}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  سلسلة حالية
                </p>
              </div>

              <div
                className="rounded-2xl border p-3 text-center"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <p className="tabular-nums-ar font-display text-2xl font-extrabold">
                  {explorerStats.longestStreak}
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  أطول سلسلة
                </p>
              </div>

              <div
                className="rounded-2xl border p-3 text-center"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <p className="tabular-nums-ar font-display text-2xl font-extrabold">
                  {explorerStats.completedAlbumIds.length}
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  ألبومات مكتملة
                </p>
              </div>
            </div>
          </div>

          {/* Daily Goal + Unlockable Badges */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-7">
            <div
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="tabular-nums-ar text-xs font-extrabold">
                  هدف التصفح اليومي ({explorerStats.todayAlbumsViewed} من {explorerStats.dailyGoal}{' '}
                  ألبومات)
                </p>
                <div
                  className="flex items-center gap-1.5 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>الهدف:</span>
                  {[1, 3, 5, 10].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onUpdateDailyGoal(g)}
                      className="tabular-nums-ar cursor-pointer rounded-full border px-2.5 py-0.5 font-bold"
                      style={{
                        borderColor:
                          explorerStats.dailyGoal === g
                            ? 'var(--accent)'
                            : 'var(--border-subtle)',
                        backgroundColor:
                          explorerStats.dailyGoal === g ? 'var(--accent-soft)' : 'transparent',
                        color:
                          explorerStats.dailyGoal === g
                            ? 'var(--accent-text)'
                            : 'var(--text-muted)',
                      }}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${dailyGoalPct}%`,
                    backgroundColor:
                      dailyGoalPct >= 100 ? 'var(--rating-high)' : 'var(--accent)',
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {dailyGoalPct >= 100
                  ? 'أحسنت! أنجزت هدفك اليومي وحافظت على سلسلتك 🔥'
                  : 'استعرض ألبوماً واحداً يومياً على الأقل للحفاظ على سلسلتك.'}
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold">
                  <Medal size={16} weight="duotone" style={{ color: 'var(--accent)' }} />
                  <span className="tabular-nums-ar">
                    أوسمة المستكشف ({unlockedBadgesCount}/{badges.length})
                  </span>
                </span>
              </div>
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                {badges.map((badge) => (
                  <div
                    key={badge.id}
                    title={badge.description}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold"
                    style={{
                      backgroundColor: badge.unlocked
                        ? 'var(--accent-soft)'
                        : 'var(--bg-surface-muted)',
                      borderColor: badge.unlocked ? 'var(--accent)' : 'var(--border-subtle)',
                      color: badge.unlocked ? 'var(--text-primary)' : 'var(--text-muted)',
                      opacity: badge.unlocked ? 1 : 0.55,
                    }}
                  >
                    <span aria-hidden="true">{badge.emoji}</span>
                    <span>{badge.title}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div
        className="no-scrollbar -mx-3 flex flex-nowrap gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
        role="tablist"
        aria-label="أقسام مجموعتي"
      >
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className="relative inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold transition-colors"
              style={{
                backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                color: isSelected ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className="tabular-nums-ar rounded-full px-2 py-0.5 text-xs font-extrabold"
                style={{
                  backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-surface-muted)',
                  color: isSelected ? '#ffffff' : 'var(--text-muted)',
                }}
              >
                {tab.count}
              </span>
              {tab.alert && (
                <span
                  className="h-2.5 w-2.5 rounded-full bg-rose-500"
                  title="توجد ألبومات جديدة!"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Saved Albums */}
      {activeTab === 'albums' &&
        (savedAlbums.length > 0 ? (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {savedAlbums.map((album) => (
              <AlbumCard
                key={album.id}
                album={album}
                viewMode="grid-dense"
                isFavorite={true}
                progressPercent={viewingProgress[album.id]?.percent}
                onToggleFavorite={onToggleFavoriteAlbum}
                onOpenAlbum={(a) => onOpenAlbum(a)}
                onSelectCategory={onSelectCategory}
                onSelectTag={onSelectTag}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Heart size={28} weight="duotone" />}
            title="لم تحفظ أي ألبومات بعد"
            description="اضغط على أيقونة القلب في أي ألبوم لحفظه والرجوع إليه بسهولة من هنا."
            ctaLabel="استكشف الألبومات"
            onCta={onExploreGallery}
          />
        ))}

      {/* Tab 2: Saved Individual Photos */}
      {activeTab === 'photos' &&
        (savedPhotos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {savedPhotos.map(({ photo, album, photoIndex }) => (
              <figure
                key={photo.id}
                onClick={() => onOpenAlbum(album, photoIndex)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenAlbum(album, photoIndex);
                  }
                }}
                className="surface-card group relative aspect-[4/5] cursor-pointer overflow-hidden rounded-2xl bg-neutral-200 dark:bg-neutral-800"
              >
                <img
                  src={resolveAssetUrl(photo.src)}
                  alt={photo.caption}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div
                  className="absolute inset-0 flex flex-col justify-between p-2.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.05) 45%, rgba(0,0,0,0.78) 100%)',
                  }}
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => handleDownloadPhoto(e, photo, album.slug, photoIndex)}
                      aria-label="تنزيل الصورة"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs hover:bg-black/80"
                    >
                      <DownloadSimple size={14} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavoritePhoto(photo.id);
                      }}
                      aria-label="إزالة من الصور المحفوظة"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-rose-400 backdrop-blur-xs hover:bg-rose-600 hover:text-white"
                    >
                      <Trash size={14} weight="bold" />
                    </button>
                  </div>
                  <div className="text-white">
                    <p className="truncate text-xs font-extrabold">{album.title}</p>
                    <p className="tabular-nums-ar text-[10px] text-white/75">
                      صورة {photoIndex + 1} من {album.photoCount ?? album.photos.length}
                    </p>
                  </div>
                </div>
              </figure>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Images size={28} weight="duotone" />}
            title="لا توجد صور محفوظة بعد"
            description="أثناء تصفح أي ألبوم أو داخل العارض السريع، اضغط على أيقونة القلب لحفظ صورك المفضلة في لوحتك الخاصة."
            ctaLabel="استكشف الصور"
            onCta={onExploreGallery}
          />
        ))}

      {/* Tab 3: Viewing History */}
      {activeTab === 'history' &&
        (historyItems.length > 0 ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {historyItems.map(({ album, progress }) => (
              <div
                key={album.id}
                className="surface-card flex items-center gap-3.5 rounded-2xl p-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenAlbum(album, progress.lastPhotoIndex)}
                  className="h-24 w-20 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-neutral-200 dark:bg-neutral-800"
                >
                  <img
                    src={resolveAssetUrl(
                      album.photos[progress.lastPhotoIndex]?.src || album.coverImage
                    )}
                    alt={album.title}
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p
                    className="tabular-nums-ar text-[11px] font-bold"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    صورة {progress.lastPhotoIndex + 1} من {album.photoCount ?? album.photos.length} ({progress.percent}%)
                  </p>
                  <h3 className="font-display line-clamp-1 text-base font-extrabold">
                    {album.title}
                  </h3>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, progress.percent)}%`,
                        backgroundColor:
                          progress.percent >= 100 ? 'var(--rating-high)' : 'var(--accent)',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(album, progress.lastPhotoIndex)}
                    className="inline-flex cursor-pointer items-center gap-1 pt-0.5 text-xs font-extrabold hover:underline"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    <span>
                      {progress.percent >= 100
                        ? 'إعادة المشاهدة'
                        : `تابع من الصورة ${progress.lastPhotoIndex + 1}`}
                    </span>
                    <ArrowLeft size={13} weight="bold" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Clock size={28} weight="duotone" />}
            title="سجل التصفح لا يزال فارغاً"
            description="بمجرد تصفحك لأي ألبوم، سنحفظ مكان توقفك هنا لتكمل المشاهدة بنقرة واحدة."
            ctaLabel="ابدأ التصفح"
            onCta={onExploreGallery}
          />
        ))}

      {/* Tab 4: Following (People & Categories) */}
      {activeTab === 'following' && (
        <div className="space-y-8">
          <section>
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold sm:text-xl">
              <User size={19} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>الشخصيات والموديلز ({followedPeopleList.length})</span>
            </h2>
            {followedPeopleList.length > 0 ? (
              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {followedPeopleList.map((entry) => {
                  const upd = followUpdatesMap[`person:${entry.name}`];
                  const newCount = upd
                    ? Math.max(0, upd.albumCount - entry.lastSeenAlbumCount)
                    : 0;
                  return (
                    <div
                      key={entry.name}
                      className="flex items-center justify-between gap-3 rounded-2xl border p-3.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor:
                          newCount > 0 ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectPerson(entry.name)}
                            className="cursor-pointer truncate font-display text-base font-extrabold hover:text-[var(--accent-text)]"
                          >
                            {entry.name}
                          </button>
                          {newCount > 0 && (
                            <span
                              className="tabular-nums-ar shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              +{newCount} جديد
                            </span>
                          )}
                        </div>
                        <p className="tabular-nums-ar text-xs" style={{ color: 'var(--text-muted)' }}>
                          {upd ? `${upd.albumCount} ألبوم متاح` : 'متابَعة مفعّلة'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectPerson(entry.name)}
                          className="cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          عرض
                        </button>
                        <button
                          type="button"
                          onClick={() => onUnfollowPerson(entry.name)}
                          className="cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                اضغط على زر «تابع» 🔔 بجانب أي شخصية في دليل الشخصيات أو داخل الألبومات ليصلك
                تنبيه فور إضافة ألبومات جديدة لها.
              </p>
            )}
          </section>

          <section>
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold sm:text-xl">
              <SquaresFour size={19} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>التصنيفات المتابَعة ({followedCategoriesList.length})</span>
            </h2>
            {followedCategoriesList.length > 0 ? (
              <div className="mt-3.5 flex flex-wrap gap-2.5">
                {followedCategoriesList.map((entry) => {
                  const upd = followUpdatesMap[`category:${entry.name}`];
                  const newCount = upd
                    ? Math.max(0, upd.albumCount - entry.lastSeenAlbumCount)
                    : 0;
                  return (
                    <div
                      key={entry.name}
                      className="inline-flex items-center gap-2 rounded-full border py-1.5 pl-2 pr-3.5 text-sm font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor:
                          newCount > 0 ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCategory(entry.name)}
                        className="cursor-pointer hover:underline"
                      >
                        {entry.name}
                      </button>
                      {newCount > 0 && (
                        <span
                          className="tabular-nums-ar rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          +{newCount}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onUnfollowCategory(entry.name)}
                        aria-label={`إلغاء متابعة ${entry.name}`}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-xs hover:bg-black/10 dark:hover:bg-white/10"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                تابع تصنيفاتك المفضلة من داخل أي ألبوم لمتابعة أحدث الألبومات فيها.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  ctaLabel: string;
  onCta: () => void;
}> = ({ icon, title, description, ctaLabel, onCta }) => (
  <div
    className="flex flex-col items-center justify-center rounded-3xl border px-6 py-16 text-center"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div
      className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
      style={{
        backgroundColor: 'var(--accent-soft)',
        color: 'var(--accent-text)',
      }}
    >
      {icon}
    </div>
    <h2 className="font-display text-lg font-extrabold">{title}</h2>
    <p className="mt-1.5 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
      {description}
    </p>
    <button
      type="button"
      onClick={onCta}
      className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-extrabold text-white"
      style={{ backgroundColor: 'var(--accent)' }}
    >
      {ctaLabel}
    </button>
  </div>
);
