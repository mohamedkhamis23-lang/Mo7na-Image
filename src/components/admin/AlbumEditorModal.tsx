import React, { useRef, useState } from 'react';
import {
  ArrowSquareOut,
  X,
  FloppyDisk,
  LinkSimple,
  Trash,
  UploadSimple,
  Star,
  Check,
  SpinnerGap,
} from '@phosphor-icons/react';
import { GalleryAlbum } from '../../types';
import { adminApi } from '../../services/adminApi';
import { resolveAssetUrl } from '../../utils/paths';

interface AlbumEditorModalProps {
  album: GalleryAlbum;
  categories: string[];
  existingPeople?: string[];
  onClose: () => void;
  onSaved: (updated: GalleryAlbum) => void;
  onNotify: (msg: string) => void;
}

export const AlbumEditorModal: React.FC<AlbumEditorModalProps> = ({
  album,
  categories,
  existingPeople = [],
  onClose,
  onSaved,
  onNotify,
}) => {
  const [currentAlbum, setCurrentAlbum] = useState<GalleryAlbum>(album);
  const [title, setTitle] = useState(album.title);
  const [slug, setSlug] = useState(album.slug);
  const [description, setDescription] = useState(album.description);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() =>
    album.categories && album.categories.length > 0
      ? album.categories
      : album.category
        ? [album.category]
        : ['عام']
  );
  const [newCatInput, setNewCatInput] = useState('');
  const [peopleText, setPeopleText] = useState(album.people.join('، '));
  const [featured, setFeatured] = useState(Boolean(album.featured));
  const [rating, setRating] = useState(album.rating);
  const [tagsText, setTagsText] = useState(album.tags.join('، '));
  const [coverImage, setCoverImage] = useState(album.coverImage);
  const [sourceWebsite, setSourceWebsite] = useState(album.sourceWebsite || '');
  const [sourceUrl, setSourceUrl] = useState(album.sourceUrl || '');
  const [photoCaptions, setPhotoCaptions] = useState<Record<string, string>>(() =>
    Object.fromEntries(album.photos.map((p) => [p.id, p.caption || '']))
  );

  const [saving, setSaving] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [error, setError] = useState('');
  const addPhotosInputRef = useRef<HTMLInputElement>(null);

  const addCategories = (raw?: string) => {
    const src = raw ?? newCatInput;
    const parts = src
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSelectedCategories((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.includes(p)) next.push(p);
      }
      return next;
    });
    if (raw === undefined) setNewCatInput('');
  };

  const toggleSuggestedCategory = (name: string) => {
    setSelectedCategories((prev) =>
      prev.includes(name) ? (prev.length > 1 ? prev.filter((c) => c !== name) : prev) : [...prev, name]
    );
  };

  const toggleSuggestedPerson = (name: string) => {
    const list = peopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.includes(name)) {
      setPeopleText(list.filter((n) => n !== name).join('، '));
    } else {
      setPeopleText([...list, name].join('، '));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('يرجى إدخال عنوان الألبوم.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const finalCats = selectedCategories.length > 0 ? selectedCategories : ['عام'];
      const { album: updated } = await adminApi.updateAlbum(currentAlbum.id, {
        title: title.trim(),
        slug: slug.trim() || undefined,
        description: description.trim(),
        category: finalCats[0],
        categories: finalCats,
        people: peopleText,
        featured,
        rating,
        coverImage,
        sourceWebsite: sourceWebsite.trim(),
        sourceUrl: sourceUrl.trim(),
        tags: tagsText,
        photoCaptions,
      });
      onNotify('تم حفظ تعديلات الألبوم بنجاح');
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ التعديلات.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    setUploadingPhotos(true);
    setError('');
    try {
      const { album: updated } = await adminApi.addPhotosToAlbum(currentAlbum.id, files);
      setCurrentAlbum(updated);
      setPhotoCaptions((prev) => {
        const next = { ...prev };
        for (const p of updated.photos) {
          if (next[p.id] === undefined) next[p.id] = p.caption || '';
        }
        return next;
      });
      onNotify(`تمت إضافة ${files.length} صور إلى الألبوم`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الصور.');
    } finally {
      setUploadingPhotos(false);
      if (addPhotosInputRef.current) addPhotosInputRef.current.value = '';
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    setError('');
    try {
      const { album: updated } = await adminApi.deletePhotoFromAlbum(currentAlbum.id, photoId);
      setCurrentAlbum(updated);
      setCoverImage(updated.coverImage);
      onNotify('تم حذف الصورة من الألبوم');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الصورة.');
    }
  };

  const selectedPeopleSet = new Set(
    peopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-album-title"
      onClick={() => !saving && onClose()}
    >
      <div
        className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border p-5 shadow-2xl sm:p-7"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="mb-5 flex items-center justify-between border-b pb-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 id="edit-album-title" className="font-display text-xl font-extrabold">
              تعديل الألبوم وإدارة الصور
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {currentAlbum.slug} • {currentAlbum.photos.length} صورة
              {currentAlbum.sourceUrl && (
                <>
                  {' • '}
                  <a
                    href={currentAlbum.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    dir="ltr"
                    className="inline-block underline hover:opacity-80"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {currentAlbum.sourceWebsite || 'المصدر الأصلي'}
                  </a>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl hover:bg-black/10 dark:hover:bg-white/10"
            aria-label="إغلاق"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-600 dark:text-rose-400"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="ed-title" className="mb-1 block text-xs font-bold">
                عنوان الألبوم
              </label>
              <input
                id="ed-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="ed-slug" className="text-xs font-bold">
                  رابط الألبوم (SEO Slug)
                </label>
                <button
                  type="button"
                  onClick={() => setSlug(title.trim())}
                  className="cursor-pointer text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  توليد من العنوان
                </button>
              </div>
              <input
                id="ed-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="رابط-الألبوم-الصديق-لمحركات-البحث"
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <p className="mt-1 truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                تغيير الرابط يحفظ تلقائياً تحويلاً دائماً (301) من الرابط القديم حتى لا تتعطل أي روابط مؤرشفة.
              </p>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label htmlFor="ed-cat" className="block text-xs font-bold">
                التصنيفات (يمكن اختيار أكثر من تصنيف)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {selectedCategories.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <span>{c}</span>
                    {selectedCategories.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCategories(selectedCategories.filter((x) => x !== c))
                        }
                        className="cursor-pointer"
                        aria-label={`إزالة ${c}`}
                      >
                        <X size={11} weight="bold" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  id="ed-cat"
                  type="text"
                  list="ed-categories-list"
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategories();
                    }
                  }}
                  placeholder="أضف تصنيفاً أو عدة تصنيفات مفصولة بفاصلة..."
                  className="h-9 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
                <datalist id="ed-categories-list">
                  {Array.from(new Set([...selectedCategories, ...categories])).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={() => addCategories()}
                  className="h-9 cursor-pointer rounded-xl border px-3 text-xs font-bold hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  إضافة
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...selectedCategories, ...categories]))
                  .slice(0, 14)
                  .map((c) => {
                    const active = selectedCategories.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleSuggestedCategory(c)}
                        className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--accent-soft)'
                            : 'var(--bg-surface-muted)',
                          borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                        }}
                      >
                        {c}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ed-people" className="mb-1 block text-xs font-bold">
                الشخصيات / الموديلز (مفصولة بفاصلة)
              </label>
              <input
                id="ed-people"
                type="text"
                value={peopleText}
                onChange={(e) => setPeopleText(e.target.value)}
                placeholder="مثال: اسم ١، اسم ٢"
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            {existingPeople.length > 0 && (
              <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                {existingPeople.slice(0, 14).map((name) => {
                  const active = selectedPeopleSet.has(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleSuggestedPerson(name)}
                      className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                        borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                        color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                      }}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="ed-desc" className="mb-1 block text-xs font-bold">
                الوصف
              </label>
              <textarea
                id="ed-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border p-3 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="ed-tags" className="mb-1 block text-xs font-bold">
                الوسوم (مفصولة بفاصلة)
              </label>
              <input
                id="ed-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="ed-rating" className="mb-1 block text-xs font-bold">
                التقييم (1 - 100%)
              </label>
              <input
                id="ed-rating"
                type="number"
                min={1}
                max={100}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <Star size={16} weight="fill" className="text-amber-500" />
              <span>ألبوم مميز (يظهر في الرائج)</span>
            </label>
          </div>

          {/* Original Album Source Reference */}
          <div
            className="space-y-3 rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-sky-600 dark:text-sky-400">
              <LinkSimple size={15} weight="bold" aria-hidden="true" />
              <span>مرجع الألبوم الأصلي (المصدر والرابط الأصلي)</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="ed-src-site"
                  className="mb-1 block text-[11px] font-bold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  الموقع المصدر
                </label>
                <input
                  id="ed-src-site"
                  type="text"
                  dir="ltr"
                  value={sourceWebsite}
                  onChange={(e) => setSourceWebsite(e.target.value)}
                  placeholder="fngml.com"
                  className="h-9 w-full rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor="ed-src-url"
                    className="text-[11px] font-bold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    رابط الصفحة الأصلية (Original Page Link)
                  </label>
                  {sourceUrl && /^https?:\/\//i.test(sourceUrl) && (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <span>فتح الرابط</span>
                      <ArrowSquareOut size={12} />
                    </a>
                  )}
                </div>
                <input
                  id="ed-src-url"
                  type="url"
                  dir="ltr"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://fngml.com/..."
                  className="h-9 w-full rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Album Photos Manager */}
          <div
            className="space-y-3 rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                {coverImage && (
                  <img
                    src={resolveAssetUrl(coverImage)}
                    alt="غلاف الألبوم"
                    className="h-12 w-10 shrink-0 rounded-lg border-2 object-cover"
                    style={{ borderColor: 'var(--accent)' }}
                  />
                )}
                <div>
                  <h3 className="text-sm font-extrabold">
                    صور الألبوم والتعليقات ({currentAlbum.photos.length})
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    يمكنك تعديل تعليق كل صورة، اختيار الغلاف الرئيسي، أو إضافة صور جديدة
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploadingPhotos}
                onClick={() => addPhotosInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {uploadingPhotos ? (
                  <SpinnerGap size={14} className="animate-spin" />
                ) : (
                  <UploadSimple size={14} weight="bold" />
                )}
                <span>{uploadingPhotos ? 'جاري الرفع...' : 'إضافة صور'}</span>
              </button>
              <input
                ref={addPhotosInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleAddPhotos(e.target.files)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {currentAlbum.photos.map((photo, idx) => {
                const isCover = coverImage === photo.src;
                return (
                  <div
                    key={photo.id}
                    className="flex flex-col overflow-hidden rounded-xl border-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: isCover ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="group relative aspect-[4/3] w-full overflow-hidden">
                      <img
                        src={resolveAssetUrl(photo.src)}
                        alt={photoCaptions[photo.id] || `صورة ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <span className="tabular-nums-ar absolute top-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => setCoverImage(photo.src)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{
                            backgroundColor: isCover ? 'var(--accent)' : 'rgba(0,0,0,0.75)',
                          }}
                        >
                          {isCover && <Check size={10} weight="bold" />}
                          <span>{isCover ? 'الغلاف' : 'تعيين غلاف'}</span>
                        </button>

                        {currentAlbum.photos.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(photo.id)}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/75 text-white hover:bg-rose-600"
                            aria-label="حذف الصورة"
                          >
                            <Trash size={12} weight="bold" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-2">
                      <textarea
                        rows={2}
                        value={photoCaptions[photo.id] ?? ''}
                        onChange={(e) =>
                          setPhotoCaptions((prev) => ({ ...prev, [photo.id]: e.target.value }))
                        }
                        placeholder={`وصف/تعليق الصورة ${idx + 1} (اختياري)...`}
                        className="w-full resize-none rounded-lg border px-2 py-1.5 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="h-10 cursor-pointer rounded-xl border px-4 text-sm font-bold"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {saving ? (
                <SpinnerGap size={16} className="animate-spin" />
              ) : (
                <FloppyDisk size={16} weight="bold" />
              )}
              <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
