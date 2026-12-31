import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  ArrowSquareOut,
  Heart,
  ThumbsUp,
  Eye,
  ShareNetwork,
  Play,
  Images,
  LinkSimple,
  DownloadSimple,
  CalendarBlank,
  Tag,
  MagnifyingGlassPlus,
  Check,
  MapPin,
  Trash,
  Users,
  Bell,
  BellRinging,
  Sparkle,
  ChatCircleText,
  PaperPlaneTilt,
  Clock,
  PencilSimple,
  Star,
  UploadSimple,
  ShieldCheck,
  SpinnerGap,
} from '@phosphor-icons/react';
import type {
  AlbumComment,
  AlbumReactions,
  FollowedEntityEntry,
  GalleryAlbum,
  PhotoItem,
  ReactionKey,
  ViewingProgressEntry,
} from '../types';
import {
  addAlbumCommentApi,
  deleteAlbumCommentApi,
  toggleAlbumReactionApi,
} from '../services/api';
import { REACTION_META } from '../utils/engagement';
import { formatArabicDate, formatCompactNumber } from '../utils/format';
import {
  albumHref,
  categoryHref,
  homeHref,
  isPlainLeftClick,
  personHref,
  resolveAssetUrl,
  tagHref,
} from '../utils/paths';
import { AlbumCard } from './AlbumCard';
import { NativeBannerAd } from './NativeBannerAd';

