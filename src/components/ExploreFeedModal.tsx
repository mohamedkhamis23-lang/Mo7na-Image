import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  Bell,
  BellRinging,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Heart,
  Images,
  Lightning,
  Pause,
  Play,
  ShareNetwork,
  User,
  X,
} from '@phosphor-icons/react';
import type { ExplorePhotoItem } from '../types';
import { resolveAssetUrl } from '../utils/paths';

interface ExploreFeedModalProps {
  items: ExplorePhotoItem[];
  loading: boolean;
  favoritePhotoIds: Set<string>;
  followedPeople: Record<string, unknown>;
  onToggleFavoritePhoto: (photoId: string) => void;
  onToggleFollowPerson: (personName: string) => void;
  onOpenAlbum: (slug: string, photoIndex: number) => void;
  onPhotoViewed: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export const ExploreFeedModal: React.FC<ExploreFeedModalProps> = ({
  items,
  loading,
  favoritePhotoIds,
  followedPeople,
  onToggleFavoritePhoto,
  onToggleFollowPerson,
  onOpenAlbum,
  onPhotoViewed,
  onClose,
  onShowToast,
}) => {
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const current = items[index];
  const isFav = current ? favoritePhotoIds.has(current.photo.id) : false;

  const goNext = () => {
    if (items.length === 0) return;
    setIndex((prev) => (prev + 1) % items.length);
    onPhotoViewed();
  };

  const goPrev = () => {
    if (items.length === 0) return;
    setIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoplay((a) => !a);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length]);

  useEffect(() => {
    if (!autoplay || items.length <= 1) return;
    const t = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
      onPhotoViewed();
    }, 3200);
    return () => window.clearInterval(t);
  }, [autoplay, items.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const touch = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 45) {
      if (dy < 0) goNext();
      else goPrev();
    } else if (Math.abs(dx) > 45) {
      // RTL: swipe right -> next, swipe left -> prev
      if (dx > 0) goNext();
      else goPrev();
    }
  };

  const handleDownload = () => {
    if (!current) return;
    const link = document.createElement('a');
    link.href = resolveAssetUrl(current.photo.src);
    link.download = `${current.albumSlug}-${current.photoIndex + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('جاري تنزيل الصورة عالية الدقة');
  };

  const handleShare = async () => {
    if (!current) return;
    const url = `${window.location.origin}${window.location.pathname}#album/${encodeURIComponent(
      current.albumSlug
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      onShowToast('تم نسخ رابط الألبوم للمشاركة');
    } catch {
      onShowToast('تعذر النسخ التلقائي');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="وضع التصفح السريع للصور"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Lightning size={16} weight="fill" />
          </span>
          <div>
            <p className="font-display text-sm font-extrabold">التصفح السريع للصور</p>
            <p className="tabular-nums-ar text-[11px] text-white/65">
              {items.length > 0 ? `${index + 1} / ${items.length} • اسحب أو استخدم الأسهم` : 'جاري التحميل...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoplay((a) => !a)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-bold hover:bg-white/20"
          >
            {autoplay ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
            <span className="hidden sm:inline">{autoplay ? 'إيقاف تلقائي' : 'تشغيل تلقائي'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/15 hover:bg-rose-600"
          >
            <X size={18} weight="bold" />
          </button>
        </div>
      </div>

      {/* Main Photo Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-3 py-4 sm:px-16">
        {loading ? (
          <p className="text-sm text-white/70">جاري تجهيز عرض الصور السريع...</p>
        ) : !current ? (
          <p className="text-sm text-white/70">لا توجد صور متاحة للعرض حالياً.</p>
        ) : (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="الصورة السابقة"
              className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/80 sm:right-5 sm:h-12 sm:w-12"
            >
              <CaretRight size={24} weight="bold" />
            </button>

            <img
              key={current.photo.id}
              src={resolveAssetUrl(current.photo.src)}
              alt={current.photo.caption}
              className="max-h-[72dvh] max-w-full rounded-2xl object-contain shadow-2xl"
            />

            <button
              type="button"
              onClick={goNext}
              aria-label="الصورة التالية"
              className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/80 sm:left-5 sm:h-12 sm:w-12"
            >
              <CaretLeft size={24} weight="bold" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Action Dock */}
      {current && (
        <div className="border-t border-white/10 bg-black/85 px-4 py-3.5 backdrop-blur-md">
          <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  {current.albumCategory}
                </span>
                {current.people.slice(0, 2).map((person) => {
                  const following = Boolean(followedPeople[person]);
                  return (
                    <button
                      key={person}
                      type="button"
                      onClick={() => onToggleFollowPerson(person)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold hover:bg-white/20"
                    >
                      <User size={11} weight="bold" />
                      <span>{person}</span>
                      {following ? (
                        <BellRinging size={11} weight="fill" className="text-amber-300" />
                      ) : (
                        <Bell size={11} weight="bold" />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="truncate font-display text-sm font-extrabold sm:text-base">
                {current.albumTitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleFavoritePhoto(current.photo.id)}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-bold hover:bg-white/20"
              >
                <Heart
                  size={16}
                  weight={isFav ? 'fill' : 'bold'}
                  className={isFav ? 'text-rose-400' : 'text-white'}
                />
                <span>{isFav ? 'محفوظة' : 'حفظ الصورة'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                aria-label="تنزيل الصورة"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
              >
                <DownloadSimple size={17} weight="bold" />
              </button>

              <button
                type="button"
                onClick={handleShare}
                aria-label="مشاركة"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
              >
                <ShareNetwork size={17} weight="bold" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAlbum(current.albumSlug, current.photoIndex);
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Images size={15} weight="bold" />
                <span>افتح الألبوم ({current.albumPhotoCount})</span>
                <ArrowSquareOut size={14} weight="bold" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
