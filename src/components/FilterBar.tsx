import React, { useState } from 'react';
import {
  Fire,
  Clock,
  Star,
  TrendUp,
  SquaresFour,
  GridNine,
  CaretDown,
  CaretUp,
  X,
  Tag,
} from '@phosphor-icons/react';
import { SortMode, ViewMode } from '../types';
import { categoryHref, homeHref, isPlainLeftClick, tagHref } from '../utils/paths';

interface FilterBarProps {
  sortMode: SortMode;
  onSortChange: (sort: SortMode) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  categories: string[];
  selectedCategory: string | null;
  onSelectCategory: (cat: string | null) => void;
  popularTags: string[];
  selectedTag: string | null;
  onSelectTag: (tag: string | null) => void;
  selectedPerson: string | null;
  onClearPerson: () => void;
  searchQuery: string;
  onClearSearch: () => void;
  totalCount: number;
}

const SORT_OPTIONS: { id: SortMode; label: string; icon: React.ReactNode }[] = [
  { id: 'popular', label: 'الأكثر شعبية', icon: <Fire size={16} weight="duotone" /> },
  { id: 'newest', label: 'الأحدث', icon: <Clock size={16} weight="duotone" /> },
  { id: 'top-rated', label: 'الأعلى تقييماً', icon: <Star size={16} weight="duotone" /> },
  { id: 'trending', label: 'الرائج الآن', icon: <TrendUp size={16} weight="duotone" /> },
];

export const FilterBar: React.FC<FilterBarProps> = ({
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
  categories,
  selectedCategory,
  onSelectCategory,
  popularTags,
  selectedTag,
  onSelectTag,
  selectedPerson,
  onClearPerson,
  searchQuery,
  onClearSearch,
  totalCount,
}) => {
  const [tagsExpanded, setTagsExpanded] = useState(false);

  const hasActiveFilters = Boolean(
    selectedCategory || selectedTag || selectedPerson || searchQuery.trim()
  );

  const visibleTags = tagsExpanded ? popularTags : popularTags.slice(0, 12);

  return (
    <section className="space-y-3" aria-label="أدوات التصفية والترتيب">
      {/* Category Pills Row */}
      <nav className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5" aria-label="التصنيفات">
        <a
          href={homeHref()}
          onClick={(e) => {
            if (isPlainLeftClick(e)) {
              e.preventDefault();
              onSelectCategory(null);
            }
          }}
          aria-current={selectedCategory === null ? 'page' : undefined}
          className="shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold transition-all duration-150"
          style={{
            backgroundColor: selectedCategory === null ? 'var(--text-primary)' : 'var(--bg-surface)',
            color: selectedCategory === null ? 'var(--bg-page)' : 'var(--text-secondary)',
            borderColor: selectedCategory === null ? 'var(--text-primary)' : 'var(--border-subtle)',
          }}
        >
          الكل
        </a>

        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <a
              key={cat}
              href={active ? homeHref() : categoryHref(cat)}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onSelectCategory(active ? null : cat);
                }
              }}
              aria-current={active ? 'page' : undefined}
              className="shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold transition-all duration-150 hover:border-[var(--border-strong)]"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                color: active ? '#ffffff' : 'var(--text-secondary)',
                borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
              }}
            >
              {cat}
            </a>
          );
        })}
      </nav>

      {/* Popular Tags Strip (Gallery Aggregator Style) */}
      {popularTags.length > 0 && (
        <div
          className="rounded-2xl border px-3.5 py-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="ml-1 inline-flex items-center gap-1 text-xs font-bold"
              style={{ color: 'var(--text-muted)' }}
            >
              <Tag size={14} weight="duotone" aria-hidden="true" />
              الوسوم:
            </span>

            {visibleTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <a
                  key={tag}
                  href={active ? homeHref() : tagHref(tag)}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onSelectTag(active ? null : tag);
                    }
                  }}
                  aria-current={active ? 'page' : undefined}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    boxShadow: active ? 'inset 0 0 0 1px var(--accent)' : 'none',
                  }}
                >
                  #{tag}
                </a>
              );
            })}

            {popularTags.length > 12 && (
              <button
                type="button"
                onClick={() => setTagsExpanded((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors hover:underline"
                style={{ color: 'var(--accent-text)' }}
              >
                {tagsExpanded ? (
                  <>
                    <span>عرض أقل</span>
                    <CaretUp size={13} weight="bold" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span>+{popularTags.length - 12} وسم</span>
                    <CaretDown size={13} weight="bold" aria-hidden="true" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sort Bar + Density Switcher + Active Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {SORT_OPTIONS.map((opt) => {
            const active = sortMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSortChange(opt.id)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all duration-150 sm:text-sm"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <span aria-hidden="true">{opt.icon}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <span
            className="tabular-nums-ar text-xs font-semibold sm:text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            {totalCount} {totalCount === 1 ? 'ألبوم' : totalCount === 2 ? 'ألبومان' : totalCount <= 10 ? 'ألبومات' : 'ألبوماً'}
          </span>

          {/* Grid Density Toggle */}
          <div
            className="flex items-center rounded-xl border p-0.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
            role="group"
            aria-label="نمط عرض الشبكة"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid-dense')}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'grid-dense' ? 'var(--accent-soft)' : 'transparent',
                color:
                  viewMode === 'grid-dense' ? 'var(--accent-text)' : 'var(--text-muted)',
              }}
              aria-label="عرض شبكي مكثف"
              title="عرض شبكي مكثف"
            >
              <GridNine size={17} weight="bold" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('grid-editorial')}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'grid-editorial' ? 'var(--accent-soft)' : 'transparent',
                color:
                  viewMode === 'grid-editorial' ? 'var(--accent-text)' : 'var(--text-muted)',
              }}
              aria-label="عرض تحريري واسع"
              title="عرض تحريري واسع"
            >
              <SquaresFour size={17} weight="bold" />
            </button>
          </div>
        </div>
      </div>

      {/* Active Filter Summary Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span style={{ color: 'var(--text-muted)' }}>التصفية النشطة:</span>

          {selectedCategory && (
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>التصنيف: {selectedCategory}</span>
              <X size={12} weight="bold" />
            </button>
          )}

          {selectedTag && (
            <button
              type="button"
              onClick={() => onSelectTag(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>#{selectedTag}</span>
              <X size={12} weight="bold" />
            </button>
          )}

          {selectedPerson && (
            <button
              type="button"
              onClick={onClearPerson}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>الشخصية: {selectedPerson}</span>
              <X size={12} weight="bold" />
            </button>
          )}

          {searchQuery.trim() && (
            <button
              type="button"
              onClick={onClearSearch}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>بحث: «{searchQuery}»</span>
              <X size={12} weight="bold" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onSelectCategory(null);
              onSelectTag(null);
              onClearPerson();
              onClearSearch();
            }}
            className="cursor-pointer font-bold underline underline-offset-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            مسح الكل
          </button>
        </div>
      )}
    </section>
  );
};
