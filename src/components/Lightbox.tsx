import React, { useEffect, useState } from 'react';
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
} from '@phosphor-icons/react';
import { GalleryAlbum } from '../types';
import { resolveAssetUrl } from '../utils/paths';

interface LightboxProps {
  album: GalleryAlbum;
  initialIndex: number;
  initialAutoplay?: boolean;
  favoritePhotoIds: Set<string>;
  onToggleFavoritePhoto: (photoId: string) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export const Lightbox: React.FC<LightboxProps> = ({
  album,
  initialIndex,
  initialAutoplay = false,
  favoritePhotoIds,
  onToggleFavoritePhoto,
  onClose,
  onShowToast,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const [playing, setPlaying] = useState(initialAutoplay);

  const photos = album.photos;
  const current = photos[index];
  const isFav = favoritePhotoIds.has(current.id);

  const goNext = () => {
    setZoomed(false);
    setIndex((prev) => (prev + 1) % photos.length);
  };

  const goPrev = () => {
    setZoomed(false);
    setIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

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
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photos.length]);

  // Autoplay slideshow
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % photos.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [playing, photos.length]);

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = resolveAssetUrl(current.src);
    link.download = `${album.slug}-${index + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('جاري تنزيل الصورة عالية الدقة');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`عارض الصور - ${album.title}`}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="tabular-nums-ar shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold">
            {index + 1} / {photos.length}
          </span>
          <h2 className="truncate font-display text-sm font-bold sm:text-base">
            {album.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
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
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
        >
          <img
            src={resolveAssetUrl(current.src)}
            alt={current.caption}
            className={`max-h-[70dvh] max-w-full rounded-xl object-contain shadow-2xl transition-transform duration-300 ${
              zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'
            }`}
          />
        </div>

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
            <p className="font-semibold text-white/95">{current.caption}</p>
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
                    setIndex(idx);
                  }}
                  className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg transition-all ${
                    active
                      ? 'ring-2 ring-[var(--accent)] opacity-100 scale-105'
                      : 'opacity-50 hover:opacity-85'
                  }`}
                  aria-label={`الانتقال إلى الصورة ${idx + 1}`}
                >
                  <img src={resolveAssetUrl(photo.src)} alt="" className="h-full w-full object-cover" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
