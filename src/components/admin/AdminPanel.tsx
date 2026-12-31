import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChartBar,
  CloudArrowDown,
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
  LinkSimple,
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
  Users,
  GlobeHemisphereEast,
  PaperPlaneTilt,
  CaretRight,
  CaretLeft,
} from '@phosphor-icons/react';
import {
  adminApi,
  AdminOverviewResponse,
  AdminUser,
  CategorySummary,
  getAdminToken,
  IndexNowStatus,
  MediaFileItem,
  setAdminToken,
  SiteSettings,
} from '../../services/adminApi';
import { GalleryAlbum, PersonSummary } from '../../types';
import { formatCompactNumber } from '../../utils/format';
import { resolveAssetUrl } from '../../utils/paths';
import { AlbumEditorModal } from './AlbumEditorModal';
import { AdminImportTab } from './AdminImportTab';
import { fetchAlbumBySlug } from '../../services/api';

type AdminTab =
  | 'overview'
  | 'albums'
  | 'import'
  | 'people'
  | 'categories'
  | 'tags'
  | 'media'
  | 'settings';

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
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [media, setMedia] = useState<MediaFileItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Albums filters, pagination & editor
  const [albumSearch, setAlbumSearch] = useState('');
  const [albumCategory, setAlbumCategory] = useState('all');
  const [albumFeaturedOnly, setAlbumFeaturedOnly] = useState(false);
  const [albumPage, setAlbumPage] = useState(1);
  const [albumTotal, setAlbumTotal] = useState(0);
  const [albumTotalPages, setAlbumTotalPages] = useState(1);
  const [editingAlbum, setEditingAlbum] = useState<GalleryAlbum | null>(null);

  // People management & pagination
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonBio, setNewPersonBio] = useState('');
  const [personSearch, setPersonSearch] = useState('');
  const [peoplePage, setPeoplePage] = useState(1);
  const [peopleTotal, setPeopleTotal] = useState(0);
  const [peopleTotalPages, setPeopleTotalPages] = useState(1);
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [editingPersonName, setEditingPersonName] = useState('');
  const [editingPersonBio, setEditingPersonBio] = useState('');

  // Categories management
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCatId, setRenamingCatId] = useState<number | null>(null);
  const [renamingCatValue, setRenamingCatValue] = useState('');

  // Tags management & pagination
  const [tagSearch, setTagSearch] = useState('');
  const [tagsPage, setTagsPage] = useState(1);
  const [tagsTotal, setTagsTotal] = useState(0);
  const [tagsTotalPages, setTagsTotalPages] = useState(1);
  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renamingTagValue, setRenamingTagValue] = useState('');

  // Media upload & pagination
  const [mediaSearch, setMediaSearch] = useState('');
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaTotal, setMediaTotal] = useState(0);
  const [mediaTotalPages, setMediaTotalPages] = useState(1);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  // Settings & Password
  const [settingsForm, setSettingsForm] = useState<SiteSettings>({
    siteName: 'مَعرِض',
    siteTagline: 'ألبومات وصور عربية عالية الدقة',
    siteDescription: '',
    siteUrl: 'https://mo7na.com/image',
    googleAnalyticsId: '',
    googleSiteVerification: '',
    bingSiteVerification: '',
    indexNowEnabled: true,
    indexNowKey: '',
    albumsPerPage: 15,
    allowPublicUploads: false,
  });
  const [indexNow, setIndexNow] = useState<IndexNowStatus | null>(null);
  const [submittingIndexNow, setSubmittingIndexNow] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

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
      const [ov, albRes, pplRes, catRes, tagRes, medRes] = await Promise.all([
        adminApi.getOverview(),
        adminApi.listAlbums({
          q: albumSearch,
          category: albumCategory,
          featured: albumFeaturedOnly,
          page: albumPage,
          limit: 25,
        }),
        adminApi.listPeople({ q: personSearch, page: peoplePage, limit: 30 }),
        adminApi.listCategories(),
        adminApi.listTags({ q: tagSearch, page: tagsPage, limit: 60 }),
        adminApi.listMedia({ q: mediaSearch, page: mediaPage, limit: 40 }),
      ]);
      setOverview(ov);
      setSettingsForm(ov.settings);
      setIndexNow(ov.indexNow);
      setAlbums(albRes.albums);
      setAlbumTotal(albRes.total);
      setAlbumTotalPages(albRes.totalPages);
      setPeople(pplRes.people);
      setPeopleTotal(pplRes.total);
      setPeopleTotalPages(pplRes.totalPages);
      setCategories(catRes.categories);
      setTags(tagRes.tags);
      setTagsTotal(tagRes.total);
      setTagsTotalPages(tagRes.totalPages);
      setMedia(medRes.items);
      setMediaTotal(medRes.total);
      setMediaTotalPages(medRes.totalPages);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة الإدارة');
    } finally {
      setLoading(false);
    }
  }, [
    user,
    albumSearch,
    albumCategory,
    albumFeaturedOnly,
    albumPage,
    personSearch,
    peoplePage,
    tagSearch,
    tagsPage,
    mediaSearch,
    mediaPage,
    onNotify,
  ]);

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

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonName.trim()) return;
    try {
      const res = await adminApi.createPerson(newPersonName.trim(), newPersonBio.trim());
      setPeople(res.people);
      setNewPersonName('');
      setNewPersonBio('');
      onDataChanged();
      onNotify('تمت إضافة الشخصية بنجاح');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر إضافة الشخصية');
    }
  };

  const handleUpdatePerson = async (id: number) => {
    if (!editingPersonName.trim()) return;
    try {
      const res = await adminApi.updatePerson(id, {
        name: editingPersonName.trim(),
        bio: editingPersonBio.trim(),
      });
      setPeople(res.people);
      setEditingPersonId(null);
      onDataChanged();
      onNotify('تم تحديث بيانات الشخصية');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تعديل البيانات');
    }
  };

  const handleDeletePerson = async (person: PersonSummary) => {
    if (!window.confirm(`حذف «${person.name}» من قائمة الشخصيات؟ (لن يتم حذف الألبومات)`)) return;
    try {
      const res = await adminApi.deletePerson(person.id);
      setPeople(res.people);
      onDataChanged();
      onNotify('تم الحذف بنجاح');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر الحذف');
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
      const { settings, indexNow: nextIndexNow } = await adminApi.updateSettings(settingsForm);
      setSettingsForm(settings);
      setIndexNow(nextIndexNow);
      onSettingsUpdated(settings);
      onNotify('تم حفظ إعدادات الموقع والـ SEO بنجاح');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSubmitIndexNow = async () => {
    setSubmittingIndexNow(true);
    try {
      const { result, indexNow: nextStatus } = await adminApi.submitIndexNow();
      setIndexNow(nextStatus);
      onNotify(result.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر الإرسال إلى IndexNow');
    } finally {
      setSubmittingIndexNow(false);
    }
  };

  const handleRegenerateIndexNowKey = async () => {
    try {
      const { indexNow: nextStatus } = await adminApi.regenerateIndexNowKey();
      setIndexNow(nextStatus);
      setSettingsForm((s) => ({ ...s, indexNowKey: nextStatus.key }));
      onNotify('تم توليد مفتاح IndexNow جديد');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر توليد المفتاح');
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

  // ===== Login Gate =====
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
              سجّل الدخول لرفع وإدارة الألبومات، الشخصيات والموديلز، التصنيفات، الوسوم، وإعدادات المنصة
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

          <button
            type="button"
            onClick={onExit}
            className="mt-5 flex w-full cursor-pointer items-center justify-center gap-1.5 text-xs font-bold hover:underline"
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
      count: overview?.totals.totalAlbums ?? albumTotal,
    },
    {
      id: 'import',
      label: 'استيراد من مقال',
      icon: <CloudArrowDown size={17} weight="duotone" />,
    },
    {
      id: 'people',
      label: 'الشخصيات والموديلز',
      icon: <Users size={17} weight="duotone" />,
      count: overview?.totals.totalPeople ?? peopleTotal,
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
      count: overview?.totals.totalTags ?? tagsTotal,
    },
    {
      id: 'media',
      label: 'مكتبة الصور',
      icon: <ImageIcon size={17} weight="duotone" />,
      count: mediaTotal || overview?.storage.uploadFilesCount,
    },
    { id: 'settings', label: 'الإعدادات والأمان', icon: <GearSix size={17} weight="duotone" /> },
  ];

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
              مرحباً {user.displayName} ({user.username}) • النشر مقتصر على الإدارة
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
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'إجمالي الألبومات', value: overview.totals.totalAlbums, icon: <Images size={18} weight="duotone" />, ltr: false },
              { label: 'إجمالي الصور', value: overview.totals.totalPhotos, icon: <ImageIcon size={18} weight="duotone" />, ltr: false },
              { label: 'الشخصيات والموديلز', value: overview.totals.totalPeople, icon: <Users size={18} weight="duotone" />, ltr: false },
              { label: 'المشاهدات', value: formatCompactNumber(overview.totals.totalViews), icon: <Eye size={18} weight="duotone" />, ltr: false },
              { label: 'الإعجابات', value: formatCompactNumber(overview.totals.totalLikes), icon: <Heart size={18} weight="duotone" />, ltr: false },
              { label: 'مساحة المرفوعات', value: formatBytes(overview.storage.uploadBytes), icon: <Database size={18} weight="duotone" />, ltr: true },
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
                <p
                  dir={kpi.ltr ? 'ltr' : undefined}
                  className="tabular-nums-ar mt-2 font-display text-2xl font-extrabold"
                  style={kpi.ltr ? { textAlign: 'right' } : undefined}
                >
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
                  const pct =
                    cat.totalViews > 0
                      ? Math.max(6, Math.round((cat.totalViews / maxCatViews) * 100))
                      : 0;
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
              {overview.topAlbums.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
                    لا توجد ألبومات منشورة بعد.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenNewAlbum}
                    className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Plus size={15} weight="bold" />
                    <span>إضافة أول ألبوم</span>
                  </button>
                </div>
              ) : (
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
                            {alb.category} • {alb.photoCount} صورة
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
              )}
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
              className="flex min-w-[220px] flex-1 items-center rounded-xl border px-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <MagnifyingGlass size={17} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="search"
                  value={albumSearch}
                  onChange={(e) => {
                    setAlbumSearch(e.target.value);
                    setAlbumPage(1);
                  }}
                  placeholder="بحث في الألبومات بالعنوان أو الشخصية أو الوسم..."
                  className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
                />
              </div>

              <select
                value={albumCategory}
                onChange={(e) => {
                  setAlbumCategory(e.target.value);
                  setAlbumPage(1);
                }}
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

              <label
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-bold"
                style={{
                  backgroundColor: albumFeaturedOnly ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: albumFeaturedOnly ? 'var(--accent)' : 'var(--border-subtle)',
                  color: albumFeaturedOnly ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={albumFeaturedOnly}
                  onChange={(e) => {
                    setAlbumFeaturedOnly(e.target.checked);
                    setAlbumPage(1);
                  }}
                  className="accent-[var(--accent)]"
                />
                <span>المميزة فقط</span>
              </label>
          </div>

          {albums.length === 0 ? (
            <div
              className="rounded-2xl border p-12 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <p className="text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
                لا توجد ألبومات حالياً.
              </p>
              <button
                type="button"
                onClick={onOpenNewAlbum}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus size={16} weight="bold" />
                <span>إضافة ألبوم جديد</span>
              </button>
            </div>
          ) : (
            <div
              className="overflow-x-auto rounded-2xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <table className="w-full min-w-[780px] text-right text-sm">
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
                    <th className="px-3 py-3">الشخصيات</th>
                    <th className="px-3 py-3">التصنيف</th>
                    <th className="px-3 py-3">الصور</th>
                    <th className="px-3 py-3">المشاهدات</th>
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
                              {album.publishedAt}
                            </p>
                            {(album.sourceUrl || album.sourceWebsite) && (
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                                {album.sourceUrl ? (
                                  <a
                                    href={album.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    dir="ltr"
                                    title={album.sourceUrl}
                                    className="inline-flex max-w-[220px] items-center gap-1 truncate font-semibold text-sky-600 hover:underline dark:text-sky-400"
                                  >
                                    <LinkSimple size={12} weight="bold" className="shrink-0" />
                                    <span className="truncate">
                                      {album.sourceWebsite || album.sourceUrl}
                                    </span>
                                    <ArrowSquareOut size={11} className="shrink-0" />
                                  </a>
                                ) : album.sourceWebsite ? (
                                  <span style={{ color: 'var(--text-muted)' }}>
                                    {album.sourceWebsite}
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {album.people.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {album.people.slice(0, 3).map((p) => (
                              <span
                                key={p}
                                className="rounded-md px-2 py-0.5 text-xs font-semibold"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-text)',
                                }}
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex max-w-[200px] flex-wrap gap-1">
                          {(album.categories && album.categories.length > 0
                            ? album.categories
                            : [album.category]
                          ).map((cat) => (
                            <span
                              key={cat}
                              className="rounded-lg px-2 py-0.5 text-xs font-semibold"
                              style={{
                                backgroundColor: 'var(--bg-surface-muted)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {cat}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="tabular-nums-ar px-3 py-3 font-semibold">
                        {album.photoCount ?? album.photos.length}
                      </td>
                      <td className="tabular-nums-ar px-3 py-3 font-semibold">
                        {formatCompactNumber(album.views)}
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
                            onClick={async () => {
                              try {
                                const { album: fullAlbum } = await adminApi.getAlbum(album.id);
                                setEditingAlbum(fullAlbum);
                              } catch {
                                setEditingAlbum(album);
                              }
                            }}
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
          )}

          {albumTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs font-bold">
              <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                صفحة {albumPage} من {albumTotalPages} (إجمالي {albumTotal} ألبوم)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={albumPage <= 1 || loading}
                  onClick={() => setAlbumPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <CaretRight size={14} weight="bold" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={albumPage >= albumTotalPages || loading}
                  onClick={() => setAlbumPage((p) => Math.min(albumTotalPages, p + 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <span>التالي</span>
                  <CaretLeft size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 3: PEOPLE / MODELS / ACTORS ===== */}
      {activeTab === 'people' && (
        <div className="space-y-4">
          <form onSubmit={handleCreatePerson} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={newPersonName}
              onChange={(e) => setNewPersonName(e.target.value)}
              placeholder="اسم الشخصية / الموديل / الممثل..."
              className="h-11 rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)] sm:col-span-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            />
            <input
              type="text"
              value={newPersonBio}
              onChange={(e) => setNewPersonBio(e.target.value)}
              placeholder="نبذة قصيرة (اختياري)..."
              className="h-11 rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)] sm:col-span-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            />
            <button
              type="submit"
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-5 text-sm font-bold text-white sm:col-span-2"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus size={16} weight="bold" />
              <span>إضافة</span>
            </button>
          </form>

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
                value={personSearch}
                onChange={(e) => {
                  setPersonSearch(e.target.value);
                  setPeoplePage(1);
                }}
                placeholder="ابحث في الشخصيات..."
                className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
              />
            </div>

          {people.length === 0 ? (
            <div
              className="rounded-2xl border p-12 text-center text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              لا توجد شخصيات مضافة بعد. يمكنك إضافتها من النموذج أعلاه أو مباشرة عند رفع أي ألبوم.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((person) => (
                <div
                  key={person.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    {editingPersonId === person.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingPersonName}
                          onChange={(e) => setEditingPersonName(e.target.value)}
                          className="h-9 w-full rounded-lg border px-2.5 text-sm outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface-muted)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                        <input
                          type="text"
                          value={editingPersonBio}
                          onChange={(e) => setEditingPersonBio(e.target.value)}
                          placeholder="نبذة..."
                          className="h-9 w-full rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface-muted)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdatePerson(person.id)}
                            className="h-8 cursor-pointer rounded-lg px-3 text-xs font-bold text-white"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPersonId(null)}
                            className="h-8 cursor-pointer rounded-lg border px-3 text-xs font-bold"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        {person.avatar ? (
                          <img
                            src={resolveAssetUrl(person.avatar)}
                            alt={person.name}
                            className="h-11 w-11 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display font-extrabold text-white"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            {person.name.charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-extrabold">
                            {person.name}
                          </h3>
                          {person.bio && (
                            <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                              {person.bio}
                            </p>
                          )}
                          <p
                            className="tabular-nums-ar mt-0.5 text-xs"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {person.albumCount} ألبومات • {person.photoCount} صورة •{' '}
                            {formatCompactNumber(person.totalViews)} مشاهدة
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {editingPersonId !== person.id && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPersonId(person.id);
                          setEditingPersonName(person.name);
                          setEditingPersonBio(person.bio);
                        }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border hover:border-[var(--accent)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                        aria-label="تعديل"
                      >
                        <PencilSimple size={15} weight="bold" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePerson(person)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/15"
                        aria-label="حذف"
                      >
                        <Trash size={15} weight="bold" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {peopleTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs font-bold">
              <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                صفحة {peoplePage} من {peopleTotalPages} (إجمالي {peopleTotal})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={peoplePage <= 1 || loading}
                  onClick={() => setPeoplePage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <CaretRight size={14} weight="bold" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={peoplePage >= peopleTotalPages || loading}
                  onClick={() => setPeoplePage((p) => Math.min(peopleTotalPages, p + 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <span>التالي</span>
                  <CaretLeft size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 4: CATEGORIES MANAGEMENT ===== */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateCategory} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="اسم تصنيف جديد..."
              className="h-11 min-w-[220px] flex-1 rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)]"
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
                      <p
                        className="tabular-nums-ar mt-0.5 text-xs"
                        style={{ color: 'var(--text-muted)' }}
                      >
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

      {/* ===== TAB 5: TAGS MANAGEMENT ===== */}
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
              onChange={(e) => {
                setTagSearch(e.target.value);
                setTagsPage(1);
              }}
              placeholder="ابحث في الوسوم..."
              className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
            />
          </div>

          {tags.length === 0 ? (
            <div
              className="rounded-2xl border p-10 text-center text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              لا توجد وسوم مسجلة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {tags.map((t) => (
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
                        <p
                          className="tabular-nums-ar text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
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
          )}

          {tagsTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs font-bold">
              <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                صفحة {tagsPage} من {tagsTotalPages} (إجمالي {tagsTotal} وسم)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={tagsPage <= 1 || loading}
                  onClick={() => setTagsPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <CaretRight size={14} weight="bold" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={tagsPage >= tagsTotalPages || loading}
                  onClick={() => setTagsPage((p) => Math.min(tagsTotalPages, p + 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <span>التالي</span>
                  <CaretLeft size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 6: MEDIA LIBRARY ===== */}
      {activeTab === 'media' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                جميع الملفات المرفوعة ({mediaTotal})
              </p>
              <div
                className="flex items-center rounded-xl border px-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <MagnifyingGlass size={15} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="search"
                  value={mediaSearch}
                  onChange={(e) => {
                    setMediaSearch(e.target.value);
                    setMediaPage(1);
                  }}
                  placeholder="بحث باسم الملف..."
                  className="h-9 w-44 bg-transparent px-2 text-xs outline-none"
                />
              </div>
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

          {media.length === 0 ? (
            <div
              className="rounded-2xl border p-12 text-center text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              لا توجد صور مرفوعة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {media.map((item) => (
                <div key={item.url} className="surface-card overflow-hidden rounded-2xl">
                  <div className="relative aspect-[4/3] bg-neutral-200 dark:bg-neutral-800">
                    <img
                      src={resolveAssetUrl(item.url)}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <span
                      className="absolute right-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                      style={{
                        backgroundColor: item.inUse
                          ? 'rgba(31, 122, 76, 0.85)'
                          : 'rgba(0,0,0,0.65)',
                      }}
                    >
                      {item.inUse ? 'مستخدمة' : 'غير مستخدمة'}
                    </span>
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="truncate text-xs font-bold" dir="ltr" style={{ textAlign: 'right' }}>
                      {item.name}
                    </p>
                    <div
                      className="flex items-center justify-between text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span dir="ltr" className="tabular-nums-ar">
                        {formatBytes(item.sizeBytes)}
                      </span>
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
                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(item)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/15"
                          title="حذف الملف"
                        >
                          <Trash size={13} weight="bold" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {mediaTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs font-bold">
              <span className="tabular-nums-ar" style={{ color: 'var(--text-muted)' }}>
                صفحة {mediaPage} من {mediaTotalPages} (إجمالي {mediaTotal} ملف)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={mediaPage <= 1 || loading}
                  onClick={() => setMediaPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <CaretRight size={14} weight="bold" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={mediaPage >= mediaTotalPages || loading}
                  onClick={() => setMediaPage((p) => Math.min(mediaTotalPages, p + 1))}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <span>التالي</span>
                  <CaretLeft size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== TAB: IMAGE ARTICLE IMPORTER ===== */}
      {activeTab === 'import' && (
        <AdminImportTab
          categories={categories}
          availablePeople={people}
          onOpenAlbumBySlug={async (slug) => {
            const local = albums.find((a) => a.slug === slug);
            if (local) {
              onOpenAlbumView(local);
              return;
            }
            try {
              const res = await fetchAlbumBySlug(slug);
              if (res.album) onOpenAlbumView(res.album);
            } catch {
              onNotify('تعذّر فتح الألبوم المطلوب');
            }
          }}
          onDataChanged={async () => {
            await loadDashboard();
            onDataChanged();
          }}
          onNotify={onNotify}
        />
      )}

      {/* ===== TAB 7: SETTINGS & SECURITY ===== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, siteDescription: e.target.value }))
                }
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

              <div className="flex items-end pb-1">
                <div
                  className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <ShieldCheck size={16} weight="fill" />
                  <span>رفع الألبومات مقتصر على الإدارة فقط</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <GlobeHemisphereEast size={18} weight="duotone" style={{ color: 'var(--accent)' }} />
                <h3 className="font-display text-sm font-extrabold">
                  Google Search Console و Google Analytics و Bing
                </h3>
              </div>

              <div>
                <label htmlFor="set-siteurl" className="mb-1 block text-xs font-bold">
                  الرابط الرسمي للموقع (Site URL)
                </label>
                <input
                  id="set-siteurl"
                  type="url"
                  dir="ltr"
                  value={settingsForm.siteUrl}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, siteUrl: e.target.value }))}
                  placeholder="https://mo7na.com/image"
                  className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div>
                <label htmlFor="set-ga4" className="mb-1 block text-xs font-bold">
                  معرّف Google Analytics (GA4 Measurement ID)
                </label>
                <input
                  id="set-ga4"
                  type="text"
                  dir="ltr"
                  value={settingsForm.googleAnalyticsId}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, googleAnalyticsId: e.target.value }))
                  }
                  placeholder="G-XXXXXXXXXX"
                  className="h-10 w-full rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="set-gsc" className="mb-1 block text-xs font-bold">
                    Google Search Console (meta content)
                  </label>
                  <input
                    id="set-gsc"
                    type="text"
                    dir="ltr"
                    value={settingsForm.googleSiteVerification}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, googleSiteVerification: e.target.value }))
                    }
                    placeholder="google-site-verification token"
                    className="h-10 w-full rounded-xl border px-3.5 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="set-bing" className="mb-1 block text-xs font-bold">
                    Bing Webmaster (msvalidate.01)
                  </label>
                  <input
                    id="set-bing"
                    type="text"
                    dir="ltr"
                    value={settingsForm.bingSiteVerification}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, bingSiteVerification: e.target.value }))
                    }
                    placeholder="Bing msvalidate.01 token"
                    className="h-10 w-full rounded-xl border px-3.5 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={settingsForm.indexNowEnabled}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, indexNowEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>إرسال الروابط تلقائياً إلى Bing / IndexNow عند نشر أو تعديل أي ألبوم</span>
              </label>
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

          <div className="space-y-6">
            {/* Sitemap & Bing IndexNow Tools */}
            {indexNow && (
              <div
                className="space-y-3 rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold">
                    خرائط الموقع و Bing IndexNow
                  </h2>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: indexNow.enabled
                        ? 'rgba(31, 122, 76, 0.14)'
                        : 'var(--bg-surface-muted)',
                      color: indexNow.enabled ? 'var(--rating-high)' : 'var(--text-muted)',
                    }}
                  >
                    {indexNow.enabled ? 'مفعّل' : 'متوقف'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-muted)' }}>Sitemap XML:</span>
                    <a
                      href={`${settingsForm.siteUrl.replace(/\/+$/, '')}/sitemap.xml`}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="truncate font-semibold underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {settingsForm.siteUrl.replace(/\/+$/, '')}/sitemap.xml
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-muted)' }}>robots.txt:</span>
                    <a
                      href={`${settingsForm.siteUrl.replace(/\/+$/, '')}/robots.txt`}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="truncate font-semibold underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {settingsForm.siteUrl.replace(/\/+$/, '')}/robots.txt
                    </a>
                  </div>
                  {indexNow.keyLocation && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>IndexNow Key:</span>
                      <a
                        href={indexNow.keyLocation}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="truncate font-mono text-[11px] underline"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {indexNow.keyLocation}
                      </a>
                    </div>
                  )}
                </div>

                {indexNow.lastMessage && (
                  <p
                    className="rounded-xl border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {indexNow.lastMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submittingIndexNow}
                    onClick={handleSubmitIndexNow}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <PaperPlaneTilt size={15} weight="bold" />
                    <span>
                      {submittingIndexNow ? 'جاري الإرسال...' : 'إرسال الروابط إلى Bing الآن'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRegenerateIndexNowKey}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold hover:border-[var(--accent)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <ArrowsClockwise size={14} weight="bold" />
                    <span>تجديد المفتاح</span>
                  </button>
                </div>
              </div>
            )}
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
                  <strong dir="ltr" className="tabular-nums-ar inline-block">
                    {formatBytes(overview.storage.dbSizeBytes)}
                  </strong>
                </p>
                <p style={{ color: 'var(--text-secondary)' }}>
                  ملفات المرفوعات:{' '}
                  <strong className="tabular-nums-ar">
                    {overview.storage.uploadFilesCount} ملف (
                    <span dir="ltr" className="inline-block">
                      {formatBytes(overview.storage.uploadBytes)}
                    </span>
                    )
                  </strong>
                </p>
                <p
                  className="truncate"
                  dir="ltr"
                  style={{ color: 'var(--text-muted)', textAlign: 'right' }}
                >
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
          existingPeople={people.map((p) => p.name)}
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
