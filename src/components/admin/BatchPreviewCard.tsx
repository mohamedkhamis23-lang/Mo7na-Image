import React, { useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  CalendarBlank,
  CaretDown,
  CaretUp,
  Check,
  CloudArrowDown,
  Eye,
  Images,
  LinkSimple,
  PencilSimple,
  Plus,
  SpinnerGap,
  Star,
  Trash,
  Users,
  Warning,
  X,
} from '@phosphor-icons/react';
import {
  adminApi,
  CategorySummary,
  ImportDuplicateReason,
  ImportedArticleImage,
  ImportPreviewResult,
} from '../../services/adminApi';
import { PersonSummary } from '../../types';
import { resolveAssetUrl } from '../../utils/paths';

export interface BatchPreviewItem {
  id: string;
  url: string;
  source: string;
  status: 'loading' | 'ready' | 'error';
  error?: string;
  expanded: boolean;
  preview?: ImportPreviewResult;
  title: string;
  description: string;
  categories: string[];
  publishedAt: string;
  people: string[];
  tags: string[];
  images: ImportedArticleImage[];
  coverUrl: string;
  featured: boolean;
  allowDuplicate: boolean;
}

const DUPLICATE_REASON_LABELS: Record<ImportDuplicateReason, string> = {
  source_url: 'نفس رابط المقال الأصلي',
  title: 'نفس عنوان الألبوم',
  in_progress: 'قيد الاستيراد حالياً',
};

function normalizeArabicText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

const PreviewThumb: React.FC<{
  url: string;
  source: string;
  alt: string;
  className?: string;
}> = ({ url, source, alt, className }) => {
  const [useProxy, setUseProxy] = useState(false);

  useEffect(() => {
    setUseProxy(false);
  }, [url]);

  const isLocal = url.startsWith('/') && !url.startsWith('//');
  const src = isLocal
    ? resolveAssetUrl(url)
    : useProxy
      ? adminApi.importer.proxyImageUrl(url, source)
      : url;

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (!isLocal && !useProxy) setUseProxy(true);
      }}
      className={className}
    />
  );
};

interface BatchPreviewCardProps {
  item: BatchPreviewItem;
  index: number;
  categories: CategorySummary[];
  availablePeople: PersonSummary[];
  onChange: (id: string, patch: Partial<BatchPreviewItem>) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onUploadSingle: (id: string) => void;
  onOpenAlbumBySlug: (slug: string) => void;
  onNotify: (msg: string) => void;
}

