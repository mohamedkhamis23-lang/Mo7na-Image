import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Heart,
  Images,
  Sparkle,
  MagnifyingGlass,
  ArrowCounterClockwise,
  Plus,
} from '@phosphor-icons/react';
import { ActiveTab, GalleryAlbum, PersonSummary, SortMode, ViewMode } from './types';
import { CATEGORIES as DEFAULT_CATEGORIES, extractPopularTags } from './data/galleries';
import {
  fetchAlbumBySlug,
  fetchAlbums,
  fetchPeople,
  fetchPublicSettings,
  toggleAlbumLike,
} from './services/api';
import { adminApi, getAdminToken, type SiteSettings } from './services/adminApi';
import { stripBase, withBase } from './utils/paths';
import { Navbar } from './components/Navbar';
import { FilterBar } from './components/FilterBar';
import { AlbumCard } from './components/AlbumCard';
import { AlbumDetailView } from './components/AlbumDetailView';
import { Lightbox } from './components/Lightbox';
import { CategoriesView } from './components/CategoriesView';
import { PeopleView } from './components/PeopleView';
import { UploadAlbumModal } from './components/UploadAlbumModal';
import { Footer } from './components/Footer';

const AdminPanel = lazy(() =>
  import('./components/admin/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

const STORAGE_THEME_KEY = 'marid-theme';
const STORAGE_FAV_ALBUMS_KEY = 'marid-fav-albums';
const STORAGE_FAV_PHOTOS_KEY = 'marid-fav-photos';
const STORAGE_LIKED_ALBUMS_KEY = 'marid-liked-albums';

function loadSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

function isAdminLocation(): boolean {
  const rel = stripBase(window.location.pathname).replace(/\/+$/, '');
  return rel === '/admin' || window.location.hash === '#admin';
}

function getSlugFromLocation(): string | null {
  const hash = window.location.hash;
  if (hash.startsWith('#album/')) {
    return decodeURIComponent(hash.slice('#album/'.length));
  }
  return null;
}

export default function App() {
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    siteName: 'مَعرِض',
    siteTagline: 'ألبومات وصور عربية عالية الدقة',
    siteDescription:
      'منصة عربية متخصصة في تصفح ألبومات الصور عالية الدقة، مع بحث فوري بالوسوم والتصنيفات وعارض ملء الشاشة سريع الاستجابة.',
    albumsPerPage: 15,
    allowPublicUploads: false,
  });
  const [loadingAlbums, setLoadingAlbums] = useState<boolean>(true);
  const [apiConnected, setApiConnected] = useState<boolean>(false);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => Boolean(getAdminToken()));

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    isAdminLocation() ? 'admin' : 'discover'
  );
  const [selectedAlbumSlug, setSelectedAlbumSlug] = useState<string | null>(() =>
    isAdminLocation() ? null : getSlugFromLocation()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [viewMode, setViewMode] = useState<ViewMode>('grid-dense');
  const [visibleLimit, setVisibleLimit] = useState(15);

  const [favoriteAlbumIds, setFavoriteAlbumIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_FAV_ALBUMS_KEY)
  );
  const [favoritePhotoIds, setFavoritePhotoIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_FAV_PHOTOS_KEY)
  );
  const [likedAlbumIds, setLikedAlbumIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_LIKED_ALBUMS_KEY)
  );

  const [lightboxState, setLightboxState] = useState<{
    index: number;
    autoplay: boolean;
  } | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Verify admin token on initial load so non-admins never see upload controls
  useEffect(() => {
    if (!getAdminToken()) return;
    adminApi
      .me()
      .then(() => setIsAdminLoggedIn(true))
      .catch(() => setIsAdminLoggedIn(false));
  }, []);

  const refreshSiteData = useCallback(async () => {
    try {
      const [albumsData, settingsData, peopleData] = await Promise.all([
        fetchAlbums(),
        fetchPublicSettings(),
        fetchPeople(),
      ]);
      if (Array.isArray(albumsData.albums)) {
        setAlbums(albumsData.albums);
        setApiConnected(true);
      }
      if (settingsData.settings) {
        setSiteSettings(settingsData.settings);
        setVisibleLimit(settingsData.settings.albumsPerPage || 15);
      }
      if (Array.isArray(settingsData.categories) && settingsData.categories.length > 0) {
        setCategories(settingsData.categories);
      }
      if (Array.isArray(peopleData.people)) {
        setPeople(peopleData.people);
      }
    } catch {
      setApiConnected(false);
    } finally {
      setLoadingAlbums(false);
    }
  }, []);

  useEffect(() => {
    refreshSiteData();
  }, [refreshSiteData]);

  useEffect(() => {
    document.title =
      activeTab === 'admin'
        ? `لوحة الإدارة — ${siteSettings.siteName}`
        : `${siteSettings.siteName} — ${siteSettings.siteTagline}`;
  }, [siteSettings, activeTab]);

  // Increment view counter & refresh album details from backend when opening an album
  useEffect(() => {
    if (!selectedAlbumSlug || !apiConnected) return;
    let cancelled = false;
    (async () => {
      try {
        const { album } = await fetchAlbumBySlug(selectedAlbumSlug);
        if (!cancelled && album) {
          setAlbums((prev) => prev.map((a) => (a.id === album.id ? album : a)));
        }
      } catch {
        // ignore transient view sync failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedAlbumSlug, apiConnected]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAV_ALBUMS_KEY, JSON.stringify([...favoriteAlbumIds]));
    } catch {
      // ignore
    }
  }, [favoriteAlbumIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAV_PHOTOS_KEY, JSON.stringify([...favoritePhotoIds]));
    } catch {
      // ignore
    }
  }, [favoritePhotoIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIKED_ALBUMS_KEY, JSON.stringify([...likedAlbumIds]));
    } catch {
      // ignore
    }
  }, [likedAlbumIds]);

  useEffect(() => {
    const syncFromLocation = () => {
      if (isAdminLocation()) {
        setActiveTab('admin');
        setSelectedAlbumSlug(null);
        setLightboxState(null);
      } else {
        const slug = getSlugFromLocation();
        setSelectedAlbumSlug(slug);
        if (!slug) setLightboxState(null);
        setActiveTab((prev) => (prev === 'admin' ? 'discover' : prev));
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const popularTags = useMemo(() => extractPopularTags(albums), [albums]);

  const selectedAlbum = useMemo(
    () => (selectedAlbumSlug ? albums.find((a) => a.slug === selectedAlbumSlug) ?? null : null),
    [albums, selectedAlbumSlug]
  );

  const openAdmin = () => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    setActiveTab('admin');
    const adminPath = withBase('/admin');
    if (window.location.pathname !== adminPath) {
      window.history.pushState(null, '', adminPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitAdmin = () => {
    setActiveTab('discover');
    const homePath = withBase('/');
    if (window.location.pathname !== homePath || window.location.hash === '#admin') {
      window.history.pushState(null, '', homePath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAlbum = (album: GalleryAlbum) => {
    setActiveTab('discover');
    setSelectedAlbumSlug(album.slug);
    setLightboxState(null);
    window.history.pushState(null, '', `${withBase('/')}#album/${encodeURIComponent(album.slug)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeAlbum = () => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    const homePath = withBase('/');
    if (window.location.pathname !== homePath || window.location.hash) {
      window.history.pushState(null, '', homePath);
    }
  };

  const resetHome = () => {
    closeAlbum();
    setActiveTab('discover');
    setSearchQuery('');
    setSelectedCategory(null);
    setSelectedTag(null);
    setSelectedPerson(null);
    setSortMode('popular');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFavoriteAlbum = (albumId: string) => {
    setFavoriteAlbumIds((prev) => {
      const next = new Set(prev);
      if (next.has(albumId)) {
        next.delete(albumId);
        showToast('تمت الإزالة من المفضلة');
      } else {
        next.add(albumId);
        showToast('تم حفظ الألبوم في المفضلة');
      }
      return next;
    });
  };

  const toggleLikeAlbum = async (albumId: string) => {
    const currentlyLiked = likedAlbumIds.has(albumId);
    const nextLiked = !currentlyLiked;

    setLikedAlbumIds((prev) => {
      const next = new Set(prev);
      if (nextLiked) next.add(albumId);
      else next.delete(albumId);
      return next;
    });
    setAlbums((prev) =>
      prev.map((a) =>
        a.id === albumId ? { ...a, likes: Math.max(0, a.likes + (nextLiked ? 1 : -1)) } : a
      )
    );
    if (nextLiked) showToast('شكراً لتقييمك الإيجابي!');

    if (apiConnected) {
      try {
        const updated = await toggleAlbumLike(albumId, nextLiked);
        setAlbums((prev) =>
          prev.map((a) =>
            a.id === updated.id ? { ...a, likes: updated.likes, rating: updated.rating } : a
          )
        );
      } catch {
        setLikedAlbumIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(albumId);
          else next.delete(albumId);
          return next;
        });
      }
    }
  };

  const handleDeleteAlbum = async (albumId: string) => {
    try {
      await adminApi.deleteAlbum(albumId);
      setAlbums((prev) => prev.filter((a) => a.id !== albumId));
      setFavoriteAlbumIds((prev) => {
        const next = new Set(prev);
        next.delete(albumId);
        return next;
      });
      closeAlbum();
      refreshSiteData();
      showToast('تم حذف الألبوم بنجاح');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الألبوم');
    }
  };

  const toggleFavoritePhoto = (photoId: string) => {
    setFavoritePhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
        showToast('أُزيلت الصورة من الصور المحفوظة');
      } else {
        next.add(photoId);
        showToast('تم حفظ الصورة في مفضلتك');
      }
      return next;
    });
  };

  const handleSelectCategory = (cat: string | null) => {
    closeAlbum();
    setSelectedCategory(cat);
    setActiveTab('discover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTag = (tag: string | null) => {
    closeAlbum();
    setSelectedTag(tag);
    setActiveTab('discover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPerson = (personName: string) => {
    closeAlbum();
    setSelectedPerson(personName);
    setActiveTab('discover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateAlbum = (newAlbum: GalleryAlbum) => {
    setAlbums((prev) => [newAlbum, ...prev]);
    setUploadOpen(false);
    setSortMode('newest');
    refreshSiteData();
    showToast(`تم رفع ونشر ألبوم «${newAlbum.title}» بنجاح`);
    if (activeTab !== 'admin') {
      openAlbum(newAlbum);
    }
  };

  const filteredAlbums = useMemo(() => {
    let list = albums;

    if (activeTab === 'favorites') {
      list = list.filter((a) => favoriteAlbumIds.has(a.id));
    }

    if (selectedCategory) {
      list = list.filter((a) => a.category === selectedCategory);
    }

    if (selectedTag) {
      list = list.filter((a) => a.tags.includes(selectedTag));
    }

    if (selectedPerson) {
      list = list.filter((a) => a.people.includes(selectedPerson));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q) ||
          a.people.some((p) => p.toLowerCase().includes(q)) ||
          a.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    const sorted = [...list];
    switch (sortMode) {
      case 'popular':
        sorted.sort((a, b) => b.views - a.views);
        break;
      case 'newest':
        sorted.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
        break;
      case 'top-rated':
        sorted.sort((a, b) => b.rating - a.rating || b.likes - a.likes);
        break;
      case 'trending':
        sorted.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.likes - a.likes);
        break;
    }

    return sorted;
  }, [
    albums,
    activeTab,
    favoriteAlbumIds,
    selectedCategory,
    selectedTag,
    selectedPerson,
    searchQuery,
    sortMode,
  ]);

  const relatedAlbums = useMemo(() => {
    if (!selectedAlbum) return [];
    return albums
      .filter((a) => a.id !== selectedAlbum.id)
      .map((a) => {
        let score = 0;
        if (a.category === selectedAlbum.category) score += 3;
        for (const p of a.people) {
          if (selectedAlbum.people.includes(p)) score += 4;
        }
        for (const t of a.tags) {
          if (selectedAlbum.tags.includes(t)) score += 2;
        }
        return { album: a, score };
      })
      .sort((a, b) => b.score - a.score || b.album.views - a.album.views)
      .slice(0, 5)
      .map((x) => x.album);
  }, [albums, selectedAlbum]);

  const totalPhotosCount = useMemo(
    () => albums.reduce((sum, a) => sum + a.photos.length, 0),
    [albums]
  );

  const visibleAlbums = filteredAlbums.slice(0, visibleLimit);
  const hasMore = visibleLimit < filteredAlbums.length;

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar
        siteName={siteSettings.siteName}
        siteTagline={siteSettings.siteTagline}
        isAdminLoggedIn={isAdminLoggedIn}
        activeTab={activeTab}
        onTabChange={(tab) => {
          closeAlbum();
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        favoritesCount={favoriteAlbumIds.size}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenAdmin={openAdmin}
        onSelectAlbum={openAlbum}
        albums={albums}
        popularTags={popularTags}
        onSelectTag={(tag) => handleSelectTag(tag)}
        onResetHome={resetHome}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 pt-5 sm:px-5 lg:px-8">
        {activeTab === 'admin' ? (
          <Suspense
            fallback={
              <div className="py-24 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                جاري تحميل لوحة الإدارة...
              </div>
            }
          >
            <AdminPanel
              onExit={exitAdmin}
              onAuthChange={setIsAdminLoggedIn}
              onOpenNewAlbum={() => setUploadOpen(true)}
              onOpenAlbumView={openAlbum}
              onSettingsUpdated={(s) => {
                setSiteSettings(s);
                setVisibleLimit(s.albumsPerPage);
              }}
              onDataChanged={refreshSiteData}
              onNotify={showToast}
            />
          </Suspense>
        ) : selectedAlbum ? (
          <AlbumDetailView
            album={selectedAlbum}
            relatedAlbums={relatedAlbums}
            isAdminLoggedIn={isAdminLoggedIn}
            isFavorite={favoriteAlbumIds.has(selectedAlbum.id)}
            isLiked={likedAlbumIds.has(selectedAlbum.id)}
            favoritePhotoIds={favoritePhotoIds}
            onBack={closeAlbum}
            onToggleFavoriteAlbum={toggleFavoriteAlbum}
            onToggleLikeAlbum={toggleLikeAlbum}
            onDeleteAlbum={handleDeleteAlbum}
            onToggleFavoritePhoto={toggleFavoritePhoto}
            onOpenLightbox={(index, autoplay = false) => setLightboxState({ index, autoplay })}
            onSelectAlbum={openAlbum}
            onSelectCategory={(cat) => handleSelectCategory(cat)}
            onSelectTag={(tag) => handleSelectTag(tag)}
            onSelectPerson={handleSelectPerson}
            favoriteAlbumIds={favoriteAlbumIds}
            onShowToast={showToast}
          />
        ) : activeTab === 'categories' ? (
          <CategoriesView
            albums={albums}
            categories={categories}
            onSelectCategory={(cat) => handleSelectCategory(cat)}
          />
        ) : activeTab === 'people' ? (
          <PeopleView people={people} onSelectPerson={handleSelectPerson} />
        ) : (
          <div className="space-y-5 pb-16">
            {/* Compact Editorial Masthead */}
            {activeTab === 'discover' &&
              !searchQuery.trim() &&
              !selectedCategory &&
              !selectedTag &&
              !selectedPerson && (
                <section
                  className="relative overflow-hidden rounded-3xl border px-5 py-6 sm:px-8 sm:py-7"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                    <div className="max-w-2xl space-y-1.5">
                      <div
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <Sparkle size={14} weight="fill" aria-hidden="true" />
                        <span>ألبومات مختارة بجودة فائقة</span>
                      </div>
                      <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                        {siteSettings.siteName} — {siteSettings.siteTagline}
                      </h1>
                      <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
                        {siteSettings.siteDescription}
                      </p>
                    </div>

                    {/* Quick Directory Stats */}
                    <div className="flex shrink-0 items-center gap-3">
                      <div
                        className="rounded-2xl border px-4 py-3 text-center"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <p
                          className="tabular-nums-ar font-display text-xl font-extrabold"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          {albums.length}
                        </p>
                        <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          ألبوم مصور
                        </p>
                      </div>
                      <div
                        className="rounded-2xl border px-4 py-3 text-center"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <p className="tabular-nums-ar font-display text-xl font-extrabold">
                          {totalPhotosCount}
                        </p>
                        <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          صورة
                        </p>
                      </div>
                      <div
                        className="rounded-2xl border px-4 py-3 text-center"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <p className="tabular-nums-ar font-display text-xl font-extrabold">
                          {people.length}
                        </p>
                        <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          شخصية وموديل
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              )}

            {/* Favorites Header */}
            {activeTab === 'favorites' && (
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold sm:text-3xl">
                    <Heart size={26} weight="fill" className="text-rose-500" />
                    <span>مفضلتي المحفوظة</span>
                  </h1>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    الألبومات التي قمت بحفظها للرجوع إليها في أي وقت.
                  </p>
                </div>
              </div>
            )}

            {/* Filter & Sort Controls */}
            {activeTab === 'discover' && (
              <FilterBar
                sortMode={sortMode}
                onSortChange={setSortMode}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                popularTags={popularTags}
                selectedTag={selectedTag}
                onSelectTag={setSelectedTag}
                selectedPerson={selectedPerson}
                onClearPerson={() => setSelectedPerson(null)}
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery('')}
                totalCount={filteredAlbums.length}
              />
            )}

            {/* Album Directory Grid */}
            {loadingAlbums ? (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[4/5] animate-pulse rounded-2xl"
                    style={{ backgroundColor: 'var(--bg-surface-muted)' }}
                  />
                ))}
              </div>
            ) : visibleAlbums.length > 0 ? (
              <>
                <section
                  aria-label="شبكة الألبومات"
                  className={
                    viewMode === 'grid-dense'
                      ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'
                      : 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
                  }
                >
                  {visibleAlbums.map((album) => (
                    <AlbumCard
                      key={album.id}
                      album={album}
                      viewMode={viewMode}
                      isFavorite={favoriteAlbumIds.has(album.id)}
                      onToggleFavorite={toggleFavoriteAlbum}
                      onOpenAlbum={openAlbum}
                      onSelectTag={(tag) => setSelectedTag(tag)}
                      onSelectPerson={(name) => setSelectedPerson(name)}
                    />
                  ))}
                </section>

                {hasMore && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((n) => n + siteSettings.albumsPerPage)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border px-7 py-3 text-sm font-bold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <Images size={18} weight="duotone" />
                      <span>عرض المزيد من الألبومات</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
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
                  {activeTab === 'favorites' ? (
                    <Heart size={28} weight="duotone" />
                  ) : albums.length === 0 ? (
                    <Images size={28} weight="duotone" />
                  ) : (
                    <MagnifyingGlass size={28} weight="duotone" />
                  )}
                </div>
                <h2 className="font-display text-lg font-extrabold">
                  {activeTab === 'favorites'
                    ? 'لم تقم بحفظ أي ألبومات بعد'
                    : albums.length === 0
                      ? 'المعرض جاهز لاستقبال أول ألبوم'
                      : 'لم نجد ألبومات مطابقة لخيارات البحث'}
                </h2>
                <p className="mt-1.5 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {activeTab === 'favorites'
                    ? 'اضغط على أيقونة القلب في أي ألبوم لحفظه والرجوع إليه بسهولة من هنا.'
                    : albums.length === 0
                      ? 'لم يتم نشر أي ألبومات بعد. يمكن للإدارة رفع وإضافة الألبومات من لوحة الإدارة.'
                      : 'جرب إزالة أحد الوسوم أو تعديل كلمة البحث لاستعراض كافة الألبومات المتاحة.'}
                </p>
                {albums.length === 0 && isAdminLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Plus size={16} weight="bold" />
                    <span>إضافة أول ألبوم الآن</span>
                  </button>
                ) : albums.length > 0 ? (
                  <button
                    type="button"
                    onClick={resetHome}
                    className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <ArrowCounterClockwise size={16} weight="bold" />
                    <span>العودة إلى كل الألبومات</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        )}
      </main>

      {activeTab !== 'admin' && (
        <Footer
          siteName={siteSettings.siteName}
          siteDescription={siteSettings.siteDescription}
          categories={categories}
          onSelectCategory={(cat) => handleSelectCategory(cat)}
          onResetHome={resetHome}
          onOpenAdmin={openAdmin}
        />
      )}

      {/* Fullscreen Lightbox */}
      {selectedAlbum && lightboxState && (
        <Lightbox
          album={selectedAlbum}
          initialIndex={lightboxState.index}
          initialAutoplay={lightboxState.autoplay}
          favoritePhotoIds={favoritePhotoIds}
          onToggleFavoritePhoto={toggleFavoritePhoto}
          onClose={() => setLightboxState(null)}
          onShowToast={showToast}
        />
      )}

      {/* Admin-Only Create / Upload Album Modal */}
      {uploadOpen && isAdminLoggedIn && (
        <UploadAlbumModal
          categories={categories}
          existingPeople={people.map((p) => p.name)}
          onClose={() => setUploadOpen(false)}
          onCreateAlbum={handleCreateAlbum}
        />
      )}

      {/* Accessible Live Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl px-5 py-3 text-sm font-bold text-white shadow-2xl"
          style={{ backgroundColor: '#181512' }}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
