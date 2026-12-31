import React from 'react';
import { Images, ArrowLeft } from '@phosphor-icons/react';
import { CategorySummary } from '../services/adminApi';
import { formatCompactNumber } from '../utils/format';
import { categoryHref, isPlainLeftClick, resolveAssetUrl } from '../utils/paths';

interface CategoriesViewProps {
  categories: CategorySummary[];
  onSelectCategory: (cat: string) => void;
}

export const CategoriesView: React.FC<CategoriesViewProps> = ({
  categories,
  onSelectCategory,
}) => {
  return (
    <section className="space-y-6 pb-16" aria-label="دليل التصنيفات">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">تصفح حسب التصنيف</h1>
        <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
          تصفح الألبومات والصور المصنفة حسب الأقسام الرئيسية.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {categories.map((cat) => {
          const thumbs = cat.samples ?? [];

          return (
            <a
              key={cat.id}
              href={categoryHref(cat.name)}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onSelectCategory(cat.name);
                }
              }}
              className="surface-card group flex cursor-pointer flex-col overflow-hidden rounded-2xl text-right"
            >
              {/* Collage Header */}
              <div className="relative grid h-44 w-full grid-cols-3 gap-0.5 overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                <div className={thumbs.length === 1 ? 'col-span-3' : 'col-span-2'}>
                  {thumbs[0] && (
                    <img
                      src={resolveAssetUrl(thumbs[0])}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                </div>
                {thumbs.length > 1 && (
                  <div className="flex flex-col gap-0.5">
                    {thumbs[1] && (
                      <img
                        src={resolveAssetUrl(thumbs[1])}
                        alt=""
                        loading="lazy"
                        className="h-1/2 w-full object-cover"
                      />
                    )}
                    {(thumbs[2] || thumbs[0]) && (
                      <img
                        src={resolveAssetUrl(thumbs[2] || thumbs[0])}
                        alt=""
                        loading="lazy"
                        className="h-1/2 w-full object-cover"
                      />
                    )}
                  </div>
                )}

                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(16,14,12,0.72) 0%, rgba(16,14,12,0.05) 60%)',
                  }}
                />

                <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between text-white">
                  <h2 className="font-display text-lg font-extrabold">{cat.name}</h2>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm transition-transform group-hover:-translate-x-1">
                    <ArrowLeft size={16} weight="bold" />
                  </span>
                </div>
              </div>

              {/* Meta Footer */}
              <div className="flex items-center justify-between px-4 py-3 text-xs font-semibold">
                <span
                  className="tabular-nums-ar inline-flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Images size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
                  {cat.albumCount} ألبومات • {cat.photoCount} صورة
                </span>
                <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                  {formatCompactNumber(cat.totalViews)} مشاهدة
                </span>
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
};
