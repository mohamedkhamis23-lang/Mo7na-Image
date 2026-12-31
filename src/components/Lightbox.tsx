import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  CaretRight,
  CaretLeft,
  DownloadSimple,
  Heart,
  Play,
  Pause,
  MagnifyingGlassPlus,
  MagnifyingGlassMinus,
  Camera,
  MapPin,
  ArrowLeft,
  ArrowCounterClockwise,
  Sparkle,
  Images,
  Star,
  Check,
  Trash,
} from '@phosphor-icons/react';
import { GalleryAlbum } from '../types';
import { resolveAssetUrl } from '../utils/paths';

interface LightboxProps {
  album: GalleryAlbum;
  nextAlbum?: GalleryAlbum | null;
  initialIndex: number;
  initialAutoplay?: boolean;
  isAdminLoggedIn?: boolean;
  favoritePhotoIds: Set<string>;
  onToggleFavoritePhoto: (photoId: string) => void;
  onAdminSetCover?: (album: GalleryAlbum, photoSrc: string) => Promise<void> | void;
  onAdminDeletePhoto?: (album: GalleryAlbum, photoId: string) => Promise<void> | void;
  onPhotoChange?: (album: GalleryAlbum, photoIndex: number) => void;
  onOpenNextAlbum?: (nextAlbum: GalleryAlbum) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

const STORAGE_AUTOADVANCE_KEY = 'marid_autoadvance_next';

export const Lightbox: React.FC<LightboxProps> = ({
  album,
  nextAlbum = null,
  initialIndex,
  initialAutoplay = false,
  isAdminLoggedIn = false,
  favoritePhotoIds,
  onToggleFavoritePhoto,
  onAdminSetCover,
  onAdminDeletePhoto,
  onPhotoChange,
  onOpenNextAlbum,
  onClose,
  onShowToast,
}) => {
  const safeInitial = Math.min(Math.max(0, initialIndex), Math.max(0, album.photos.length - 1));
  const [index, setIndex] = useState(safeInitial);
  const [zoomed, setZoomed] = useState(false);
  const [playing, setPlaying] = useState(initialAutoplay);
  const [showUpNext, setShowUpNext] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_AUTOADVANCE_KEY);
      return raw === null ? true : JSON.parse(raw) === true;
    } catch {
      return true;
    }
  });
  const [countdown, setCountdown] = useState<number | null>(null);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const photos = album.photos;
  const current = photos[index] ?? photos[0];
  const isFav = current ? favoritePhotoIds.has(current.id) : false;

  // Reset state if album changes (e.g. transitioning directly to Up Next album)
  useEffect(() => {
    const clamped = Math.min(Math.max(0, initialIndex), Math.max(0, album.photos.length - 1));
    setIndex(clamped);
    setZoomed(false);
    setShowUpNext(false);
    setCountdown(null);
  }, [album.id, initialIndex, album.photos.length]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTOADVANCE_KEY, JSON.stringify(autoAdvance));
    } catch {
      // ignore
    }
  }, [autoAdvance]);

  // Report photo progress whenever index changes
  useEffect(() => {
    if (photos.length > 0 && onPhotoChange) {
      onPhotoChange(album, index);
    }
  }, [album.id, index]);

  const goNext = () => {
    setZoomed(false);
    if (index >= photos.length - 1) {
      if (nextAlbum && onOpenNextAlbum) {
        setPlaying(false);
        setShowUpNext(true);
        if (autoAdvance) setCountdown(5);
        return;
      }
      setIndex(0);
      return;
    }
    setShowUpNext(false);
    setCountdown(null);
    setIndex((prev) => prev + 1);
  };

  const goPrev = () => {
    setZoomed(false);
    if (showUpNext) {
      setShowUpNext(false);
      setCountdown(null);
      return;
    }
    setIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  // Up Next countdown timer
  useEffect(() => {
    if (!showUpNext || countdown === null || !nextAlbum || !onOpenNextAlbum) return;
    if (countdown <= 0) {
      setShowUpNext(false);
      setCountdown(null);
      onOpenNextAlbum(nextAlbum);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [showUpNext, countdown, nextAlbum, onOpenNextAlbum]);

  // Lock body scroll
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Keyboard navigation (RTL-aware: ArrowLeft moves forward/next, ArrowRight moves back/prev)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goNext();
      else if (e.key === 'ArrowRight') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        if (showUpNext && nextAlbum && onOpenNextAlbum) {
          onOpenNextAlbum(nextAlbum);
        } else {
          setPlaying((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photos.length, index, showUpNext, nextAlbum, autoAdvance]);

  // Autoplay slideshow
  useEffect(() => {
    if (!playing || showUpNext) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => {
        if (prev >= photos.length - 1) {
          if (nextAlbum && onOpenNextAlbum) {
            setPlaying(false);
            setShowUpNext(true);
            if (autoAdvance) setCountdown(5);
            return prev;
          }
          return 0;
        }
        return prev + 1;
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [playing, showUpNext, photos.length, nextAlbum, onOpenNextAlbum, autoAdvance]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      // RTL swipe: swipe right -> next photo, swipe left -> previous photo
      if (dx > 0) goNext();
      else goPrev();
    }
  };

  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      setZoomed((z) => !z);
    } else {
      setZoomed((z) => !z);
    }
    lastTapRef.current = now;
  };

  const handleDownload = () => {
    if (!current) return;
    const link = document.createElement('a');
    link.href = resolveAssetUrl(current.src);
    link.download = `${album.slug}-${index + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('جاري تنزيل الصورة عالية الدقة');
  };

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`عارض الصور - ${album.title}`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="tabular-nums-ar shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold">
            {index + 1} / {photos.length}
          </span>
          <h2 className="truncate font-display text-sm font-bold sm:text-base">{album.title}</h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setShowUpNext(false);
              setCountdown(null);
              setPlaying((p) => !p);
            }}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-bold transition-colors hover:bg-white/20"
            aria-label={playing ? 'إيقاف عرض الشرائح' : 'تشغيل عرض الشرائح'}
          >
            {playing ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
            <span className="hidden sm:inline">{playing ? 'إيقاف' : 'عرض تلقائي'}</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/10 transition-colors hover:bg-white/20"
            aria-label={zoomed ? 'تصغير الصورة' : 'تكبير الصورة'}
          >
            {zoomed ? (
              <MagnifyingGlassMinus size={18} weight="bold" />
            ) : (
              <MagnifyingGlassPlus size={18} weight="bold" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavoritePhoto(current.id)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/10 transition-colors hover:bg-white/20"
            aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
          >
            <Heart
              size={18}
              weight={isFav ? 'fill' : 'bold'}
              className={isFav ? 'text-rose-400' : 'text-white'}
            />
          </button>

          {isAdminLoggedIn && onAdminSetCover && (
            <button
              type="button"
              disabled={album.coverImage === current.src}
              onClick={() => onAdminSetCover(album, current.src)}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors disabled:cursor-default"
              style={{
                backgroundColor:
                  album.coverImage === current.src
                    ? 'rgba(16, 185, 129, 0.35)'
                    : 'rgba(255, 255, 255, 0.12)',
              }}
              aria-label="تعيين كصورة الغلاف"
              title={album.coverImage === current.src ? 'الغلاف الحالي' : 'تعيين كصورة الغلاف'}
            >
              {album.coverImage === current.src ? (
                <Check size={16} weight="bold" className="text-emerald-300" />
              ) : (
                <Star size={16} weight="bold" className="text-amber-300" />
              )}
              <span className="hidden md:inline">
                {album.coverImage === current.src ? 'الغلاف' : 'تعيين كغلاف'}
              </span>
            </button>
          )}

          {isAdminLoggedIn && onAdminDeletePhoto && photos.length > 1 && (
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('حذف هذه الصورة من الألبوم نهائياً؟')) return;
                await onAdminDeletePhoto(album, current.id);
                setIndex((prev) => Math.min(prev, Math.max(0, photos.length - 2)));
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-rose-500/25 text-rose-200 transition-colors hover:bg-rose-600 hover:text-white"
              aria-label="حذف الصورة"
              title="حذف الصورة من الألبوم"
            >
              <Trash size={17} weight="bold" />
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/10 transition-colors hover:bg-white/20"
            aria-label="تنزيل الصورة"
          >
            <DownloadSimple size={18} weight="bold" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/15 transition-colors hover:bg-rose-600"
            aria-label="إغلاق العارض"
          >
            <X size={19} weight="bold" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-4 sm:px-16"
        onClick={onClose}
      >
        {/* Previous Button (Right side in RTL) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          className="absolute right-3 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-all hover:scale-105 hover:bg-black/80 sm:right-5"
          aria-label="الصورة السابقة"
        >
          <CaretRight size={24} weight="bold" />
        </button>

        {/* Image Container */}
        <div
          className="relative flex max-h-full max-w-full items-center justify-center"
          onClick={handleImageClick}
        >
          <img
            src={resolveAssetUrl(current.src)}
            alt={current.caption}
            className={`max-h-[70dvh] max-w-full rounded-xl object-contain shadow-2xl transition-transform duration-300 ${
              zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'
            } ${showUpNext ? 'opacity-25 blur-sm' : 'opacity-100'}`}
          />
        </div>

        {/* Zero-Dead-End Up Next Album Overlay */}
        {showUpNext && nextAlbum && onOpenNextAlbum && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-4 z-20 mx-auto max-w-md rounded-3xl border border-white/15 bg-neutral-900/95 p-5 shadow-2xl backdrop-blur-xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Sparkle size={13} weight="fill" />
                <span>الألبوم التالي — مقترح لك</span>
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-white/75">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoAdvance(checked);
                    if (!checked) setCountdown(null);
                  }}
                />
                <span>انتقال تلقائي</span>
              </label>
            </div>

            <div className="mt-4 flex items-center gap-3.5">
              <img
                src={resolveAssetUrl(nextAlbum.coverImage)}
                alt={nextAlbum.title}
                className="h-24 w-20 shrink-0 rounded-2xl object-cover shadow-md"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="inline-flex items-center gap-1.5 text-xs text-amber-300">
                  <Images size={13} weight="bold" />
                  <span className="tabular-nums-ar">
                    {nextAlbum.category} • {nextAlbum.photos.length} صورة
                  </span>
                </p>
                <h3 className="font-display line-clamp-2 text-lg font-extrabold text-white">
                  {nextAlbum.title}
                </h3>
                {nextAlbum.people.length > 0 && (
                  <p className="truncate text-xs text-white/70">
                    {nextAlbum.people.slice(0, 2).join('، ')}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowUpNext(false);
                  setCountdown(null);
                  onOpenNextAlbum(nextAlbum);
                }}
                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold text-white transition-opacity hover:opacity-95"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>
                  {countdown !== null
                    ? `الانتقال خلال ${countdown} ث...`
                    : 'افتح الألبوم التالي الآن'}
                </span>
                <ArrowLeft size={16} weight="bold" />
              </button>

              {countdown !== null && (
                <button
                  type="button"
                  onClick={() => setCountdown(null)}
                  className="min-h-[44px] cursor-pointer rounded-2xl border border-white/20 px-3.5 text-xs font-bold text-white/80 hover:bg-white/10"
                >
                  إلغاء العدّ
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowUpNext(false);
                setCountdown(null);
                setIndex(0);
              }}
              className="mt-2.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white/70 hover:bg-white/10 hover:text-white"
            >
              <ArrowCounterClockwise size={14} weight="bold" />
              <span>إعادة مشاهدة هذا الألبوم من البداية</span>
            </button>
          </div>
        )}

        {/* Next Button (Left side in RTL) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          className="absolute left-3 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-all hover:scale-105 hover:bg-black/80 sm:left-5"
          aria-label="الصورة التالية"
        >
          <CaretLeft size={24} weight="bold" />
        </button>
      </div>

      {/* Bottom Metadata & Filmstrip */}
      <div className="border-t border-white/10 bg-black/70 px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            {current.caption ? (
              <p className="whitespace-pre-line font-semibold leading-relaxed text-white/95">
                {current.caption}
              </p>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-white/65">
              {current.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} weight="fill" aria-hidden="true" />
                  {current.location}
                </span>
              )}
              {current.camera && (
                <span className="inline-flex items-center gap-1">
                  <Camera size={13} weight="duotone" aria-hidden="true" />
                  {current.camera}
                </span>
              )}
              <span className="tabular-nums-ar">
                {current.width} × {current.height}
              </span>
            </div>
          </div>

          {/* Thumbnail Filmstrip */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {photos.map((photo, idx) => {
              const active = idx === index;
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => {
                    setZoomed(false);
                    setShowUpNext(false);
                    setCountdown(null);
                    setIndex(idx);
                  }}
                  className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg transition-all ${
                    active
                      ? 'scale-105 opacity-100 ring-2 ring-[var(--accent)]'
                      : 'opacity-50 hover:opacity-85'
                  }`}
                  aria-label={`الانتقال إلى الصورة ${idx + 1}`}
                >
                  <img
                    src={resolveAssetUrl(photo.src)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
