import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChartBar,
  Copy,
  Database,
  Eye,
  EyeSlash,
  FloppyDisk,
  FolderOpen,
  GearSix,
  Hash,
  Heart,
  Image as ImageIcon,
  Images,
  LockKey,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  ArrowsClockwise,
  ShieldCheck,
  SignOut,
  Star,
  Trash,
  UploadSimple,
  ArrowSquareOut,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import {
  adminApi,
  AdminOverviewResponse,
  AdminUser,
  CategorySummary,
  getAdminToken,
  MediaFileItem,
  setAdminToken,
  SiteSettings,
} from '../../services/adminApi';
import { GalleryAlbum } from '../../types';
import { formatCompactNumber } from '../../utils/format';
import { resolveAssetUrl } from '../../utils/paths';
import { AlbumEditorModal } from './AlbumEditorModal';

type AdminTab = 'overview' | 'albums' | 'categories' | 'tags' | 'media' | 'settings';

interface AdminPanelProps {
  onExit: () => void;
  onAuthChange?: (loggedIn: boolean) => void;
  onOpenNewAlbum: () => void;
  onOpenAlbumView: (album: GalleryAlbum) => void;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onDataChanged: () => void;
  onNotify: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  onExit,
  onAuthChange,
  onOpenNewAlbum,
  onOpenAlbumView,
  onSettingsUpdated,
  onDataChanged,
  onNotify,
}) => {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  // Login form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Dashboard state
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [media, setMedia] = useState<MediaFileItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Albums filters & editor
  const [albumSearch, setAlbumSearch] = useState('');
  const [albumCategory, setAlbumCategory] = useState('all');
  const [albumFeaturedOnly, setAlbumFeaturedOnly] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<GalleryAlbum | null>(null);

  // Categories management
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCatId, setRenamingCatId] = useState<number | null>(null);
  const [renamingCatValue, setRenamingCatValue] = useState('');

  // Tags management
  const [tagSearch, setTagSearch] = useState('');
  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renamingTagValue, setRenamingTagValue] = useState('');

  // Media filter & upload
  const [mediaFilter, setMediaFilter] = useState<'all' | 'upload' | 'curated'>('all');
  const mediaInputRef = useRef<HTMLInputElement>(null);

  // Settings & Password
  const [settingsForm, setSettingsForm] = useState<SiteSettings>({
    siteName: 'مَعرِض',
    siteTagline: 'ألبومات وصور عربية عالية الدقة',
    siteDescription: '',
    albumsPerPage: 15,
    allowPublicUploads: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Verify existing admin token on mount
  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    adminApi
      .me()
      .then((res) => {
        setUser(res.user);
        onAuthChange?.(true);
      })
      .catch(() => {
        setAdminToken(null);
        onAuthChange?.(false);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [ov, albRes, catRes, tagRes, medRes] = await Promise.all([
        adminApi.getOverview(),
        adminApi.listAlbums({
          q: albumSearch,
          category: albumCategory,
          featured: albumFeaturedOnly,
        }),
        adminApi.listCategories(),
        adminApi.listTags(),
        adminApi.listMedia(),
      ]);
      setOverview(ov);
      setSettingsForm(ov.settings);
      setAlbums(albRes.albums);
      setCategories(catRes.categories);
      setTags(tagRes.tags);
      setMedia(medRes.items);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة الإدارة');
    } finally {
      setLoading(false);
    }
  }, [user, albumSearch, albumCategory, albumFeaturedOnly, onNotify]);

  useEffect(() => {
    if (!user) return;
    const t = window.setTimeout(() => {
      loadDashboard();
    }, 120);
    return () => window.clearTimeout(t);
  }, [user, loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await adminApi.login(username.trim(), password);
      setAdminToken(res.token);
      setUser(res.user);
      onAuthChange?.(true);
      setPassword('');
      onNotify(`أهلاً بك، ${res.user.displayName}`);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'فشل تسجيل الدخول');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await adminApi.logout();
    } catch {
      // ignore
    }
    setAdminToken(null);
    setUser(null);
    setOverview(null);
    onAuthChange?.(false);
    onNotify('تم تسجيل الخروج من لوحة الإدارة');
  };

  const handleToggleFeatured = async (album: GalleryAlbum) => {
    try {
      const { album: updated } = await adminApi.updateAlbum(album.id, {
        featured: !album.featured,
      });
      setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      onDataChanged();
      onNotify(updated.featured ? 'تم تمييز الألبوم' : 'تمت إزالة التمييز عن الألبوم');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تحديث حالة التمييز');
    }
  };

  const handleDeleteAlbum = async (album: GalleryAlbum) => {
    if (!window.confirm(`هل أنت متأكد من حذف ألبوم «${album.title}» نهائياً؟`)) return;
    try {
      await adminApi.deleteAlbum(album.id);
      onNotify('تم حذف الألبوم بنجاح');
      loadDashboard();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف الألبوم');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      const res = await adminApi.createCategory(newCategoryName.trim());
      setCategories(res.categories);
      setNewCategoryName('');
      onDataChanged();
      onNotify('تمت إضافة التصنيف الجديد');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر إضافة التصنيف');
    }
  };

  const handleRenameCategory = async (id: number) => {
    if (!renamingCatValue.trim()) return;
    try {
      const res = await adminApi.renameCategory(id, renamingCatValue.trim());
      setCategories(res.categories);
      setRenamingCatId(null);
      onDataChanged();
      onNotify('تم تحديث اسم التصنيف');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تعديل التصنيف');
    }
  };

  const handleDeleteCategory = async (cat: CategorySummary) => {
    if (
      !window.confirm(
        `هل تريد حذف تصنيف «${cat.name}»؟ سيتم نقل أي ألبومات مرتبطة به تلقائياً إلى تصنيف آخر.`
      )
    )
      return;
    try {
      const res = await adminApi.deleteCategory(cat.id);
      setCategories(res.categories);
      onDataChanged();
      onNotify('تم حذف التصنيف');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف التصنيف');
    }
  };

  const handleRenameTag = async (oldTag: string) => {
    if (!renamingTagValue.trim()) return;
    try {
      const res = await adminApi.renameTag(oldTag, renamingTagValue.trim());
      setTags(res.tags);
      setRenamingTag(null);
      onDataChanged();
      onNotify(`تم تحديث الوسم في ${res.affected} ألبومات`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر إعادة تسمية الوسم');
    }
  };

  const handleDeleteTag = async (tag: string) => {
    if (!window.confirm(`حذف الوسم #${tag} من جميع الألبومات؟`)) return;
    try {
      const res = await adminApi.deleteTag(tag);
      setTags(res.tags);
      onDataChanged();
      onNotify(`تم حذف الوسم #${tag}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف الوسم');
    }
  };

  const handleUploadMedia = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    try {
      await adminApi.uploadMedia(list);
      onNotify(`تم رفع ${list.length} صور إلى المكتبة`);
      loadDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر رفع الصور');
    } finally {
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const handleDeleteMedia = async (item: MediaFileItem) => {
    if (item.source !== 'upload') return;
    if (!window.confirm(`حذف الملف ${item.name} من الخادم نهائياً؟`)) return;
    try {
      await adminApi.deleteMedia(item.name);
      setMedia((prev) => prev.filter((m) => m.name !== item.name));
      onNotify('تم حذف الملف من مكتبة الصور');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف الملف');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const { settings } = await adminApi.updateSettings(settingsForm);
      setSettingsForm(settings);
      onSettingsUpdated(settings);
      onNotify('تم حفظ إعدادات الموقع بنجاح');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await adminApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('تم تحديث كلمة مرور المدير بنجاح');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور');
    } finally {
      setSavingPassword(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          جاري التحقق من جلسة الإدارة...
        </p>
      </div>
    );
  }

  // ===== Login Gate (matching Story & Video admin convention) =====
  if (!user) {
    return (
      <div className="mx-auto flex min-h-[75dvh] max-w-md flex-col justify-center px-4 py-12">
        <div
          className="rounded-3xl border p-7 shadow-xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="mb-6 flex flex-col items-center text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm"
              style={{
                background: 'linear-gradient(135deg, var(--accent) 0%, #823110 100%)',
              }}
            >
              <ShieldCheck size={26} weight="duotone" aria-hidden="true" />
            </span>
            <h1 className="font-display mt-3 text-2xl font-extrabold">لوحة إدارة مَعرِض</h1>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              سجّل الدخول لإدارة الألبومات، الصور، التصنيفات، الوسوم، وإعدادات المنصة
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
            >
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-username" className="mb-1.5 block text-xs font-bold">
                اسم المستخدم
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="أدخل اسم المستخدم"
                className="h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="mb-1.5 block text-xs font-bold">
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  className="h-11 w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute top-1/2 left-2.5 -translate-y-1/2 cursor-pointer p-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <LockKey size={17} weight="bold" aria-hidden="true" />
              <span>{loggingIn ? 'جاري الدخول...' : 'دخول إلى لوحة الإدارة'}</span>
            </button>
          </form>

          {import.meta.env.DEV && (
            <div
              className="mt-5 rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <p className="font-bold" style={{ color: 'var(--text-secondary)' }}>
                بيانات الدخول المحلية (وضع التطوير فقط):
              </p>
              <p className="mt-1" dir="ltr">
                Username: <strong>admin</strong> &nbsp;|&nbsp; Password: <strong>admin1234</strong>
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onExit}
            className="mt-4 flex w-full cursor-pointer items-center justify-center gap-1.5 text-xs font-bold hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowRight size={14} weight="bold" />
            <span>العودة إلى المعرض</span>
          </button>
        </div>
      </div>
    );
  }

  // ===== Authenticated Admin Dashboard =====
  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: 'نظرة عامة', icon: <ChartBar size={17} weight="duotone" /> },
    {
      id: 'albums',
      label: 'الألبومات',
      icon: <Images size={17} weight="duotone" />,
      count: overview?.totals.totalAlbums,
    },
    {
      id: 'categories',
      label: 'التصنيفات',
      icon: <FolderOpen size={17} weight="duotone" />,
      count: categories.length,
    },
    {
      id: 'tags',
      label: 'الوسوم',
      icon: <Hash size={17} weight="duotone" />,
      count: tags.length,
    },
    {
      id: 'media',
      label: 'مكتبة الصور',
      icon: <ImageIcon size={17} weight="duotone" />,
      count: media.length,
    },
    { id: 'settings', label: 'الإعدادات والأمان', icon: <GearSix size={17} weight="duotone" /> },
  ];

  const filteredTags = tagSearch.trim()
    ? tags.filter((t) => t.tag.includes(tagSearch.trim()))
    : tags;

  const filteredMedia =
    mediaFilter === 'all' ? media : media.filter((m) => m.source === mediaFilter);

  const maxCatViews = Math.max(1, ...(overview?.categories.map((c) => c.totalViews) || [1]));

  return (
    <div className="space-y-6 pb-16">
      {/* Top Admin Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 border-b pb-5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-sm"
            style={{ background: 'linear-gradient(135deg, var(--accent) 0%, #823110 100%)' }}
          >
            <ShieldCheck size={24} weight="duotone" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">لوحة إدارة مَعرِض</h1>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              مرحباً {user.displayName} ({user.username}) • متصل بقاعدة بيانات SQLite
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewAlbum}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-sm sm:text-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus size={16} weight="bold" />
            <span>ألبوم جديد</span>
          </button>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:border-[var(--border-strong)] sm:text-sm"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ArrowsClockwise size={16} weight="bold" className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">تحديث</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:border-[var(--border-strong)] sm:text-sm"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ArrowRight size={16} weight="bold" />
            <span>الموقع</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-400 sm:text-sm"
          >
            <SignOut size={16} weight="bold" />
            <span>خروج</span>
          </button>
        </div>
      </div>

      {/* Admin Tabs Strip */}
      <nav
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1"
        aria-label="أقسام لوحة الإدارة"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition-all sm:text-sm"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span
                  className="tabular-nums-ar rounded-full px-1.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface-muted)',
                    color: active ? '#ffffff' : 'var(--text-muted)',
                  }}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ===== TAB 1: OVERVIEW ===== */}
      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'إجمالي الألبومات', value: overview.totals.totalAlbums, icon: <Images size={18} weight="duotone" /> },
              { label: 'إجمالي الصور', value: overview.totals.totalPhotos, icon: <ImageIcon size={18} weight="duotone" /> },
              { label: 'المشاهدات', value: formatCompactNumber(overview.totals.totalViews), icon: <Eye size={18} weight="duotone" /> },
              { label: 'الإعجابات', value: formatCompactNumber(overview.totals.totalLikes), icon: <Heart size={18} weight="duotone" /> },
              { label: 'الألبومات المميزة', value: overview.totals.featuredAlbums, icon: <Star size={18} weight="duotone" /> },
              { label: 'مساحة المرفوعات', value: formatBytes(overview.storage.uploadBytes), icon: <Database size={18} weight="duotone" /> },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="flex items-center justify-between" style={{ color: 'var(--accent-text)' }}>
                  <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                    {kpi.label}
                  </span>
                  {kpi.icon}
                </div>
                <p className="tabular-nums-ar mt-2 font-display text-2xl font-extrabold">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Category Breakdown */}
            <section
              className="rounded-2xl border p-5 lg:col-span-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <h2 className="mb-4 font-display text-lg font-extrabold">توزيع التصنيفات</h2>
              <div className="space-y-3">
                {overview.categories.map((cat) => {
                  const pct = Math.max(6, Math.round((cat.totalViews / maxCatViews) * 100));
                  return (
                    <div key={cat.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>{cat.name}</span>
                        <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                          {cat.albumCount} ألبومات • {formatCompactNumber(cat.totalViews)} مشاهدة
                        </span>
                      </div>
                      <div
                        className="h-2 overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--bg-surface-muted)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Top Albums */}
            <section
              className="rounded-2xl border p-5 lg:col-span-7"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <h2 className="mb-4 font-display text-lg font-extrabold">أكثر الألبومات مشاهدة</h2>
              <div className="space-y-2.5">
                {overview.topAlbums.map((alb) => (
                  <div
                    key={alb.id}
                    className="flex items-center justify-between gap-3 rounded-xl border p-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={resolveAssetUrl(alb.coverImage)}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{alb.title}</p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {alb.category} • {alb.creatorName} • {alb.photoCount} صورة
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-left text-xs font-bold">
                      <p className="tabular-nums-ar">{formatCompactNumber(alb.views)} مشاهدة</p>
                      <p className="tabular-nums-ar" style={{ color: 'var(--rating-high)' }}>
                        {alb.rating}%
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Audit Log */}
          <section
            className="rounded-2xl border p-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="mb-4 flex items-center gap-2">
              <ClockCounterClockwise size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
              <h2 className="font-display text-lg font-extrabold">سجل نشاط الإدارة</h2>
            </div>
            {overview.recentAuditLogs.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                لا توجد سجلات نشاط بعد.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {overview.recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 font-bold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        {log.action}
                      </span>
                      <span className="font-semibold">{log.target}</span>
                      {log.details && (
                        <span style={{ color: 'var(--text-muted)' }}>({log.details})</span>
                      )}
                    </div>
                    <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                      {log.adminUsername} • {log.createdAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===== TAB 2: ALBUMS MANAGEMENT ===== */}
      {activeTab === 'albums' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex flex-1 min-w-[220px] items-center rounded-xl border px-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <MagnifyingGlass size={17} style={{ color: 'var(--text-muted)' }} />
              <input
                type="search"
                value={albumSearch}
                onChange={(e) => setAlbumSearch(e.target.value)}
                placeholder="بحث في الألبومات بالعنوان أو المصور أو الوسم..."
                className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
              />
            </div>

            <select
              value={albumCategory}
              onChange={(e) => setAlbumCategory(e.target.value)}
              className="h-10 rounded-xl border px-3 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <option value="all">كل التصنيفات</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-bold"
              style={{
                backgroundColor: albumFeaturedOnly ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: albumFeaturedOnly ? 'var(--accent)' : 'var(--border-subtle)',
                color: albumFeaturedOnly ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <input
                type="checkbox"
                checked={albumFeaturedOnly}
                onChange={(e) => setAlbumFeaturedOnly(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>المميزة فقط</span>
            </label>
          </div>

          <div
            className="overflow-x-auto rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <table className="w-full min-w-[760px] text-right text-sm">
              <thead>
                <tr
                  className="border-b text-xs font-bold"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <th className="px-4 py-3">الألبوم</th>
                  <th className="px-3 py-3">التصنيف</th>
                  <th className="px-3 py-3">الصور</th>
                  <th className="px-3 py-3">المشاهدات</th>
                  <th className="px-3 py-3">التقييم</th>
                  <th className="px-3 py-3 text-center">مميز</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {albums.map((album) => (
                  <tr key={album.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={resolveAssetUrl(album.coverImage)}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0 max-w-xs">
                          <p className="truncate font-bold">{album.title}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                            {album.creator.name} • {album.publishedAt}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {album.category}
                      </span>
                    </td>
                    <td className="tabular-nums-ar px-3 py-3 font-semibold">{album.photos.length}</td>
                    <td className="tabular-nums-ar px-3 py-3 font-semibold">
                      {formatCompactNumber(album.views)}
                    </td>
                    <td
                      className="tabular-nums-ar px-3 py-3 font-bold"
                      style={{ color: 'var(--rating-high)' }}
                    >
                      {album.rating}%
                    </td>
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleFeatured(album)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-amber-500/15"
                        aria-label={album.featured ? 'إزالة التمييز' : 'تمييز الألبوم'}
                      >
                        <Star
                          size={18}
                          weight={album.featured ? 'fill' : 'regular'}
                          className={album.featured ? 'text-amber-500' : 'text-neutral-400'}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenAlbumView(album)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:border-[var(--accent)]"
                          style={{ borderColor: 'var(--border-subtle)' }}
                          title="معاينة الألبوم"
                          aria-label="معاينة الألبوم"
                        >
                          <ArrowSquareOut size={15} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAlbum(album)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:border-[var(--accent)]"
                          style={{ borderColor: 'var(--border-subtle)' }}
                          title="تعديل الألبوم والصور"
                          aria-label="تعديل الألبوم"
                        >
                          <PencilSimple size={15} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAlbum(album)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 transition-colors hover:bg-rose-500/15"
                          title="حذف الألبوم"
                          aria-label="حذف الألبوم"
                        >
                          <Trash size={15} weight="bold" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===== TAB 3: CATEGORIES MANAGEMENT ===== */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateCategory} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="اسم تصنيف جديد (مثال: تصوير جوي)..."
              className="h-11 flex-1 min-w-[220px] rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            />
            <button
              type="submit"
              className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xl px-5 text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus size={16} weight="bold" />
              <span>إضافة تصنيف</span>
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0 flex-1">
                  {renamingCatId === cat.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={renamingCatValue}
                        onChange={(e) => setRenamingCatValue(e.target.value)}
                        className="h-9 w-full rounded-lg border px-2.5 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameCategory(cat.id)}
                        className="h-9 cursor-pointer rounded-lg px-3 text-xs font-bold text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        حفظ
                      </button>
                    </div>
                  ) : (
                    <>
                      <h3 className="truncate font-display text-base font-extrabold">{cat.name}</h3>
                      <p className="tabular-nums-ar mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                        {cat.albumCount} ألبومات • {cat.photoCount} صورة •{' '}
                        {formatCompactNumber(cat.totalViews)} مشاهدة
                      </p>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingCatId(cat.id);
                      setRenamingCatValue(cat.name);
                    }}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border hover:border-[var(--accent)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    aria-label="إعادة تسمية التصنيف"
                  >
                    <PencilSimple size={15} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/15"
                    aria-label="حذف التصنيف"
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== TAB 4: TAGS MANAGEMENT ===== */}
      {activeTab === 'tags' && (
        <div className="space-y-4">
          <div
            className="flex max-w-md items-center rounded-xl border px-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <MagnifyingGlass size={17} style={{ color: 'var(--text-muted)' }} />
            <input
              type="search"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="ابحث في الوسوم..."
              className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filteredTags.map((t) => (
              <div
                key={t.tag}
                className="flex items-center justify-between gap-2 rounded-xl border p-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {renamingTag === t.tag ? (
                  <div className="flex flex-1 items-center gap-1.5">
                    <input
                      type="text"
                      value={renamingTagValue}
                      onChange={(e) => setRenamingTagValue(e.target.value)}
                      className="h-8 w-full rounded-lg border px-2 text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameTag(t.tag)}
                      className="h-8 cursor-pointer rounded-lg px-2.5 text-xs font-bold text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      حفظ
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">#{t.tag}</p>
                      <p className="tabular-nums-ar text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        مستخدم في {t.count} {t.count === 1 ? 'ألبوم' : 'ألبومات'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingTag(t.tag);
                          setRenamingTagValue(t.tag);
                        }}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border hover:border-[var(--accent)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                        aria-label="تعديل الوسم"
                      >
                        <PencilSimple size={13} weight="bold" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTag(t.tag)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/15"
                        aria-label="حذف الوسم"
                      >
                        <Trash size={13} weight="bold" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== TAB 5: MEDIA LIBRARY ===== */}
      {activeTab === 'media' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'upload', label: 'المرفوعات' },
                  { id: 'curated', label: 'المكتبة الأساسية' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMediaFilter(opt.id)}
                  className="cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold"
                  style={{
                    backgroundColor:
                      mediaFilter === opt.id ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor:
                      mediaFilter === opt.id ? 'var(--accent)' : 'var(--border-subtle)',
                    color: mediaFilter === opt.id ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-xs font-bold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <UploadSimple size={16} weight="bold" />
                <span>رفع صور للمكتبة</span>
              </button>
              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleUploadMedia(e.target.files)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredMedia.map((item) => (
              <div
                key={item.url}
                className="surface-card overflow-hidden rounded-2xl"
              >
                <div className="relative aspect-[4/3] bg-neutral-200 dark:bg-neutral-800">
                  <img src={resolveAssetUrl(item.url)} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
                  <span
                    className="absolute right-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                    style={{
                      backgroundColor: item.inUse ? 'rgba(31, 122, 76, 0.85)' : 'rgba(0,0,0,0.65)',
                    }}
                  >
                    {item.inUse ? 'مستخدمة' : 'غير مستخدمة'}
                  </span>
                </div>
                <div className="space-y-2 p-3">
                  <p className="truncate text-xs font-bold" dir="ltr" style={{ textAlign: 'right' }}>
                    {item.name}
                  </p>
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="tabular-nums-ar">{formatBytes(item.sizeBytes)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(resolveAssetUrl(item.url));
                          onNotify('تم نسخ رابط الصورة');
                        }}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border hover:border-[var(--accent)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                        title="نسخ الرابط"
                      >
                        <Copy size={13} weight="bold" />
                      </button>
                      {item.source === 'upload' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(item)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/15"
                          title="حذف الملف"
                        >
                          <Trash size={13} weight="bold" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== TAB 6: SETTINGS & SECURITY ===== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Site Settings */}
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-2xl border p-5 sm:p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-lg font-extrabold">إعدادات المنصة العامة</h2>

            <div>
              <label htmlFor="set-name" className="mb-1 block text-xs font-bold">
                اسم الموقع
              </label>
              <input
                id="set-name"
                type="text"
                value={settingsForm.siteName}
                onChange={(e) => setSettingsForm((s) => ({ ...s, siteName: e.target.value }))}
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="set-tagline" className="mb-1 block text-xs font-bold">
                الشعار الفرعي
              </label>
              <input
                id="set-tagline"
                type="text"
                value={settingsForm.siteTagline}
                onChange={(e) => setSettingsForm((s) => ({ ...s, siteTagline: e.target.value }))}
                className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div>
              <label htmlFor="set-desc" className="mb-1 block text-xs font-bold">
                وصف المنصة
              </label>
              <textarea
                id="set-desc"
                rows={3}
                value={settingsForm.siteDescription}
                onChange={(e) => setSettingsForm((s) => ({ ...s, siteDescription: e.target.value }))}
                className="w-full rounded-xl border p-3 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-perpage" className="mb-1 block text-xs font-bold">
                  عدد الألبومات لكل دفعة
                </label>
                <input
                  id="set-perpage"
                  type="number"
                  min={6}
                  max={60}
                  value={settingsForm.albumsPerPage}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, albumsPerPage: Number(e.target.value) }))
                  }
                  className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={settingsForm.allowPublicUploads}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, allowPublicUploads: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>السماح برفع الألبومات للزوار</span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
            </button>
          </form>

          {/* Security & Diagnostics */}
          <div className="space-y-6">
            <form
              onSubmit={handleChangePassword}
              className="space-y-4 rounded-2xl border p-5 sm:p-6"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <h2 className="font-display text-lg font-extrabold">تغيير كلمة مرور المدير</h2>

              <div>
                <label htmlFor="cur-pass" className="mb-1 block text-xs font-bold">
                  كلمة المرور الحالية
                </label>
                <input
                  id="cur-pass"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div>
                <label htmlFor="new-pass" className="mb-1 block text-xs font-bold">
                  كلمة المرور الجديدة (6 أحرف على الأقل)
                </label>
                <input
                  id="new-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-sm font-bold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <LockKey size={16} weight="bold" />
                <span>{savingPassword ? 'جاري التحديث...' : 'تحديث كلمة المرور'}</span>
              </button>
            </form>

            {overview && (
              <div
                className="space-y-2 rounded-2xl border p-5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <h3 className="font-display text-sm font-extrabold">معلومات النظام والتخزين</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  حجم قاعدة البيانات:{' '}
                  <strong className="tabular-nums-ar">{formatBytes(overview.storage.dbSizeBytes)}</strong>
                </p>
                <p style={{ color: 'var(--text-secondary)' }}>
                  ملفات المرفوعات:{' '}
                  <strong className="tabular-nums-ar">
                    {overview.storage.uploadFilesCount} ملف ({formatBytes(overview.storage.uploadBytes)})
                  </strong>
                </p>
                <p className="truncate" dir="ltr" style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                  {overview.storage.dbPath}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Album Editor Modal */}
      {editingAlbum && (
        <AlbumEditorModal
          album={editingAlbum}
          categories={categories.map((c) => c.name)}
          onClose={() => setEditingAlbum(null)}
          onSaved={() => {
            setEditingAlbum(null);
            loadDashboard();
            onDataChanged();
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
