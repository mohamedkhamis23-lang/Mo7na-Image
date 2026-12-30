import React, { useRef, useState } from 'react';
import { X, UploadSimple, Trash, Images, SpinnerGap } from '@phosphor-icons/react';
import { GalleryAlbum } from '../types';
import { uploadAlbum } from '../services/api';

interface UploadAlbumModalProps {
  categories: string[];
  onClose: () => void;
  onCreateAlbum: (album: GalleryAlbum) => void;
}

export const UploadAlbumModal: React.FC<UploadAlbumModalProps> = ({
  categories,
  onClose,
  onCreateAlbum,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0] || 'عمارة وتراث');
  const [creatorName, setCreatorName] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [files, setFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const valid = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) {
      setError('يرجى اختيار ملفات صور صالحة (JPG, PNG, WebP).');
      return;
    }
    setError('');
    const mapped = valid.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setFiles((prev) => [...prev, ...mapped]);
  };

  const removeFile = (idx: number) => {
    setFiles((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('يرجى إدخال عنوان للألبوم.');
      return;
    }
    if (files.length === 0) {
      setError('يرجى إضافة صورة واحدة على الأقل إلى الألبوم.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const created = await uploadAlbum({
        title: title.trim(),
        description: description.trim(),
        category,
        creatorName: creatorName.trim(),
        tags: tagsInput,
        files: files.map((f) => f.file),
      });
      for (const f of files) URL.revokeObjectURL(f.previewUrl);
      onCreateAlbum(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع الألبوم. يرجى المحاولة مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-5 shadow-2xl sm:p-7"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Images size={20} weight="bold" />
            </span>
            <div>
              <h2 id="upload-modal-title" className="font-display text-xl font-extrabold">
                إنشاء ألبوم صور جديد
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                يتم حفظ صورك وألبومك مباشرة على الخادم وقاعدة البيانات
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition-colors hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-50"
            aria-label="إغلاق"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-600 dark:text-rose-400"
            >
              {error}
            </div>
          )}

          {/* Dropzone */}
          <div>
            <label className="mb-1.5 block text-sm font-bold">
              صور الألبوم <span className="text-rose-500">*</span>
            </label>
            <div
              onClick={() => !submitting && fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!submitting) handleFilesSelected(e.dataTransfer.files);
              }}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors hover:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <UploadSimple size={28} weight="duotone" style={{ color: 'var(--accent)' }} />
              <p className="text-sm font-bold">اسحب الصور وأفلتها هنا أو انقر للاختيار</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                يدعم JPG, PNG, WebP, AVIF — حتى 30 صورة (20 ميجابايت لكل صورة)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                disabled={submitting}
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
            </div>

            {files.length > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                {files.map((item, idx) => (
                  <div
                    key={item.previewUrl}
                    className="group relative aspect-square overflow-hidden rounded-xl border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => removeFile(idx)}
                      className="absolute left-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white opacity-90 hover:bg-rose-600 disabled:opacity-40"
                      aria-label="حذف الصورة"
                    >
                      <Trash size={12} weight="bold" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="album-title" className="mb-1.5 block text-sm font-bold">
                عنوان الألبوم <span className="text-rose-500">*</span>
              </label>
              <input
                id="album-title"
                type="text"
                disabled={submitting}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: جولة مصورة في شوارع فاس القديمة"
                className="h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="album-category" className="mb-1.5 block text-sm font-bold">
                التصنيف
              </label>
              <select
                id="album-category"
                disabled={submitting}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="album-desc" className="mb-1.5 block text-sm font-bold">
              وصف مختصر
            </label>
            <textarea
              id="album-desc"
              rows={2}
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="أضف نبذة عن قصة هذا الألبوم أو موقع التصوير..."
              className="w-full rounded-xl border p-3 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="album-creator" className="mb-1.5 block text-sm font-bold">
                اسم المصور
              </label>
              <input
                id="album-creator"
                type="text"
                disabled={submitting}
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder="مثال: كريم المنصوري"
                className="h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="album-tags" className="mb-1.5 block text-sm font-bold">
                الوسوم (افصل بفاصلة)
              </label>
              <input
                id="album-tags"
                type="text"
                disabled={submitting}
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="تراث، المغرب، تصوير_شارع"
                className="h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-11 cursor-pointer rounded-xl border px-5 text-sm font-bold disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl px-6 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-70"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {submitting && <SpinnerGap size={18} weight="bold" className="animate-spin" />}
              <span>{submitting ? 'جاري الرفع والحفظ...' : 'نشر الألبوم الآن'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
