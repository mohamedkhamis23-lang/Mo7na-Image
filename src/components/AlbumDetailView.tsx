import React, { useState } from 'react';
import {
  ArrowRight,
  Heart,
  ThumbsUp,
  Eye,
  ShareNetwork,
  Play,
  Images,
  DownloadSimple,
  CalendarBlank,
  Tag,
  MagnifyingGlassPlus,
  Check,
  MapPin,
  Trash,
  Users,
} from '@phosphor-icons/react';
import { GalleryAlbum, PhotoItem } from '../types';
import { formatArabicDate, formatCompactNumber } from '../utils/format';
import { resolveAssetUrl } from '../utils/paths';
import { AlbumCard } from './AlbumCard';
import { NativeBannerAd } from './NativeBannerAd';

interface AlbumDetailViewProps {
  album: GalleryAlbum;
  relatedAlbums: GalleryAlbum[];
  isAdminLoggedIn: boolean;
  isFavorite: boolean;
  isLiked: boolean;
  favoritePhotoIds: Set<string>;
  onBack: () => void;
  onToggleFavoriteAlbum: (albumId: string) => void;
  onToggleLikeAlbum: (albumId: string) => void;
  onDeleteAlbum?: (albumId: string) => void;
  onToggleFavoritePhoto: (photoId: string) => void;
  onOpenLightbox: (index: number, autoplay?: boolean) => void;
  onSelectAlbum: (album: GalleryAlbum) => void;
  onSelectCategory: (cat: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectPerson: (personName: string) => void;
  favoriteAlbumIds: Set<string>;
  onShowToast: (msg: string) => void;
}

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({
  album,
  relatedAlbums,
  isAdminLoggedIn,
  isFavorite,
  isLiked,
  favoritePhotoIds,
  onBack,
  onToggleFavoriteAlbum,
  onToggleLikeAlbum,
  onDeleteAlbum,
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

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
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

  return (
    <div className="space-y-8 pb-16">
      {/* Top Breadcrumb & Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ArrowRight size={16} weight="bold" aria-hidden="true" />
            <span>العودة للمعرض</span>
          </button>

          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <button
            type="button"
            onClick={() => onSelectCategory(album.category)}
            className="cursor-pointer font-semibold transition-colors hover:text-[var(--accent-text)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {album.category}
          </button>
          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <span className="max-w-[240px] truncate font-bold sm:max-w-md">{album.title}</span>
        </div>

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
              <button
                type="button"
                onClick={() => onSelectCategory(album.category)}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                {album.category}
              </button>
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
                className="text-sm leading-relaxed sm:text-base"
                style={{ color: 'var(--text-secondary)' }}
              >
                {album.description}
              </p>
            )}

            {/* Stats & Featured People */}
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

            {isAdminLoggedIn && onDeleteAlbum && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`هل أنت متأكد من حذف ألبوم «${album.title}» نهائياً؟`)) {
                    onDeleteAlbum(album.id);
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm font-bold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-400"
              >
                <Trash size={17} weight="bold" />
                <span>حذف</span>
              </button>
            )}
          </div>
        </div>

        {/* People / Models & Tags Rows */}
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
                {album.people.map((person) => (
                  <button
                    key={person}
                    type="button"
                    onClick={() => onSelectPerson(person)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <span>{person}</span>
                  </button>
                ))}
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
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(tag)}
                    className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    #{tag}
                  </button>
                ))}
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
                aria-label={`عرض الصورة ${index + 1}: ${photo.caption}`}
                className="surface-card group relative aspect-[4/5] cursor-pointer overflow-hidden rounded-2xl bg-neutral-200 dark:bg-neutral-800"
              >
                <img
                  src={resolveAssetUrl(photo.src)}
                  alt={photo.caption}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />

                {/* Hover Overlay */}
                <div
                  className="absolute inset-0 flex flex-col justify-between p-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.08) 45%, rgba(0,0,0,0.75) 100%)',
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

                  <div className="space-y-1 text-white">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug">
                      {photo.caption}
                    </p>
                    {photo.location && (
                      <p className="inline-flex items-center gap-1 text-[11px] text-white/80">
                        <MapPin size={11} weight="fill" aria-hidden="true" />
                        <span>{photo.location}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Subtle Always-Visible Index Pill */}
                <span className="tabular-nums-ar pointer-events-none absolute right-2 top-2 rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs group-hover:opacity-0">
                  {index + 1}
                </span>

                {/* Center Zoom Cue */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                    <MagnifyingGlassPlus size={20} weight="bold" />
                  </span>
                </div>
              </figure>
            );
          })}
        </div>
      </section>

      {/* Native Banner Ad */}
      <div className="pt-2">
        <NativeBannerAd />
      </div>

      {/* Related Albums Section */}
      {relatedAlbums.length > 0 && (
        <section className="space-y-4 pt-4" aria-label="ألبومات مشابهة">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold">ألبومات مشابهة قد تعجبك</h2>
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer text-sm font-bold hover:underline"
              style={{ color: 'var(--accent-text)' }}
            >
              تصفح كل الألبومات
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {relatedAlbums.map((rel) => (
              <AlbumCard
                key={rel.id}
                album={rel}
                viewMode="grid-dense"
                isFavorite={favoriteAlbumIds.has(rel.id)}
                onToggleFavorite={onToggleFavoriteAlbum}
                onOpenAlbum={onSelectAlbum}
                onSelectTag={onSelectTag}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