export const BatchPreviewCard: React.FC<BatchPreviewCardProps> = ({
  item,
  index,
  categories,
  availablePeople,
  onChange,
  onRemove,
  onRetry,
  onUploadSingle,
  onOpenAlbumBySlug,
  onNotify,
}) => {
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newPersonInput, setNewPersonInput] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [newImageUrlInput, setNewImageUrlInput] = useState('');

  const handleAddCategories = (rawValue?: string) => {
    const src = rawValue ?? newCategoryInput;
    const parts = src
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...item.categories];
    for (const c of parts) {
      if (!next.some((existing) => normalizeArabicText(existing) === normalizeArabicText(c))) {
        next.push(c);
      }
    }
    onChange(item.id, { categories: next });
    if (rawValue === undefined) setNewCategoryInput('');
  };

  const isDup = Boolean(item.preview?.duplicate.isDuplicate);
  const blockedByDup = isDup && !item.allowDuplicate;
  const noImages = item.status === 'ready' && item.images.length === 0;
  const canUpload =
    item.status === 'ready' &&
    Boolean(item.title.trim()) &&
    item.images.length > 0 &&
    !blockedByDup;

  const handleAddPeople = (rawValue?: string) => {
    const src = rawValue ?? newPersonInput;
    const parts = src
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...item.people];
    for (const p of parts) {
      if (!next.some((existing) => normalizeArabicText(existing) === normalizeArabicText(p))) {
        next.push(p);
      }
    }
    onChange(item.id, { people: next });
    if (rawValue === undefined) setNewPersonInput('');
  };

  const handleAddTags = () => {
    const parts = newTagInput
      .split(/[,،]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...item.tags];
    for (const p of parts) {
      if (!next.some((t) => normalizeArabicText(t) === normalizeArabicText(p))) {
        next.push(p);
      }
    }
    onChange(item.id, { tags: next });
    setNewTagInput('');
  };

  const handleAddImageUrl = () => {
    const url = newImageUrlInput.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      onNotify('الرجاء إدخال رابط صورة صالح يبدأ بـ http:// أو https://');
      return;
    }
    if (!item.images.some((img) => img.url === url)) {
      const next = [...item.images, { url, isFullRes: true }];
      onChange(item.id, {
        images: next,
        coverUrl: item.coverUrl || url,
      });
    }
    setNewImageUrlInput('');
  };

  const handleRemoveImage = (imgIdx: number) => {
    const removed = item.images[imgIdx];
    const next = item.images.filter((_, i) => i !== imgIdx);
    const nextCover =
      removed && item.coverUrl === removed.url
        ? item.preview?.ogImage || next[0]?.url || ''
        : item.coverUrl;
    onChange(item.id, { images: next, coverUrl: nextCover });
  };

  const handleUpdateImageCaption = (imgIdx: number, caption: string) => {
    const next = item.images.map((img, i) => (i === imgIdx ? { ...img, caption } : img));
    onChange(item.id, { images: next });
  };

  const borderColor =
    item.status === 'error' || noImages
      ? 'rgba(244, 63, 94, 0.45)'
      : blockedByDup
        ? 'rgba(245, 158, 11, 0.55)'
        : item.expanded
          ? 'var(--accent)'
          : 'var(--border-subtle)';

  return (
    <div
      className="overflow-hidden rounded-2xl border transition-colors"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor,
      }}
    >
      {/* Compact Header Row */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-3.5"
        style={{ backgroundColor: item.expanded ? 'var(--bg-surface-muted)' : 'var(--bg-surface)' }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* Index & Cover Thumb */}
          <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {item.status === 'loading' ? (
              <div className="flex h-full w-full items-center justify-center">
                <SpinnerGap size={18} className="animate-spin" style={{ color: 'var(--accent)' }} />
              </div>
            ) : item.coverUrl ? (
              <PreviewThumb
                url={item.coverUrl}
                source={item.source}
                alt={item.title || `مقال ${index + 1}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center"
                style={{ color: 'var(--text-muted)' }}
              >
                <Images size={18} />
              </div>
            )}
            <span className="tabular-nums-ar absolute top-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] font-bold text-white">
              {index + 1}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-extrabold">
                {item.status === 'loading'
                  ? 'جاري جلب بيانات المقال...'
                  : item.title || item.url}
              </span>

              {item.status === 'ready' && !blockedByDup && !noImages && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  جاهز ({item.images.length} صورة)
                </span>
              )}
              {noImages && (
                <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                  لا توجد صور
                </span>
              )}
              {isDup && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  <Warning size={11} weight="fill" />
                  <span>{item.allowDuplicate ? 'مكرر (مسموح)' : 'مكرر — سيُتخطى'}</span>
                </span>
              )}
              {item.status === 'error' && (
                <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                  فشل الجلب
                </span>
              )}
              {item.categories.map((cat) => (
                <span
                  key={cat}
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {cat}
                </span>
              ))}
            </div>

            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {item.people.length > 0 && <span>الشخصيات: {item.people.join('، ')}</span>}
              {item.publishedAt && <span className="tabular-nums-ar">{item.publishedAt}</span>}
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                dir="ltr"
                className="inline-flex max-w-xs items-center gap-1 truncate hover:underline"
              >
                <LinkSimple size={11} />
                <span className="truncate">{item.url}</span>
              </a>
            </div>

            {item.status === 'error' && item.error && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{item.error}</p>
            )}
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {item.status === 'error' && (
            <button
              type="button"
              onClick={() => onRetry(item.id)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold hover:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <ArrowsClockwise size={13} weight="bold" />
              <span>إعادة الجلب</span>
            </button>
          )}

          {item.status === 'ready' && (
            <>
              <button
                type="button"
                onClick={() => onChange(item.id, { expanded: !item.expanded })}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: item.expanded ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: item.expanded ? 'var(--accent)' : 'var(--border-subtle)',
                  color: item.expanded ? 'var(--accent-text)' : 'var(--text-primary)',
                }}
              >
                <PencilSimple size={13} weight="bold" />
                <span>{item.expanded ? 'إخفاء' : 'تعديل'}</span>
                {item.expanded ? <CaretUp size={12} weight="bold" /> : <CaretDown size={12} weight="bold" />}
              </button>

              <button
                type="button"
                disabled={!canUpload}
                onClick={() => onUploadSingle(item.id)}
                title="رفع هذا الألبوم فقط"
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-white disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <CloudArrowDown size={13} weight="bold" />
                <span className="hidden sm:inline">رفع</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label="حذف المقال من القائمة"
            title="حذف من القائمة"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border text-rose-500 transition-colors hover:bg-rose-500/15"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Trash size={14} weight="bold" />
          </button>
        </div>
      </div>

      {/* Expanded Full Editor (identical controls to Individual Preview) */}
      {item.status === 'ready' && item.expanded && (
        <div
          className="space-y-4 border-t p-4"
          style={{
            backgroundColor: 'var(--bg-surface-muted)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {/* Duplicate Warning */}
          {isDup && item.preview && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 p-3.5"
            >
              <div className="flex items-start gap-2">
                <Warning size={18} weight="fill" className="mt-0.5 shrink-0 text-amber-500" />
                <div className="space-y-0.5 text-xs">
                  <p className="font-extrabold text-amber-700 dark:text-amber-300">
                    تنبيه: استيراد مكرر محتمل
                  </p>
                  <p className="text-amber-800/90 dark:text-amber-200/90">
                    سبب التطابق:{' '}
                    {item.preview.duplicate.reasons
                      .map((r) => DUPLICATE_REASON_LABELS[r] || r)
                      .join(' • ')}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                {item.preview.duplicate.matches.map((m, mIdx) => (
                  <div
                    key={`${m.albumId || m.jobId || mIdx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 p-2"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {m.coverImage && (
                        <img
                          src={resolveAssetUrl(m.coverImage)}
                          alt=""
                          className="h-9 w-11 shrink-0 rounded object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{m.title}</p>
                        <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {m.matchedBy.map((r) => DUPLICATE_REASON_LABELS[r]).join(' + ')}
                          {typeof m.photoCount === 'number' ? ` • ${m.photoCount} صورة` : ''}
                        </p>
                      </div>
                    </div>
                    {m.slug && (
                      <button
                        type="button"
                        onClick={() => onOpenAlbumBySlug(m.slug!)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 text-[11px] font-bold text-amber-700 dark:text-amber-300"
                      >
                        <Eye size={13} weight="bold" />
                        <span>عرض الموجود</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={item.allowDuplicate}
                  onChange={(e) => onChange(item.id, { allowDuplicate: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
                <span>أؤكد رغبتي في الاستيراد رغم وجود نسخة مكررة</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Cover Column */}
            <div className="space-y-2.5 lg:col-span-4">
              <div
                className="aspect-[4/5] w-full overflow-hidden rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {item.coverUrl ? (
                  <PreviewThumb
                    url={item.coverUrl}
                    source={item.source}
                    alt={item.title || 'الغلاف'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    className="flex h-full items-center justify-center text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    لا توجد صورة غلاف
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold">صورة الغلاف (og:image)</span>
                  {item.preview?.ogImage && item.coverUrl !== item.preview.ogImage && (
                    <button
                      type="button"
                      onClick={() => onChange(item.id, { coverUrl: item.preview!.ogImage })}
                      className="cursor-pointer text-[11px] font-bold hover:underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      استعادة og:image
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  dir="ltr"
                  value={item.coverUrl}
                  onChange={(e) => onChange(item.id, { coverUrl: e.target.value })}
                  className="h-8 w-full rounded-lg border px-2 text-[11px] outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={item.featured}
                  onChange={(e) => onChange(item.id, { featured: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <Star size={14} weight="fill" className="text-amber-500" />
                <span>ألبوم مميز</span>
              </label>
            </div>

            {/* Metadata Column */}
            <div className="space-y-3 lg:col-span-8">
              <div>
                <label className="mb-1 block text-xs font-bold">عنوان الألبوم (entry-title) *</label>
                <input
                  value={item.title}
                  onChange={(e) => onChange(item.id, { title: e.target.value })}
                  className="h-9 w-full rounded-xl border px-3 text-sm font-bold outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold">
                    التصنيفات (entry-category — يدعم عدة تصنيفات)
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {item.categories.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <span>{c}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onChange(item.id, {
                              categories: item.categories.filter((x) => x !== c),
                            })
                          }
                          className="cursor-pointer"
                        >
                          <X size={10} weight="bold" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      list={`batch-cats-${item.id}`}
                      value={newCategoryInput}
                      onChange={(e) => setNewCategoryInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCategories();
                        }
                      }}
                      placeholder="أضف تصنيفاً أو عدة تصنيفات بفاصلة..."
                      className="h-8 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                    <datalist id={`batch-cats-${item.id}`}>
                      {Array.from(
                        new Set([
                          ...(item.preview?.categories || []),
                          ...categories.map((c) => c.name),
                        ])
                      ).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => handleAddCategories()}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <Plus size={12} weight="bold" />
                      <span>إضافة</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Array.from(
                      new Set([
                        ...(item.preview?.categories || []),
                        ...categories.map((c) => c.name),
                      ])
                    )
                      .filter(
                        (c) =>
                          !item.categories.some(
                            (sel) => normalizeArabicText(sel) === normalizeArabicText(c)
                          )
                      )
                      .slice(0, 6)
                      .map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleAddCategories(c)}
                          className="cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          + {c}
                        </button>
                      ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-bold">
                    <CalendarBlank size={12} weight="bold" />
                    <span>تاريخ النشر (entry-date)</span>
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={item.publishedAt}
                    onChange={(e) => onChange(item.id, { publishedAt: e.target.value })}
                    className="h-9 w-full rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">الوصف (entry-content)</label>
                <textarea
                  rows={3}
                  value={item.description}
                  onChange={(e) => onChange(item.id, { description: e.target.value })}
                  className="w-full rounded-xl border p-2.5 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              {/* People */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-1 text-xs font-bold">
                  <Users size={13} weight="duotone" style={{ color: 'var(--accent-text)' }} />
                  <span>الشخصيات / الموديلز</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {item.people.map((person) => (
                    <span
                      key={person}
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      <span>{person}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange(item.id, {
                            people: item.people.filter((x) => x !== person),
                          })
                        }
                        className="cursor-pointer"
                      >
                        <X size={10} weight="bold" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    list={`batch-ppl-${item.id}`}
                    value={newPersonInput}
                    onChange={(e) => setNewPersonInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPeople();
                      }
                    }}
                    placeholder="أضف شخصية أو موديل..."
                    className="h-8 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  <datalist id={`batch-ppl-${item.id}`}>
                    {availablePeople.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={() => handleAddPeople()}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <Plus size={12} weight="bold" />
                    <span>إضافة</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(item.preview?.categories || [])
                    .filter(
                      (c) =>
                        !item.people.some(
                          (sel) => normalizeArabicText(sel) === normalizeArabicText(c)
                        )
                    )
                    .map((c) => (
                      <button
                        key={`bcat-${c}`}
                        type="button"
                        onClick={() => handleAddPeople(c)}
                        className="cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        + {c}
                      </button>
                    ))}
                  {availablePeople
                    .filter(
                      (p) =>
                        !item.people.some(
                          (sel) => normalizeArabicText(sel) === normalizeArabicText(p.name)
                        )
                    )
                    .slice(0, 6)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddPeople(p.name)}
                        className="cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        + {p.name}
                      </button>
                    ))}
                </div>
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold">الوسوم (entry-tags)</span>
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <span>#{t}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange(item.id, { tags: item.tags.filter((x) => x !== t) })
                        }
                        className="cursor-pointer"
                      >
                        <X size={10} weight="bold" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTags();
                      }
                    }}
                    placeholder="أضف وسوماً مفصولة بفاصلة..."
                    className="h-8 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddTags}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <Plus size={12} weight="bold" />
                    <span>إضافة</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Images Grid with Editable Captions */}
          <div
            className="space-y-2.5 rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-extrabold">
                <Images size={15} weight="duotone" style={{ color: 'var(--accent-text)' }} />
                <span>صور المقال والتعليقات ({item.images.length})</span>
              </span>
              {item.images.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange(item.id, { images: [] })}
                  className="cursor-pointer text-[11px] font-bold text-rose-500 hover:underline"
                >
                  إزالة كل الصور
                </button>
              )}
            </div>

            {item.images.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {item.images.map((img, imgIdx) => {
                  const isCover = item.coverUrl === img.url;
                  return (
                    <div
                      key={`${img.url}-${imgIdx}`}
                      className="flex flex-col overflow-hidden rounded-xl border-2"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        borderColor: isCover ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="relative aspect-[4/5] w-full overflow-hidden">
                        <PreviewThumb
                          url={img.url}
                          source={item.source}
                          alt={img.caption || img.alt || `صورة ${imgIdx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="tabular-nums-ar absolute top-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {imgIdx + 1}
                          {img.isFullRes ? ' • HD' : ''}
                        </span>
                        <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => onChange(item.id, { coverUrl: img.url })}
                            className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                            style={{
                              backgroundColor: isCover ? 'var(--accent)' : 'rgba(0,0,0,0.72)',
                            }}
                          >
                            {isCover && <Check size={9} weight="bold" />}
                            <span>{isCover ? 'الغلاف' : 'تعيين غلاف'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveImage(imgIdx)}
                            aria-label={`حذف صورة ${imgIdx + 1}`}
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-black/75 text-white hover:bg-rose-600"
                          >
                            <X size={11} weight="bold" />
                          </button>
                        </div>
                      </div>
                      <div className="p-1.5">
                        <textarea
                          rows={2}
                          value={img.caption ?? ''}
                          onChange={(e) => handleUpdateImageCaption(imgIdx, e.target.value)}
                          placeholder={`تعليق الصورة ${imgIdx + 1}...`}
                          className="w-full resize-none rounded-lg border px-2 py-1 text-[11px] leading-relaxed outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                لا توجد صور مستخرجة — يمكنك إضافة روابط صور يدوياً أو حذف هذا المقال من القائمة.
              </p>
            )}

            <div className="flex gap-2">
              <input
                type="url"
                dir="ltr"
                value={newImageUrlInput}
                onChange={(e) => setNewImageUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddImageUrl();
                  }
                }}
                placeholder="https://... (إضافة رابط صورة)"
                className="h-8 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Plus size={12} weight="bold" />
                <span>إضافة صورة</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
