import React, { useMemo, useState } from 'react';
import {
  Images,
  Eye,
  ThumbsUp,
  Users,
  MagnifyingGlass,
  Bell,
  BellRinging,
} from '@phosphor-icons/react';
import type { FollowedEntityEntry, PersonSummary } from '../types';
import { formatCompactNumber } from '../utils/format';
import { resolveAssetUrl } from '../utils/paths';

interface PeopleViewProps {
  people: PersonSummary[];
  followedPeople: Record<string, FollowedEntityEntry>;
  onSelectPerson: (personName: string) => void;
  onToggleFollowPerson: (personName: string) => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  people,
  followedPeople,
  onSelectPerson,
  onToggleFollowPerson,
}) => {
  const [query, setQuery] = useState('');
  const [onlyFollowed, setOnlyFollowed] = useState(false);

  const followedCount = useMemo(
    () => people.filter((p) => Boolean(followedPeople[p.name])).length,
    [people, followedPeople]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((p) => {
      if (onlyFollowed && !followedPeople[p.name]) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.bio.toLowerCase().includes(q);
    });
  }, [people, query, onlyFollowed, followedPeople]);

  return (
    <section className="space-y-6 pb-16" aria-label="دليل الشخصيات والموديلز">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            الشخصيات والموديلز
          </h1>
          <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
            تابع شخصياتك المفضلة ليظهر لك تنبيه فوري فور إضافة ألبومات جديدة لها.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {followedCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyFollowed((v) => !v)}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors"
              style={{
                backgroundColor: onlyFollowed ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: onlyFollowed ? 'var(--accent)' : 'var(--border-subtle)',
                color: onlyFollowed ? 'var(--accent-text)' : 'var(--text-primary)',
              }}
            >
              <BellRinging size={15} weight={onlyFollowed ? 'fill' : 'duotone'} />
              <span>أتابعهم ({followedCount})</span>
            </button>
          )}

          {people.length > 0 && (
            <div
              className="flex w-full max-w-xs items-center rounded-xl border px-3 sm:w-60"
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
          {filtered.map((person) => {
            const isFollowed = Boolean(followedPeople[person.name]);
            return (
              <div
                key={person.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectPerson(person.name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPerson(person.name);
                  }
                }}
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

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFollowPerson(person.name);
                    }}
                    aria-pressed={isFollowed}
                    aria-label={isFollowed ? `إلغاء متابعة ${person.name}` : `متابعة ${person.name}`}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors"
                    style={{
                      backgroundColor: isFollowed ? 'var(--accent)' : 'var(--bg-surface-muted)',
                      borderColor: isFollowed ? 'var(--accent)' : 'var(--border-subtle)',
                      color: isFollowed ? '#ffffff' : 'var(--text-primary)',
                    }}
                  >
                    {isFollowed ? (
                      <BellRinging size={13} weight="fill" />
                    ) : (
                      <Bell size={13} weight="bold" />
                    )}
                    <span>{isFollowed ? 'متابَع' : 'تابع'}</span>
                  </button>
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
                  <div className="flex items-center gap-2.5">
                    {person.albumCount > 0 && (
                      <span
                        className="tabular-nums-ar inline-flex items-center gap-1"
                        style={{ color: 'var(--rating-high)' }}
                      >
                        <ThumbsUp size={13} weight="fill" />
                        {person.avgRating}%
                      </span>
                    )}
                    <span className="tabular-nums-ar inline-flex items-center gap-1">
                      <Eye size={15} weight="duotone" />
                      {formatCompactNumber(person.totalViews)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