interface AlbumDetailViewProps {
  album: GalleryAlbum;
  relatedAlbums: GalleryAlbum[];
  initialReactions?: AlbumReactions;
  initialComments?: AlbumComment[];
  userReactions: ReactionKey[];
  viewingProgress?: ViewingProgressEntry;
  followedPeople: Record<string, FollowedEntityEntry>;
  followedCategories: Record<string, FollowedEntityEntry>;
  isAdminLoggedIn: boolean;
  isFavorite: boolean;
  isLiked: boolean;
  favoritePhotoIds: Set<string>;
  onBack: () => void;
  onToggleFavoriteAlbum: (albumId: string) => void;
  onToggleLikeAlbum: (albumId: string) => void;
  onToggleReaction: (albumId: string, key: ReactionKey) => void;
  onToggleFollowPerson: (personName: string) => void;
  onToggleFollowCategory: (catName: string) => void;
  onDeleteAlbum?: (albumId: string) => void;
  onAdminEditAlbum?: (album: GalleryAlbum) => void;
  onAdminToggleFeatured?: (album: GalleryAlbum) => Promise<void> | void;
  onAdminSetCover?: (album: GalleryAlbum, photoSrc: string) => Promise<void> | void;
  onAdminDeletePhoto?: (album: GalleryAlbum, photoId: string) => Promise<void> | void;
  onAdminAddPhotos?: (album: GalleryAlbum, files: File[]) => Promise<void> | void;
  onToggleFavoritePhoto: (photoId: string) => void;
  onOpenLightbox: (index: number, autoplay?: boolean) => void;
  onSelectAlbum: (album: GalleryAlbum) => void;
  onSelectCategory: (cat: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectPerson: (personName: string) => void;
  favoriteAlbumIds: Set<string>;
  onShowToast: (msg: string) => void;
}

const DEFAULT_REACTIONS: AlbumReactions = { amazing: 0, creative: 0, quality: 0, loved: 0 };

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({
  album,
  relatedAlbums,
  initialReactions,
  initialComments,
  userReactions,
  viewingProgress,
  followedPeople,
  followedCategories,
  isAdminLoggedIn,
  isFavorite,
  isLiked,
  favoritePhotoIds,
  onBack,
  onToggleFavoriteAlbum,
  onToggleLikeAlbum,
  onToggleReaction,
  onToggleFollowPerson,
  onToggleFollowCategory,
  onDeleteAlbum,
  onAdminEditAlbum,
  onAdminToggleFeatured,
  onAdminSetCover,
  onAdminDeletePhoto,
  onAdminAddPhotos,
  onToggleFavoritePhoto,
  onOpenLightbox,
  onSelectAlbum,
  onSelectCategory,
  onSelectTag,
  onSelectPerson,
  favoriteAlbumIds,
  onShowToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [reactions, setReactions] = useState<AlbumReactions>(
    initialReactions ?? DEFAULT_REACTIONS
  );
  const [comments, setComments] = useState<AlbumComment[]>(initialComments ?? []);
  const [commentAuthor, setCommentAuthor] = useState('');
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);
  const [togglingFeatured, setTogglingFeatured] = useState(false);
  const adminUploadRef = useRef<HTMLInputElement>(null);

  const handleAdminUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !onAdminAddPhotos) return;
    setUploadingPhotos(true);
    try {
      await onAdminAddPhotos(album, Array.from(fileList));
    } finally {
      setUploadingPhotos(false);
      if (adminUploadRef.current) adminUploadRef.current.value = '';
    }
  };

  useEffect(() => {
    setReactions(initialReactions ?? DEFAULT_REACTIONS);
  }, [album.id, initialReactions]);

  useEffect(() => {
    setComments(initialComments ?? []);
  }, [album.id, initialComments]);

  const upNextAlbum = relatedAlbums[0] ?? null;

  const handleShare = async () => {
    const url = window.location.href;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: album.title,
          text: `شاهد ألبوم «${album.title}» (${album.photos.length} صورة)`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onShowToast('تم نسخ رابط الألبوم بنجاح');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('يمكنك نسخ الرابط من شريط العنوان');
    }
  };

  const handleDownloadPhoto = (e: React.MouseEvent, photo: PhotoItem, idx: number) => {
    e.stopPropagation();
    const link = document.createElement('a');
    link.href = resolveAssetUrl(photo.src);
    link.download = `${album.slug}-${idx + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast(`جاري تنزيل الصورة ${idx + 1}`);
  };

  const handleReactionClick = async (key: ReactionKey) => {
    const alreadyActive = userReactions.includes(key);
    onToggleReaction(album.id, key);
    setReactions((prev) => ({
      ...prev,
      [key]: Math.max(0, (prev[key] || 0) + (alreadyActive ? -1 : 1)),
    }));
    try {
      const res = await toggleAlbumReactionApi(album.id, key, alreadyActive ? 'remove' : 'add');
      setReactions(res.reactions);
    } catch {
      // keep optimistic count
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (trimmed.length < 2) {
      onShowToast('يرجى كتابة تعليق لا يقل عن حرفين');
      return;
    }
    setPostingComment(true);
    try {
      const res = await addAlbumCommentApi(album.id, {
        author: commentAuthor.trim() || undefined,
        content: trimmed,
      });
      setComments((prev) => [res.comment, ...prev]);
      setCommentText('');
      onShowToast('تم نشر تعليقك بنجاح');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر نشر التعليق');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await deleteAlbumCommentApi(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onShowToast('تم حذف التعليق');
    } catch {
      onShowToast('تعذر حذف التعليق');
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Top Breadcrumb & Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="مسار التنقل"
          className="flex flex-wrap items-center gap-2 text-xs sm:text-sm"
        >
          <a
            href={homeHref()}
            onClick={(e) => {
              if (isPlainLeftClick(e)) {
                e.preventDefault();
                onBack();
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ArrowRight size={16} weight="bold" aria-hidden="true" />
            <span>العودة للمعرض</span>
          </a>

          <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>/</span>
          <a
            href={categoryHref(album.category)}
            onClick={(e) => {
              if (isPlainLeftClick(e)) {
                e.preventDefault();
                onSelectCategory(album.category);
              }
            }}
            className="cursor-pointer font-semibold transition-colors hover:text-[var(--accent-text)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {album.category}
          </a>
          <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>/</span>
          <span className="max-w-[240px] truncate font-bold sm:max-w-md" aria-current="page">
            {album.title}
          </span>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {viewingProgress &&
            viewingProgress.lastPhotoIndex > 0 &&
            viewingProgress.lastPhotoIndex < album.photos.length - 1 && (
              <button
                type="button"
                onClick={() => onOpenLightbox(viewingProgress.lastPhotoIndex, false)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors hover:opacity-90 sm:text-sm"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                <Clock size={15} weight="bold" aria-hidden="true" />
                <span>تابع من الصورة {viewingProgress.lastPhotoIndex + 1}</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => onOpenLightbox(0, true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 sm:text-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Play size={15} weight="fill" aria-hidden="true" />
            <span>عرض الشرائح</span>
          </button>
        </div>
      </div>

      {/* Editorial Album Header Card */}
      <section
        className="rounded-3xl border p-5 sm:p-7"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(album.categories && album.categories.length > 0
                ? album.categories
                : [album.category]
              ).map((cat) => {
                const followed = Boolean(followedCategories[cat]);
                return (
                  <div
                    key={cat}
                    className="inline-flex items-center overflow-hidden rounded-full border"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: followed ? 'var(--accent)' : 'transparent',
                    }}
                  >
                    <a
                      href={categoryHref(cat)}
                      onClick={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                          onSelectCategory(cat);
                        }
                      }}
                      className="cursor-pointer px-3 py-1 text-xs font-bold transition-opacity hover:opacity-85"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {cat}
                    </a>
                    <button
                      type="button"
                      onClick={() => onToggleFollowCategory(cat)}
                      className="inline-flex cursor-pointer items-center gap-1 border-r px-2 py-1 text-[11px] font-bold transition-colors"
                      style={{
                        borderColor: 'var(--accent)',
                        backgroundColor: followed ? 'var(--accent)' : 'transparent',
                        color: followed ? '#ffffff' : 'var(--accent-text)',
                      }}
                      aria-pressed={followed}
                      title={followed ? `تتابع ${cat}` : `تابع تصنيف ${cat}`}
                    >
                      {followed ? (
                        <BellRinging size={11} weight="fill" />
                      ) : (
                        <Bell size={11} weight="bold" />
                      )}
                    </button>
                  </div>
                );
              })}
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Images size={14} weight="duotone" aria-hidden="true" />
                <span className="tabular-nums-ar">{album.photos.length} صورة عالية الدقة</span>
              </span>
              <span
                className="inline-flex items-center gap-1 text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                <CalendarBlank size={14} aria-hidden="true" />
                {formatArabicDate(album.publishedAt)}
              </span>
            </div>

            <h1 className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">
              {album.title}
            </h1>

            {album.description && (
              <p
                className="whitespace-pre-line text-sm leading-relaxed sm:text-base"
                style={{ color: 'var(--text-secondary)' }}
              >
                {album.description}
              </p>
            )}

            {/* Stats */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
              <div
                className="flex items-center gap-4 text-xs font-semibold sm:text-sm"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <Eye size={16} weight="duotone" aria-hidden="true" />
                  <span className="tabular-nums-ar">{formatCompactNumber(album.views)} مشاهدة</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp
                    size={16}
                    weight="fill"
                    style={{ color: 'var(--rating-high)' }}
                    aria-hidden="true"
                  />
                  <span className="tabular-nums-ar">
                    {album.rating}% ({formatCompactNumber(album.likes)})
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleLikeAlbum(album.id)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-all"
              style={{
                backgroundColor: isLiked ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                borderColor: isLiked ? 'var(--accent)' : 'var(--border-subtle)',
                color: isLiked ? 'var(--accent-text)' : 'var(--text-primary)',
              }}
              aria-pressed={isLiked}
            >
              <ThumbsUp size={17} weight={isLiked ? 'fill' : 'bold'} />
              <span>{isLiked ? 'أعجبني' : 'إعجاب'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFavoriteAlbum(album.id)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-all"
              style={{
                backgroundColor: isFavorite
                  ? 'rgba(244, 63, 94, 0.12)'
                  : 'var(--bg-surface-muted)',
                borderColor: isFavorite ? 'rgb(244, 63, 94)' : 'var(--border-subtle)',
                color: isFavorite ? 'rgb(225, 29, 72)' : 'var(--text-primary)',
              }}
              aria-pressed={isFavorite}
            >
              <Heart size={17} weight={isFavorite ? 'fill' : 'bold'} />
              <span>{isFavorite ? 'محفوظ بالمفضلة' : 'حفظ'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-all hover:border-[var(--border-strong)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {copied ? <Check size={17} weight="bold" /> : <ShareNetwork size={17} weight="bold" />}
              <span>{copied ? 'تم النسخ' : 'مشاركة'}</span>
            </button>
          </div>
        </div>

        {/* Dedicated Admin Management Bar (visible ONLY to logged-in Admin) */}
        {isAdminLoggedIn && (
          <div
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--accent)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <ShieldCheck size={14} weight="fill" aria-hidden="true" />
                <span>أدوات الإدارة</span>
              </span>
              <span
                className="hidden max-w-[260px] truncate rounded-lg border px-2.5 py-1 font-mono text-[11px] sm:inline-block"
                dir="ltr"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
                title={album.slug}
              >
                /{album.slug}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onAdminEditAlbum && (
                <button
                  type="button"
                  onClick={() => onAdminEditAlbum(album)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white transition-opacity hover:opacity-95"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <PencilSimple size={15} weight="bold" />
                  <span>تعديل الألبوم</span>
                </button>
              )}

              {onAdminToggleFeatured && (
                <button
                  type="button"
                  disabled={togglingFeatured}
                  onClick={async () => {
                    setTogglingFeatured(true);
                    try {
                      await onAdminToggleFeatured(album);
                    } finally {
                      setTogglingFeatured(false);
                    }
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors disabled:opacity-50"
                  style={{
                    backgroundColor: album.featured
                      ? 'rgba(245, 158, 11, 0.14)'
                      : 'var(--bg-surface)',
                    borderColor: album.featured
                      ? 'rgb(245, 158, 11)'
                      : 'var(--border-subtle)',
                    color: album.featured ? 'rgb(217, 119, 6)' : 'var(--text-primary)',
                  }}
                  aria-pressed={Boolean(album.featured)}
                >
                  <Star
                    size={15}
                    weight={album.featured ? 'fill' : 'bold'}
                    className={album.featured ? 'text-amber-500' : ''}
                  />
                  <span>{album.featured ? 'ألبوم مميز' : 'تمييز'}</span>
                </button>
              )}

              {onAdminAddPhotos && (
                <>
                  <button
                    type="button"
                    disabled={uploadingPhotos}
                    onClick={() => adminUploadRef.current?.click()}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {uploadingPhotos ? (
                      <SpinnerGap size={15} className="animate-spin" />
                    ) : (
                      <UploadSimple size={15} weight="bold" />
                    )}
                    <span>{uploadingPhotos ? 'جاري الرفع...' : 'إضافة صور'}</span>
                  </button>
                  <input
                    ref={adminUploadRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleAdminUploadFiles(e.target.files)}
                  />
                </>
              )}

              {onDeleteAlbum && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`هل أنت متأكد من حذف ألبوم «${album.title}» نهائياً؟`)) {
                      onDeleteAlbum(album.id);
                    }
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-400"
                >
                  <Trash size={15} weight="bold" />
                  <span>حذف الألبوم</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* People / Models (with Follow Bell) & Tags Rows */}
        {(album.people.length > 0 || album.tags.length > 0) && (
          <div
            className="mt-5 space-y-3 border-t pt-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {album.people.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 text-xs font-bold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Users size={14} weight="duotone" aria-hidden="true" />
                  الشخصيات / الموديلز:
                </span>
                {album.people.map((person) => {
                  const following = Boolean(followedPeople[person]);
                  return (
                    <div
                      key={person}
                      className="inline-flex items-center overflow-hidden rounded-xl border"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                      }}
                    >
                      <a
                        href={personHref(person)}
                        onClick={(e) => {
                          if (isPlainLeftClick(e)) {
                            e.preventDefault();
                            onSelectPerson(person);
                          }
                        }}
                        className="cursor-pointer px-3 py-1 text-xs font-bold transition-opacity hover:opacity-85"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        {person}
                      </a>
                      <button
                        type="button"
                        onClick={() => onToggleFollowPerson(person)}
                        aria-label={following ? `إلغاء متابعة ${person}` : `متابعة ${person}`}
                        title={following ? 'تتابع هذه الشخصية' : 'تابع ليصلك جديدها'}
                        className="inline-flex cursor-pointer items-center gap-1 border-r px-2.5 py-1 text-[11px] font-bold transition-colors"
                        style={{
                          borderColor: 'var(--accent)',
                          backgroundColor: following ? 'var(--accent)' : 'transparent',
                          color: following ? '#ffffff' : 'var(--accent-text)',
                        }}
                      >
                        {following ? (
                          <BellRinging size={12} weight="fill" />
                        ) : (
                          <Bell size={12} weight="bold" />
                        )}
                        <span>{following ? 'متابَع' : 'تابع'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {album.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 text-xs font-bold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Tag size={14} weight="duotone" aria-hidden="true" />
                  الوسوم المرتبطة:
                </span>
                {album.tags.map((tag) => (
                  <a
                    key={tag}
                    href={tagHref(tag)}
                    onClick={(e) => {
                      if (isPlainLeftClick(e)) {
                        e.preventDefault();
                        onSelectTag(tag);
                      }
                    }}
                    className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    #{tag}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Admin-only Original Album Source Reference */}
        {isAdminLoggedIn && (album.sourceUrl || album.sourceWebsite) && (
          <div className="mt-4 space-y-1.5 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-600 dark:text-sky-400">
                <LinkSimple size={14} weight="bold" aria-hidden="true" />
                <span>مرجع المصدر الأصلي (للمدير فقط)</span>
              </span>
              {album.sourceWebsite && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {album.sourceWebsite}
                </span>
              )}
            </div>
            {album.sourceUrl && (
              <div
                className="flex items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="shrink-0 font-semibold">الصفحة الأصلية:</span>
                <a
                  href={album.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  dir="ltr"
                  className="inline-flex items-center gap-1 truncate font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  <span className="truncate">{album.sourceUrl}</span>
                  <ArrowSquareOut size={12} className="shrink-0" />
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      {/* High-Density Gallery Photo Grid */}
      <section aria-label="صور الألبوم">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {album.photos.map((photo, index) => {
            const isPhotoFav = favoritePhotoIds.has(photo.id);
            return (
              <figure
                key={photo.id}
                onClick={() => onOpenLightbox(index, false)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenLightbox(index, false);
                  }
                }}
                aria-label={`عرض الصورة ${index + 1}${photo.caption ? `: ${photo.caption}` : ''}`}
                className="surface-card group flex cursor-pointer flex-col overflow-hidden rounded-2xl"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                  <img
                    src={resolveAssetUrl(photo.src)}
                    alt={photo.caption || `${album.title} — ${index + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />

                  {/* Hover Overlay */}
                  <div
                    className="absolute inset-0 flex flex-col justify-between p-2.5 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100"
                    style={{
                      background:
                        'linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.08) 45%, rgba(0,0,0,0.65) 100%)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="tabular-nums-ar rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-xs">
                        {index + 1} / {album.photos.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavoritePhoto(photo.id);
                          }}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-transform hover:scale-110"
                          aria-label={isPhotoFav ? 'إزالة الصورة من المفضلة' : 'حفظ الصورة'}
                        >
                          <Heart
                            size={15}
                            weight={isPhotoFav ? 'fill' : 'bold'}
                            className={isPhotoFav ? 'text-rose-400' : 'text-white'}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDownloadPhoto(e, photo, index)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-transform hover:scale-110"
                          aria-label="تنزيل الصورة"
                        >
                          <DownloadSimple size={15} weight="bold" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {photo.location && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-white/90">
                          <MapPin size={11} weight="fill" aria-hidden="true" />
                          <span>{photo.location}</span>
                        </p>
                      )}

                      {isAdminLoggedIn && (onAdminSetCover || onAdminDeletePhoto) && (
                        <div className="flex items-center justify-between gap-1.5">
                          {onAdminSetCover && (
                            <button
                              type="button"
                              disabled={album.coverImage === photo.src || busyPhotoId === photo.id}
                              onClick={async (e) => {
                                e.stopPropagation();
                                setBusyPhotoId(photo.id);
                                try {
                                  await onAdminSetCover(album, photo.src);
                                } finally {
                                  setBusyPhotoId(null);
                                }
                              }}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-bold text-white backdrop-blur-xs transition-colors disabled:cursor-default"
                              style={{
                                backgroundColor:
                                  album.coverImage === photo.src
                                    ? 'rgba(16, 185, 129, 0.9)'
                                    : 'rgba(0, 0, 0, 0.7)',
                              }}
                              title={
                                album.coverImage === photo.src
                                  ? 'هذه الصورة هي الغلاف الحالي'
                                  : 'تعيين كصورة الغلاف'
                              }
                            >
                              {album.coverImage === photo.src ? (
                                <>
                                  <Check size={12} weight="bold" />
                                  <span>الغلاف</span>
                                </>
                              ) : (
                                <>
                                  <Star size={12} weight="bold" />
                                  <span>غلاف</span>
                                </>
                              )}
                            </button>
                          )}

                          {onAdminDeletePhoto && album.photos.length > 1 && (
                            <button
                              type="button"
                              disabled={busyPhotoId === photo.id}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!window.confirm('حذف هذه الصورة من الألبوم نهائياً؟')) return;
                                setBusyPhotoId(photo.id);
                                try {
                                  await onAdminDeletePhoto(album, photo.id);
                                } finally {
                                  setBusyPhotoId(null);
                                }
                              }}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-rose-600/85 text-white backdrop-blur-xs transition-colors hover:bg-rose-600 disabled:opacity-50"
                              aria-label="حذف الصورة من الألبوم"
                              title="حذف الصورة من الألبوم"
                            >
                              <Trash size={13} weight="bold" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Subtle Always-Visible Index / Cover Pill */}
                  <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1 group-hover:opacity-0">
                    <span className="tabular-nums-ar rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                      {index + 1}
                    </span>
                    {isAdminLoggedIn && album.coverImage === photo.src && (
                      <span className="rounded-md bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                        الغلاف
                      </span>
                    )}
                  </div>

                  {/* Center Zoom Cue */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                      <MagnifyingGlassPlus size={20} weight="bold" />
                    </span>
                  </div>
                </div>

                {photo.caption && (
                  <figcaption
                    className="whitespace-pre-line border-t px-3 py-2.5 text-xs font-medium leading-relaxed"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {photo.caption}
                  </figcaption>
                )}
              </figure>
            );
          })}
        </div>
      </section>

      {/* 1-Tap Visual Micro-Reactions Bar */}
      <section
        aria-label="تفاعلك مع الألبوم"
        className="rounded-3xl border p-4 sm:p-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            ما رأيك في هذا الألبوم؟ اضغط للتفاعل السريع
          </p>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            تفاعلك يحسّن مختاراتك المخصصة
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {REACTION_META.map((item) => {
            const active = userReactions.includes(item.key);
            const count = reactions[item.key] || 0;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleReactionClick(item.key)}
                aria-pressed={active}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-bold transition-all active:scale-95"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                  color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                }}
              >
                <span className="text-base leading-none" aria-hidden="true">
                  {item.emoji}
                </span>
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className="tabular-nums-ar rounded-full px-1.5 py-0.5 text-[11px] font-extrabold"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                      color: active ? '#ffffff' : 'var(--text-muted)',
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* High-Momentum "Up Next Album" Card (Zero Dead Ends — Above Ads & Comments) */}
      {upNextAlbum && (
        <section
          aria-label="الألبوم التالي المقترح"
          className="overflow-hidden rounded-3xl border p-4 sm:p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onSelectAlbum(upNextAlbum)}
              className="h-32 w-full shrink-0 cursor-pointer overflow-hidden rounded-2xl bg-neutral-200 dark:bg-neutral-800 sm:h-28 sm:w-40"
            >
              <img
                src={resolveAssetUrl(upNextAlbum.coverImage)}
                alt={upNextAlbum.title}
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
              />
            </button>
            <div className="min-w-0 flex-1 space-y-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-extrabold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                <Sparkle size={12} weight="fill" />
                <span>التالي مباشرة — ألبوم مقترح لك</span>
              </span>
              <h3 className="font-display line-clamp-2 text-lg font-extrabold sm:text-xl">
                {upNextAlbum.title}
              </h3>
              <p className="tabular-nums-ar text-xs" style={{ color: 'var(--text-muted)' }}>
                {upNextAlbum.category} • {upNextAlbum.photoCount ?? upNextAlbum.photos.length} صورة
                {upNextAlbum.people.length > 0
                  ? ` • ${upNextAlbum.people.slice(0, 2).join('، ')}`
                  : ''}
              </p>
            </div>
            <a
              href={albumHref(upNextAlbum.slug)}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onSelectAlbum(upNextAlbum);
                }
              }}
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-extrabold text-white transition-opacity hover:opacity-95 active:scale-95"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <span>استعرض الألبوم التالي</span>
              <ArrowLeft size={16} weight="bold" />
            </a>
          </div>
        </section>
      )}

      {/* Native Banner Ad */}
      <div className="pt-2">
        <NativeBannerAd />
      </div>

      {/* Related Albums Section */}
      {relatedAlbums.length > 0 && (
        <section className="space-y-4 pt-2" aria-label="ألبومات مشابهة">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold">ألبومات مشابهة قد تعجبك</h2>
            <a
              href={homeHref()}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onBack();
                }
              }}
              className="cursor-pointer text-sm font-bold hover:underline"
              style={{ color: 'var(--accent-text)' }}
            >
              تصفح كل الألبومات
            </a>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {relatedAlbums.map((rel) => (
              <AlbumCard
                key={rel.id}
                album={rel}
                viewMode="grid-dense"
                isFavorite={favoriteAlbumIds.has(rel.id)}
                isAdminLoggedIn={isAdminLoggedIn}
                onToggleFavorite={onToggleFavoriteAlbum}
                onOpenAlbum={onSelectAlbum}
                onSelectCategory={onSelectCategory}
                onSelectTag={onSelectTag}
                onSelectPerson={onSelectPerson}
                onAdminEditAlbum={onAdminEditAlbum}
                onAdminToggleFeatured={onAdminToggleFeatured}
                onAdminDeleteAlbum={onDeleteAlbum ? (a) => onDeleteAlbum(a.id) : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* Lightweight Comments Section */}
      <section
        aria-label="تعليقات الزوار"
        className="rounded-3xl border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <ChatCircleText size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
          <h2 className="font-display text-lg font-extrabold">
            التعليقات ({comments.length})
          </h2>
        </div>

        <form onSubmit={handleCommentSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={commentAuthor}
              onChange={(e) => setCommentAuthor(e.target.value)}
              placeholder="اسمك (اختياري)"
              maxLength={48}
              className="h-10 rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            />
            <div className="flex gap-2 sm:col-span-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="اكتب رأيك أو تعليقك حول هذا الألبوم..."
                maxLength={600}
                className="h-10 flex-1 rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="submit"
                disabled={postingComment}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <PaperPlaneTilt size={15} weight="fill" />
                <span>إرسال</span>
              </button>
            </div>
          </div>
        </form>

        {comments.length > 0 ? (
          <div className="mt-5 space-y-2.5">
            {comments.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-3 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-extrabold">{c.author}</span>
                    <span style={{ color: 'var(--text-muted)' }}>•</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {formatArabicDate(c.createdAt)}
                    </span>
                  </div>
                  <p
                    className="whitespace-pre-line text-sm leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {c.content}
                  </p>
                </div>
                {isAdminLoggedIn && (
                  <button
                    type="button"
                    onClick={() => handleDeleteComment(c.id)}
                    aria-label="حذف التعليق"
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-xs" style={{ color: 'var(--text-muted)' }}>
            كن أول من يترك تعليقاً على هذا الألبوم.
          </p>
        )}
      </section>
    </div>
  );
};
