import React, { useEffect, useState } from 'react';
import { Images, Heart, ThumbsUp, Eye, User, PencilSimple, Star, Trash } from '@phosphor-icons/react';
import { GalleryAlbum, ViewMode } from '../types';
import { formatCompactNumber } from '../utils/format';
import {
  albumHref,
  categoryHref,
  isPlainLeftClick,
  personHref,
  resolveAssetUrl,
  tagHref,
} from '../utils/paths';

interface AlbumCardProps {
  album: GalleryAlbum;
  viewMode: ViewMode;
  isFavorite: boolean;
  isAdminLoggedIn?: boolean;
  progressPercent?: number;
  onToggleFavorite: (albumId: string) => void;
  onOpenAlbum: (album: GalleryAlbum) => void;
  onSelectCategory?: (category: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectPerson: (personName: string) => void;
  onAdminEditAlbum?: (album: GalleryAlbum) => void;
  onAdminToggleFeatured?: (album: GalleryAlbum) => void;
  onAdminDeleteAlbum?: (album: GalleryAlbum) => void;
}

export const AlbumCard: React.FC<AlbumCardProps> = ({
  album,
  viewMode,
  isFavorite,
  isAdminLoggedIn = false,
  progressPercent,
  onToggleFavorite,
  onOpenAlbum,
  onSelectCategory,
  onSelectTag,
  onSelectPerson,
  onAdminEditAlbum,
  onAdminToggleFeatured,
  onAdminDeleteAlbum,
}) => {
  const [previewIdx, setPreviewIdx] = useState(0);
  const [isHovering, setIsHovering] = useState(false);
  const [manualScrub, setManualScrub] = useState(false);
  const previewPhotos = album.photos.slice(0, 4);
  const activeImage = previewPhotos[previewIdx]?.src ?? album.coverImage;

  // Auto-cycle preview thumbnails on desktop hover for visual curiosity
  useEffect(() => {
    if (!isHovering || manualScrub || previewPhotos.length <= 1) return;
    const t = window.setInterval(() => {
      setPreviewIdx((prev) => (prev + 1) % previewPhotos.length);
    }, 1150);
    return () => window.clearInterval(t);
  }, [isHovering, manualScrub, previewPhotos.length]);

  const isDense = viewMode === 'grid-dense';

  return (
    <article
      className="surface-card group relative flex flex-col overflow-hidden rounded-2xl"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => {
        setIsHovering(false);
        setManualScrub(false);
        setPreviewIdx(0);
      }}
    >
      {/* Cover Image Area */}
      <div
        className={`relative w-full overflow-hidden bg-neutral-200 dark:bg-neutral-800 ${
          isDense ? 'aspect-[4/5]' : 'aspect-[4/3]'
        }`}
      >
        <a
          href={albumHref(album.slug)}
          onClick={(e) => {
            if (isPlainLeftClick(e)) {
              e.preventDefault();
              onOpenAlbum(album);
            }
          }}
          className="block h-full w-full"
          aria-label={`فتح ألبوم ${album.title} (${album.photoCount ?? album.photos.length} صورة)`}
        >
          <img
            src={resolveAssetUrl(activeImage)}
            alt={album.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        </a>

        {/* Subtle Top & Bottom Gradient Vignettes */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-20"
          style={{
            background:
              'linear-gradient(to bottom, rgba(16,14,12,0.58) 0%, rgba(16,14,12,0) 100%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
          style={{
            background:
              'linear-gradient(to top, rgba(16,14,12,0.78) 0%, rgba(16,14,12,0) 100%)',
          }}
        />

        {/* Top-Right Badge: Photo Count */}
        <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
          <Images size={13} weight="bold" aria-hidden="true" />
          <span className="tabular-nums-ar">{album.photoCount ?? album.photos.length} صورة</span>
        </div>

        {/* Top-Left: Favorite Toggle + Quick Admin Actions */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(album.id);
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-transform duration-150 hover:scale-110 hover:bg-black/75"
            aria-label={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
            aria-pressed={isFavorite}
          >
            <Heart
              size={16}
              weight={isFavorite ? 'fill' : 'bold'}
              className={isFavorite ? 'text-rose-400' : 'text-white'}
            />
          </button>

          {isAdminLoggedIn && (onAdminEditAlbum || onAdminToggleFeatured || onAdminDeleteAlbum) && (
            <div className="flex items-center gap-1 rounded-full bg-black/70 p-0.5 backdrop-blur-sm opacity-100 transition-opacity sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover:opacity-100">
              {onAdminEditAlbum && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdminEditAlbum(album);
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/20"
                  aria-label="تعديل الألبوم"
                  title="تعديل الألبوم"
                >
                  <PencilSimple size={14} weight="bold" />
                </button>
              )}
              {onAdminToggleFeatured && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdminToggleFeatured(album);
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/20"
                  aria-label={album.featured ? 'إزالة التمييز' : 'تمييز الألبوم'}
                  title={album.featured ? 'إزالة التمييز' : 'تمييز الألبوم'}
                >
                  <Star
                    size={14}
                    weight={album.featured ? 'fill' : 'bold'}
                    className={album.featured ? 'text-amber-400' : 'text-white'}
                  />
                </button>
              )}
              {onAdminDeleteAlbum && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`هل أنت متأكد من حذف ألبوم «${album.title}» نهائياً؟`)) {
                      onAdminDeleteAlbum(album);
                    }
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-rose-300 transition-colors hover:bg-rose-600 hover:text-white"
                  aria-label="حذف الألبوم"
                  title="حذف الألبوم"
                >
                  <Trash size={14} weight="bold" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom Overlay Stats & Quick Scrub Preview Bars */}
        <div className="absolute inset-x-2.5 bottom-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-white/95">
            <span className="inline-flex items-center gap-1 rounded-md bg-black/45 px-1.5 py-0.5 backdrop-blur-xs">
              <ThumbsUp size={12} weight="fill" className="text-emerald-400" aria-hidden="true" />
              <span className="tabular-nums-ar">{album.rating}%</span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-md bg-black/45 px-1.5 py-0.5 backdrop-blur-xs">
              <Eye size={12} weight="bold" aria-hidden="true" />
              <span className="tabular-nums-ar">{formatCompactNumber(album.views)}</span>
            </span>
          </div>

          {previewPhotos.length > 1 && (
            <div
              className="grid gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              style={{ gridTemplateColumns: `repeat(${previewPhotos.length}, minmax(0, 1fr))` }}
              onClick={(e) => e.stopPropagation()}
            >
              {previewPhotos.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onMouseEnter={() => {
                    setManualScrub(true);
                    setPreviewIdx(idx);
                  }}
                  onClick={() => onOpenAlbum(album)}
                  aria-label={`معاينة الصورة ${idx + 1}`}
                  className="h-1 cursor-pointer rounded-full transition-colors"
                  style={{
                    backgroundColor:
                      idx === previewIdx ? '#ffffff' : 'rgba(255, 255, 255, 0.35)',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Subtle viewing progress bar for partially viewed albums */}
        {typeof progressPercent === 'number' && progressPercent > 0 && progressPercent < 100 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/40">
            <div
              className="h-full"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>
        )}
      </div>

      {/* Editorial Card Footer */}
      <div className={`flex flex-1 flex-col justify-between ${isDense ? 'p-3' : 'p-4'}`}>
        <div>
          <h3
            className={`font-display font-bold leading-snug transition-colors hover:text-[var(--accent-text)] ${
              isDense ? 'line-clamp-2 text-[14px]' : 'line-clamp-2 text-base'
            }`}
          >
            <a
              href={albumHref(album.slug)}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onOpenAlbum(album);
                }
              }}
              className="block"
            >
              {album.title}
            </a>
          </h3>

          {!isDense && album.description && (
            <p
              className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {album.description}
            </p>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {/* People / Models + Category Row */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {album.people.slice(0, isDense ? 2 : 3).map((person) => (
                <a
                  key={person}
                  href={personHref(person)}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onSelectPerson(person);
                    }
                  }}
                  className="inline-flex max-w-[140px] cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors hover:text-[var(--accent-text)]"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <User size={11} weight="bold" className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{person}</span>
                </a>
              ))}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              {(album.categories && album.categories.length > 0
                ? album.categories
                : [album.category]
              )
                .slice(0, 2)
                .map((cat) => (
                  <a
                    key={cat}
                    href={categoryHref(cat)}
                    onClick={(e) => {
                      if (isPlainLeftClick(e) && onSelectCategory) {
                        e.preventDefault();
                        onSelectCategory(cat);
                      }
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors hover:text-[var(--accent-text)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {cat}
                  </a>
                ))}
              {album.categories && album.categories.length > 2 && (
                <span
                  className="tabular-nums-ar rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-muted)',
                  }}
                >
                  +{album.categories.length - 2}
                </span>
              )}
            </div>
          </div>

          {/* Top Tags */}
          {album.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {album.tags.slice(0, isDense ? 2 : 3).map((tag) => (
                <a
                  key={tag}
                  href={tagHref(tag)}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onSelectTag(tag);
                    }
                  }}
                  className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors hover:text-[var(--accent-text)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-muted)',
                  }}
                >
                  #{tag}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
