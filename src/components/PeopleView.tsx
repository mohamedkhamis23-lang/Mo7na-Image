import React, { useMemo, useState } from 'react';
import { Images, Eye, ThumbsUp, Users, MagnifyingGlass } from '@phosphor-icons/react';
import { PersonSummary } from '../types';
import { formatCompactNumber } from '../utils/format';
import { resolveAssetUrl } from '../utils/paths';

interface PeopleViewProps {
  people: PersonSummary[];
  onSelectPerson: (personName: string) => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({ people, onSelectPerson }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) => p.name.toLowerCase().includes(q) || p.bio.toLowerCase().includes(q)
    );
  }, [people, query]);

  return (
    <section className="space-y-6 pb-16" aria-label="دليل الشخصيات والموديلز">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            الشخصيات والموديلز
          </h1>
          <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
            تصفح الألبومات والصور مصنفة حسب الشخصيات والنجوم والموديلز.
          </p>
        </div>

        {people.length > 0 && (
          <div
            className="flex w-full max-w-xs items-center rounded-xl border px-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <MagnifyingGlass size={16} style={{ color: 'var(--text-muted)' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم..."
              className="h-10 w-full bg-transparent px-2 text-sm outline-none"
            />
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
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
              backgroundColor: 'var(--bg-surface-muted)',
              color: 'var(--text-muted)',
            }}
          >
            <Users size={28} weight="duotone" />
          </div>
          <h2 className="font-display text-lg font-extrabold">
            {query.trim() ? 'لا توجد نتائج مطابقة' : 'لا توجد شخصيات مضافة بعد'}
          </h2>
          <p className="mt-1.5 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
            {query.trim()
              ? 'جرب البحث باسم آخر.'
              : 'سيظهر هنا دليل الشخصيات والموديلز بمجرد إضافة ألبومات من لوحة الإدارة.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => onSelectPerson(person.name)}
              className="surface-card group flex cursor-pointer flex-col gap-3.5 rounded-2xl p-4 text-right"
            >
              {/* Header */}
              <div className="flex items-center gap-3">
                {person.avatar ? (
                  <img
                    src={resolveAssetUrl(person.avatar)}
                    alt={person.name}
                    loading="lazy"
                    className="h-12 w-12 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-extrabold text-white shadow-sm"
                    style={{
                      background: 'linear-gradient(135deg, var(--accent) 0%, #823110 100%)',
                    }}
                  >
                    {person.name.charAt(0)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-base font-extrabold group-hover:text-[var(--accent-text)]">
                    {person.name}
                  </h2>
                  {person.bio && (
                    <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                      {person.bio}
                    </p>
                  )}
                </div>

                {person.albumCount > 0 && (
                  <span
                    className="tabular-nums-ar inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <ThumbsUp size={13} weight="fill" />
                    {person.avgRating}%
                  </span>
                )}
              </div>

              {/* Preview Strip */}
              {person.samples.length > 0 && (
                <div className="grid h-28 grid-cols-3 gap-1.5 overflow-hidden rounded-xl">
                  {[0, 1, 2].map((idx) => {
                    const src = person.samples[idx] ?? person.samples[0];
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
              )}

              {/* Footer Metrics */}
              <div
                className="flex items-center justify-between border-t pt-3 text-xs font-semibold"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <span className="tabular-nums-ar inline-flex items-center gap-1">
                  <Images size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
                  {person.albumCount} ألبومات ({person.photoCount} صورة)
                </span>
                <span className="tabular-nums-ar inline-flex items-center gap-1">
                  <Eye size={15} weight="duotone" />
                  {formatCompactNumber(person.totalViews)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
