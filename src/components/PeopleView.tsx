import React, { useEffect, useState } from 'react';
import {
  Images,
  Eye,
  ThumbsUp,
  Users,
  MagnifyingGlass,
  CaretRight,
  CaretLeft,
  Bell,
  BellRinging,
} from '@phosphor-icons/react';
import { FollowedEntityEntry, PersonSummary } from '../types';
import { fetchPeople } from '../services/api';
import { formatCompactNumber } from '../utils/format';
import { isPlainLeftClick, personHref, resolveAssetUrl } from '../utils/paths';

interface PeopleViewProps {
  people?: PersonSummary[];
  followedPeople?: Record<string, FollowedEntityEntry>;
  onSelectPerson: (personName: string) => void;
  onToggleFollowPerson?: (personName: string) => void;
}

const PAGE_SIZE = 24;

export const PeopleView: React.FC<PeopleViewProps> = ({
  people: initialPeople = [],
  followedPeople = {},
  onSelectPerson,
  onToggleFollowPerson,
}) => {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [people, setPeople] = useState<PersonSummary[]>(initialPeople);
  const [total, setTotal] = useState(initialPeople.length);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchPeople({ q: query, page, limit: PAGE_SIZE });
        if (!cancelled) {
          setPeople(res.people);
          setTotal(res.total);
          setTotalPages(res.totalPages);
        }
      } catch {
        // retain current list on transient error
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query.trim() ? 220 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, page]);

  return (
    <section className="space-y-6 pb-16" aria-label="دليل الشخصيات والموديلز">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
              الشخصيات والموديلز
            </h1>
            {total > 0 && (
              <span
                className="tabular-nums-ar rounded-full px-2.5 py-0.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                {total}
              </span>
            )}
          </div>
          <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
            تصفح الألبومات والصور مصنفة حسب الشخصيات والنجوم والموديلز.
          </p>
        </div>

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
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالاسم..."
            className="h-10 w-full bg-transparent px-2 text-sm outline-none"
          />
        </div>
      </div>

      {loading && people.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-52 animate-pulse rounded-2xl"
              style={{ backgroundColor: 'var(--bg-surface-muted)' }}
            />
          ))}
        </div>
      ) : people.length === 0 ? (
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
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {people.map((person) => {
              const isFollowed = Boolean(followedPeople[person.name]);
              return (
                <article
                  key={person.id}
                  className="surface-card group relative flex flex-col gap-3.5 rounded-2xl p-4 text-right"
                >
                  <div className="flex items-center gap-3">
                    <a
                      href={personHref(person.name)}
                      onClick={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                          onSelectPerson(person.name);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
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
                    </a>

                    {onToggleFollowPerson ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFollowPerson(person.name);
                        }}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition-colors"
                        style={{
                          backgroundColor: isFollowed
                            ? 'var(--accent-soft)'
                            : 'var(--bg-surface-muted)',
                          borderColor: isFollowed ? 'var(--accent)' : 'var(--border-subtle)',
                          color: isFollowed ? 'var(--accent-text)' : 'var(--text-secondary)',
                        }}
                        aria-pressed={isFollowed}
                      >
                        {isFollowed ? (
                          <BellRinging size={14} weight="fill" />
                        ) : (
                          <Bell size={14} weight="bold" />
                        )}
                        <span>{isFollowed ? 'متابَع' : 'متابعة'}</span>
                      </button>
                    ) : (
                      person.albumCount > 0 && (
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
                      )
                    )}
                  </div>

                  {person.samples.length > 0 && (
                    <a
                      href={personHref(person.name)}
                      onClick={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                          onSelectPerson(person.name);
                        }
                      }}
                      className="grid h-28 grid-cols-3 gap-1.5 overflow-hidden rounded-xl"
                      aria-label={`عرض جميع ألبومات ${person.name}`}
                    >
                      {[0, 1, 2].map((idx) => {
                        const src = person.samples[idx] ?? person.samples[0];
                        return (
                          <div
                            key={idx}
                            className="overflow-hidden rounded-lg bg-neutral-200 dark:bg-neutral-800"
                          >
                            <img
                              src={resolveAssetUrl(src)}
                              alt={person.name}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </div>
                        );
                      })}
                    </a>
                  )}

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
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border px-4 text-sm font-bold disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <CaretRight size={16} weight="bold" />
                <span>السابق</span>
              </button>
              <span
                className="tabular-nums-ar text-sm font-bold"
                style={{ color: 'var(--text-secondary)' }}
              >
                صفحة {page} من {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border px-4 text-sm font-bold disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span>التالي</span>
                <CaretLeft size={16} weight="bold" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
