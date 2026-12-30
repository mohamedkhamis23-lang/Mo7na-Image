import React from 'react';
import { SealCheck, Images, Eye, ThumbsUp } from '@phosphor-icons/react';
import { GalleryAlbum } from '../types';
import { formatCompactNumber } from '../utils/format';
import { resolveAssetUrl } from '../utils/paths';

interface CreatorsViewProps {
  albums: GalleryAlbum[];
  onSelectCreator: (creatorName: string) => void;
}

export const CreatorsView: React.FC<CreatorsViewProps> = ({ albums, onSelectCreator }) => {
  const creatorMap = new Map<
    string,
    {
      name: string;
      handle: string;
      verified?: boolean;
      albumCount: number;
      photoCount: number;
      totalViews: number;
      avgRating: number;
      samples: string[];
      categories: Set<string>;
    }
  >();

  for (const album of albums) {
    const existing = creatorMap.get(album.creator.name);
    if (existing) {
      existing.albumCount += 1;
      existing.photoCount += album.photos.length;
      existing.totalViews += album.views;
      existing.avgRating = Math.round(
        (existing.avgRating * (existing.albumCount - 1) + album.rating) / existing.albumCount
      );
      if (existing.samples.length < 3) existing.samples.push(album.coverImage);
      existing.categories.add(album.category);
    } else {
      creatorMap.set(album.creator.name, {
        name: album.creator.name,
        handle: album.creator.handle,
        verified: album.creator.verified,
        albumCount: 1,
        photoCount: album.photos.length,
        totalViews: album.views,
        avgRating: album.rating,
        samples: [album.coverImage],
        categories: new Set([album.category]),
      });
    }
  }

  const creators = Array.from(creatorMap.values()).sort((a, b) => b.totalViews - a.totalViews);

  return (
    <section className="space-y-6 pb-16" aria-label="دليل المصورين">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">المصورون والمبدعون</h1>
        <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
          اكتشف نخبة المصورين العرب واستعرض ألبوماتهم المنشورة على المنصة.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {creators.map((creator) => (
          <button
            key={creator.name}
            type="button"
            onClick={() => onSelectCreator(creator.name)}
            className="surface-card group flex cursor-pointer flex-col gap-4 rounded-2xl p-4 text-right"
          >
            {/* Header */}
            <div className="flex items-center gap-3">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-extrabold text-white shadow-sm"
                style={{
                  background: 'linear-gradient(135deg, var(--accent) 0%, #823110 100%)',
                }}
              >
                {creator.name.charAt(0)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate font-display text-base font-extrabold group-hover:text-[var(--accent-text)]">
                    {creator.name}
                  </h2>
                  {creator.verified && (
                    <SealCheck
                      size={17}
                      weight="fill"
                      className="shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  )}
                </div>
                <p
                  className="truncate text-xs"
                  dir="ltr"
                  style={{ color: 'var(--text-muted)', textAlign: 'right' }}
                >
                  {creator.handle}
                </p>
              </div>
              <span
                className="tabular-nums-ar inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                <ThumbsUp size={13} weight="fill" />
                {creator.avgRating}%
              </span>
            </div>

            {/* Preview Strip */}
            <div className="grid h-28 grid-cols-3 gap-1.5 overflow-hidden rounded-xl">
              {[0, 1, 2].map((idx) => {
                const src = creator.samples[idx] ?? creator.samples[0];
                return (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-lg bg-neutral-200 dark:bg-neutral-800"
                  >
                    <img
                      src={resolveAssetUrl(src)}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                );
              })}
            </div>

            {/* Footer Metrics */}
            <div
              className="flex items-center justify-between border-t pt-3 text-xs font-semibold"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <span className="tabular-nums-ar inline-flex items-center gap-1">
                <Images size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
                {creator.albumCount} ألبومات ({creator.photoCount} صورة)
              </span>
              <span className="tabular-nums-ar inline-flex items-center gap-1">
                <Eye size={15} weight="duotone" />
                {formatCompactNumber(creator.totalViews)} مشاهدة
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};
