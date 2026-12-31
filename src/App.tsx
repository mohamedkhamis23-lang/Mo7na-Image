import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  Sparkle,
  MagnifyingGlass,
  ArrowCounterClockwise,
  Plus,
} from '@phosphor-icons/react';
import type {
  ActiveTab,
  AlbumComment,
  AlbumReactions,
  DiscoverPayload,
  ExplorePhotoItem,
  ExplorerStats,
  FollowUpdateItem,
  FollowedEntityEntry,
  GalleryAlbum,
  PersonSummary,
  ReactionKey,
  SortMode,
  ViewMode,
  ViewingProgressMap,
} from './types';
import { CATEGORIES as DEFAULT_CATEGORIES } from './data/galleries';
import {
  fetchAlbumBySlug,
  fetchAlbums,
  fetchCategories,
  fetchDiscover,
  fetchExplorePhotos,
  fetchFollowUpdates,
  fetchPeople,
  fetchPublicSettings,
  fetchRandomAlbum,
  fetchRecommendations,
  fetchTags,
  toggleAlbumLike,
  trackAnalyticsEvent,
} from './services/api';
import {
  adminApi,
  getAdminToken,
  type CategorySummary,
  type SiteSettings,
} from './services/adminApi';
import { ensureGoogleAnalyticsLoaded, trackPageView } from './utils/analytics';
import {
  STORAGE_EXPLORER_STATS_KEY,
  STORAGE_FOLLOWED_CATEGORIES_KEY,
  STORAGE_FOLLOWED_PEOPLE_KEY,
  STORAGE_PWA_DISMISSED_KEY,
  STORAGE_REACTIONS_KEY,
  STORAGE_VIEWING_PROGRESS_KEY,
  loadExplorerStats,
  loadFollowedEntities,
  loadUserReactions,
  loadViewingProgress,
  recordAlbumCompleted,
  recordAlbumVisit,
} from './utils/engagement';
import {
  adminHref,
  albumHref,
  categoriesHref,
  categoryHref,
  favoritesHref,
  homeHref,
  isPlainLeftClick,
  parseAppRoute,
  peopleHref,
  personHref,
  tagHref,
} from './utils/paths';
import { Navbar } from './components/Navbar';
import { FilterBar } from './components/FilterBar';
import { AlbumCard } from './components/AlbumCard';
import { AlbumDetailView } from './components/AlbumDetailView';
import { Lightbox } from './components/Lightbox';
import { CategoriesView } from './components/CategoriesView';
import { PeopleView } from './components/PeopleView';
import { UploadAlbumModal } from './components/UploadAlbumModal';
import { DiscoveryRails, type FollowUpdateAlert } from './components/DiscoveryRails';
import { ExploreFeedModal } from './components/ExploreFeedModal';
import { MyCollectionView } from './components/MyCollectionView';
import { Footer } from './components/Footer';

const AdminPanel = lazy(() =>
  import('./components/admin/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const AlbumEditorModal = lazy(() =>
  import('./components/admin/AlbumEditorModal').then((m) => ({ default: m.AlbumEditorModal }))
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

function readCurrentRoute() {
  return parseAppRoute(
    window.location.pathname,
    window.location.search,
    window.location.hash
  );
}

function pushAppUrl(targetUrl: string): void {
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current !== targetUrl) {
    window.history.pushState(null, '', targetUrl);
  }
}

export default function App() {
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [savedAlbums, setSavedAlbums] = useState<GalleryAlbum[]>([]);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [categorySummaries, setCategorySummaries] = useState<CategorySummary[]>([]);
  const [popularTags, setPopularTags] = useState<string[]>([]);
  const [globalStats, setGlobalStats] = useState({
    albums: 0,
    photos: 0,
    tags: 0,
    people: 0,
  });
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeAlbumDetail, setActiveAlbumDetail] = useState<GalleryAlbum | null>(null);
  const [activeAlbumRelated, setActiveAlbumRelated] = useState<GalleryAlbum[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    siteName: 'مَعرِض',
    siteTagline: 'ألبومات وصور عربية عالية الدقة',
    siteDescription:
      'منصة عربية متخصصة في تصفح ألبومات الصور عالية الدقة، مع بحث فوري بالوسوم والتصنيفات وعارض ملء الشاشة سريع الاستجابة.',
    siteUrl: 'https://mo7na.com/image',
    googleAnalyticsId: '',
    googleSiteVerification: '',
    bingSiteVerification: '',
    indexNowEnabled: true,
    indexNowKey: '',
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

  const initialRoute = useMemo(() => readCurrentRoute(), []);

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [selectedAlbumSlug, setSelectedAlbumSlug] = useState<string | null>(initialRoute.albumSlug);

  const [searchQuery, setSearchQuery] = useState(initialRoute.searchQuery);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(initialRoute.category);
  const [selectedTag, setSelectedTag] = useState<string | null>(initialRoute.tag);
  const [selectedPerson, setSelectedPerson] = useState<string | null>(initialRoute.person);
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [bigOnlyFilter, setBigOnlyFilter] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid-dense');
  const [debouncedSearch, setDebouncedSearch] = useState(initialRoute.searchQuery);

  // Debounce search query for server-side FTS5 pagination
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 240);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  // Persisted User Engagement & Collection State (zero-login)
  const [favoriteAlbumIds, setFavoriteAlbumIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_FAV_ALBUMS_KEY)
  );
  const [favoritePhotoIds, setFavoritePhotoIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_FAV_PHOTOS_KEY)
  );
  const [likedAlbumIds, setLikedAlbumIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_LIKED_ALBUMS_KEY)
  );
  const [explorerStats, setExplorerStats] = useState<ExplorerStats>(() => loadExplorerStats());
  const [viewingProgress, setViewingProgress] = useState<ViewingProgressMap>(() =>
    loadViewingProgress()
  );
  const [followedPeople, setFollowedPeople] = useState<Record<string, FollowedEntityEntry>>(() =>
    loadFollowedEntities(STORAGE_FOLLOWED_PEOPLE_KEY)
  );
  const [followedCategories, setFollowedCategories] = useState<
    Record<string, FollowedEntityEntry>
  >(() => loadFollowedEntities(STORAGE_FOLLOWED_CATEGORIES_KEY));
  const [userReactionsMap, setUserReactionsMap] = useState<Record<string, ReactionKey[]>>(() =>
    loadUserReactions()
  );

  // Server Discovery, Recommendations, Reactions & Comments State
  const [discoverData, setDiscoverData] = useState<DiscoverPayload | null>(null);
  const [personalizedRecs, setPersonalizedRecs] = useState<{
    items: GalleryAlbum[];
    reasonAlbumTitle: string | null;
  }>({ items: [], reasonAlbumTitle: null });
  const [followUpdatesMap, setFollowUpdatesMap] = useState<Record<string, FollowUpdateItem>>({});
  const [albumReactionsMap, setAlbumReactionsMap] = useState<Record<string, AlbumReactions>>({});
  const [albumCommentsMap, setAlbumCommentsMap] = useState<Record<string, AlbumComment[]>>({});
  const [pickingRandom, setPickingRandom] = useState(false);

  // Full-Screen Explore Photo Feed Modal
  const [exploreFeedOpen, setExploreFeedOpen] = useState(false);
  const [exploreFeedItems, setExploreFeedItems] = useState<ExplorePhotoItem[]>([]);
  const [loadingExploreFeed, setLoadingExploreFeed] = useState(false);

  // PWA Install Prompt
  const [pwaPromptEvent, setPwaPromptEvent] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);
  const [pwaDismissed, setPwaDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_PWA_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [lightboxState, setLightboxState] = useState<{
    index: number;
    autoplay: boolean;
  } | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<GalleryAlbum | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const catalogSectionRef = useRef<HTMLDivElement | null>(null);
  const lastTrackedAlbumIdRef = useRef<string | null>(null);

  // Verify admin token on initial load
  useEffect(() => {
    if (!getAdminToken()) return;
    adminApi
      .me()
      .then(() => setIsAdminLoggedIn(true))
      .catch(() => setIsAdminLoggedIn(false));
  }, []);

  // Capture PWA beforeinstallprompt
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setPwaPromptEvent(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        }
      );
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const pageSize = Math.max(12, siteSettings.albumsPerPage || 24);

  const loadCatalogPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoadingAlbums(true);
      try {
        const res = await fetchAlbums({
          q: debouncedSearch || undefined,
          category: selectedCategory,
          tag: selectedTag,
          person: selectedPerson,
          sort: sortMode,
          minPhotos: bigOnlyFilter ? 12 : undefined,
          page: pageNum,
          limit: pageSize,
        });
        setApiConnected(true);
        setCatalogPage(res.page);
        setCatalogTotal(res.total);
        setCatalogHasMore(res.hasMore);
        if (res.stats) setGlobalStats(res.stats);
        setAlbums((prev) => {
          if (!append) return res.albums;
          const seen = new Set(prev.map((a) => a.id));
          const merged = [...prev];
          for (const item of res.albums) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
      } catch {
        if (!append) setApiConnected(false);
      } finally {
        setLoadingAlbums(false);
        setLoadingMore(false);
      }
    },
    [
      debouncedSearch,
      selectedCategory,
      selectedTag,
      selectedPerson,
      sortMode,
      bigOnlyFilter,
      pageSize,
    ]
  );

  const refreshSiteData = useCallback(async () => {
    try {
      const [settingsData, catRes, tagsRes, peopleRes, discoverRes] = await Promise.all([
        fetchPublicSettings(),
        fetchCategories().catch(() => null),
        fetchTags({ page: 1, limit: 36 }).catch(() => null),
        fetchPeople({ page: 1, limit: 30 }).catch(() => null),
        fetchDiscover().catch(() => null),
      ]);
      if (settingsData.settings) {
        setSiteSettings(settingsData.settings);
      }
      if (Array.isArray(settingsData.categories) && settingsData.categories.length > 0) {
        setCategories(settingsData.categories);
      }
      if (catRes?.categories) {
        setCategorySummaries(catRes.categories);
      }
      if (tagsRes?.tags) {
        setPopularTags(tagsRes.tags.map((t) => t.tag));
      }
      if (peopleRes?.people) {
        setPeople(peopleRes.people);
      }
      if (discoverRes) {
        setDiscoverData(discoverRes);
      }
    } catch {
      // ignore metadata refresh failure
    }
    await loadCatalogPage(1, false);
  }, [loadCatalogPage]);

  useEffect(() => {
    refreshSiteData();
  }, []);

  // Re-query server page 1 whenever search/filters/sort change
  useEffect(() => {
    loadCatalogPage(1, false);
  }, [loadCatalogPage]);

  // Fetch saved albums by ID when opening "My Collection" so saved albums from any page always appear
  const favIdsKey = useMemo(() => [...favoriteAlbumIds].sort().join(','), [favoriteAlbumIds]);
  useEffect(() => {
    if (activeTab !== 'favorites' && Object.keys(viewingProgress).length === 0) return;
    const neededIds = Array.from(
      new Set([...favoriteAlbumIds, ...Object.keys(viewingProgress)])
    ).slice(0, 120);
    if (neededIds.length === 0) {
      setSavedAlbums([]);
      return;
    }
    let cancelled = false;
    fetchAlbums({ ids: neededIds, page: 1, limit: 100 })
      .then((res) => {
        if (!cancelled) setSavedAlbums(res.albums);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTab, favIdsKey, viewingProgress]);

  // Dynamically sync <title>, <meta name="description">, and <link rel="canonical"> on SPA route changes
  useEffect(() => {
    const activeAlb = selectedAlbumSlug
      ? (activeAlbumDetail?.slug === selectedAlbumSlug
          ? activeAlbumDetail
          : albums.find((a) => a.slug === selectedAlbumSlug)) ?? null
      : null;

    let title = `${siteSettings.siteName} — ${siteSettings.siteTagline}`;
    let description = siteSettings.siteDescription;
    let relCanonical = homeHref();

    if (activeTab === 'admin') {
      title = `لوحة الإدارة — ${siteSettings.siteName}`;
      relCanonical = adminHref();
    } else if (activeAlb) {
      title = `${activeAlb.title} — ${siteSettings.siteName}`;
      description = activeAlb.description || `${activeAlb.title} — ${siteSettings.siteName}`;
      relCanonical = albumHref(activeAlb.slug);
    } else if (activeTab === 'categories') {
      title = `التصنيفات — ${siteSettings.siteName}`;
      description = `تصفح جميع تصنيفات ألبومات الصور في ${siteSettings.siteName}.`;
      relCanonical = categoriesHref();
    } else if (activeTab === 'people') {
      title = `الشخصيات والموديلز — ${siteSettings.siteName}`;
      description = `دليل الشخصيات والنجوم والموديلز وألبوماتهم في ${siteSettings.siteName}.`;
      relCanonical = peopleHref();
    } else if (activeTab === 'favorites') {
      title = `مجموعتي — ${siteSettings.siteName}`;
      relCanonical = favoritesHref();
    } else if (selectedPerson) {
      title = `صور ${selectedPerson} — ${siteSettings.siteName}`;
      description = `تصفح أحدث ألبومات وصور ${selectedPerson} عالية الدقة في ${siteSettings.siteName}.`;
      relCanonical = personHref(selectedPerson);
    } else if (selectedCategory) {
      title = `صور ${selectedCategory} — ${siteSettings.siteName}`;
      description = `ألبومات وصور تصنيف ${selectedCategory} عالية الدقة في ${siteSettings.siteName}.`;
      relCanonical = categoryHref(selectedCategory);
    } else if (selectedTag) {
      title = `صور #${selectedTag} — ${siteSettings.siteName}`;
      description = `تصفح ألبومات الصور المرتبطة بوسم #${selectedTag} في ${siteSettings.siteName}.`;
      relCanonical = tagHref(selectedTag);
    }

    document.title = title;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && description) {
      metaDesc.setAttribute('content', description);
    }

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) {
      const origin = window.location.origin;
      canonicalEl.setAttribute('href', `${origin}${relCanonical}`);
    }
  }, [
    siteSettings,
    activeTab,
    selectedAlbumSlug,
    activeAlbumDetail,
    albums,
    selectedCategory,
    selectedPerson,
    selectedTag,
  ]);

  // Load GA4 dynamically if configured in Site Settings
  useEffect(() => {
    if (siteSettings.googleAnalyticsId) {
      ensureGoogleAnalyticsLoaded(siteSettings.googleAnalyticsId);
    }
  }, [siteSettings.googleAnalyticsId]);

  // Track SPA pageviews in GA4
  useEffect(() => {
    if (activeTab === 'admin') return;
    const appPath = selectedAlbumSlug
      ? `/album/${encodeURIComponent(selectedAlbumSlug)}`
      : activeTab === 'discover'
        ? selectedPerson
          ? `/person/${encodeURIComponent(selectedPerson)}`
          : selectedCategory
            ? `/category/${encodeURIComponent(selectedCategory)}`
            : selectedTag
              ? `/tag/${encodeURIComponent(selectedTag)}`
              : '/'
        : `/${activeTab}`;
    const albumObj = selectedAlbumSlug
      ? (activeAlbumDetail?.slug === selectedAlbumSlug
          ? activeAlbumDetail
          : albums.find((a) => a.slug === selectedAlbumSlug))
      : undefined;
    trackPageView({
      appPath,
      title: document.title,
      albumId: albumObj?.id,
      albumTitle: albumObj?.title,
    });
  }, [
    activeTab,
    selectedAlbumSlug,
    selectedPerson,
    selectedCategory,
    selectedTag,
    activeAlbumDetail,
    albums,
  ]);

  // Persist localStorage states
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
    } catch {}
  }, [favoriteAlbumIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAV_PHOTOS_KEY, JSON.stringify([...favoritePhotoIds]));
    } catch {}
  }, [favoritePhotoIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIKED_ALBUMS_KEY, JSON.stringify([...likedAlbumIds]));
    } catch {}
  }, [likedAlbumIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EXPLORER_STATS_KEY, JSON.stringify(explorerStats));
    } catch {}
  }, [explorerStats]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VIEWING_PROGRESS_KEY, JSON.stringify(viewingProgress));
    } catch {}
  }, [viewingProgress]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FOLLOWED_PEOPLE_KEY, JSON.stringify(followedPeople));
    } catch {}
  }, [followedPeople]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FOLLOWED_CATEGORIES_KEY, JSON.stringify(followedCategories));
    } catch {}
  }, [followedCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REACTIONS_KEY, JSON.stringify(userReactionsMap));
    } catch {}
  }, [userReactionsMap]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Fetch full album details (ALL photos + SQL-scored related albums + reactions + comments) when opening an album
  useEffect(() => {
    if (!selectedAlbumSlug) {
      setActiveAlbumDetail(null);
      setActiveAlbumRelated([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchAlbumBySlug(selectedAlbumSlug);
        if (!cancelled && res.album) {
          setActiveAlbumDetail(res.album);
          setActiveAlbumRelated(res.related || []);
          setAlbums((prev) => prev.map((a) => (a.id === res.album.id ? res.album : a)));
          if (res.album.slug && res.album.slug !== selectedAlbumSlug) {
            setSelectedAlbumSlug(res.album.slug);
            window.history.replaceState(null, '', albumHref(res.album.slug));
          }
          if (res.reactions) {
            setAlbumReactionsMap((prev) => ({ ...prev, [res.album.id]: res.reactions! }));
          }
          if (res.comments) {
            setAlbumCommentsMap((prev) => ({ ...prev, [res.album.id]: res.comments! }));
          }
        }
      } catch {
        // ignore transient view sync failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedAlbumSlug]);

  // Fetch personalized "Because You Viewed…" recommendations
  const seedKey = useMemo(() => {
    const historySeeds = Object.values(viewingProgress)
      .sort((a, b) => b.lastViewedAt.localeCompare(a.lastViewedAt))
      .map((e) => e.albumId);
    const seeds = Array.from(
      new Set([...historySeeds, ...Array.from(favoriteAlbumIds), ...Array.from(likedAlbumIds)])
    ).slice(0, 12);
    const peopleSeeds = Object.keys(followedPeople).slice(0, 10);
    return JSON.stringify({ seeds, peopleSeeds });
  }, [viewingProgress, favoriteAlbumIds, likedAlbumIds, followedPeople]);

  useEffect(() => {
    if (!apiConnected) return;
    const { seeds, peopleSeeds } = JSON.parse(seedKey) as {
      seeds: string[];
      peopleSeeds: string[];
    };
    if (seeds.length === 0 && peopleSeeds.length === 0) {
      setPersonalizedRecs({ items: [], reasonAlbumTitle: null });
      return;
    }
    let cancelled = false;
    fetchRecommendations({
      seedAlbumIds: seeds,
      excludeIds: seeds.slice(0, 8),
      people: peopleSeeds,
      limit: 8,
    })
      .then((res) => {
        if (!cancelled) setPersonalizedRecs(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [seedKey, apiConnected]);

  // Check updates for followed people & categories
  const followKeysStr = useMemo(
    () =>
      JSON.stringify({
        people: Object.keys(followedPeople).sort(),
        categories: Object.keys(followedCategories).sort(),
      }),
    [followedPeople, followedCategories]
  );

  useEffect(() => {
    if (!apiConnected) return;
    const parsed = JSON.parse(followKeysStr) as { people: string[]; categories: string[] };
    if (parsed.people.length === 0 && parsed.categories.length === 0) {
      setFollowUpdatesMap({});
      return;
    }
    let cancelled = false;
    fetchFollowUpdates(parsed)
      .then((res) => {
        if (cancelled) return;
        const nextMap: Record<string, FollowUpdateItem> = {};
        for (const item of res.items) {
          nextMap[`${item.kind}:${item.name}`] = item;
        }
        setFollowUpdatesMap(nextMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [followKeysStr, apiConnected]);

  const followUpdateAlerts = useMemo<FollowUpdateAlert[]>(() => {
    const alerts: FollowUpdateAlert[] = [];
    for (const entry of Object.values(followedPeople)) {
      const upd = followUpdatesMap[`person:${entry.name}`];
      if (upd && upd.albumCount > entry.lastSeenAlbumCount) {
        alerts.push({ item: upd, newAlbumsCount: upd.albumCount - entry.lastSeenAlbumCount });
      }
    }
    for (const entry of Object.values(followedCategories)) {
      const upd = followUpdatesMap[`category:${entry.name}`];
      if (upd && upd.albumCount > entry.lastSeenAlbumCount) {
        alerts.push({ item: upd, newAlbumsCount: upd.albumCount - entry.lastSeenAlbumCount });
      }
    }
    return alerts;
  }, [followedPeople, followedCategories, followUpdatesMap]);

  useEffect(() => {
    const syncFromLocation = () => {
      const route = readCurrentRoute();
      setActiveTab(route.tab);
      setSelectedAlbumSlug(route.albumSlug);
      setSelectedCategory(route.category);
      setSelectedPerson(route.person);
      setSelectedTag(route.tag);
      setSearchQuery(route.searchQuery);
      setDebouncedSearch(route.searchQuery);
      if (!route.albumSlug) setLightboxState(null);
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const selectedAlbum = useMemo(() => {
    if (!selectedAlbumSlug) return null;
    if (activeAlbumDetail && activeAlbumDetail.slug === selectedAlbumSlug) {
      return activeAlbumDetail;
    }
    return (
      albums.find((a) => a.slug === selectedAlbumSlug) ??
      savedAlbums.find((a) => a.slug === selectedAlbumSlug) ??
      null
    );
  }, [albums, savedAlbums, selectedAlbumSlug, activeAlbumDetail]);

  // Record streak & viewing history whenever an album is opened
  const recordViewingAlbum = useCallback(
    (album: GalleryAlbum, photoIndex = 0) => {
      const total = Math.max(1, album.photos.length);
      const clampedIdx = Math.min(Math.max(0, photoIndex), total - 1);
      const percent = Math.min(100, Math.round(((clampedIdx + 1) / total) * 100));

      setViewingProgress((prev) => {
        const existing = prev[album.id];
        const bestIdx = Math.max(existing?.lastPhotoIndex ?? 0, clampedIdx);
        const nextPct = Math.min(100, Math.round(((bestIdx + 1) / total) * 100));
        return {
          ...prev,
          [album.id]: {
            albumId: album.id,
            slug: album.slug,
            title: album.title,
            coverImage: album.coverImage,
            lastPhotoIndex: clampedIdx,
            totalPhotos: total,
            percent: Math.max(percent, nextPct),
            lastViewedAt: new Date().toISOString(),
          },
        };
      });

      if (lastTrackedAlbumIdRef.current !== album.id) {
        lastTrackedAlbumIdRef.current = album.id;
        setExplorerStats((prev) => {
          const { nextStats, streakIncremented, goalJustReached } = recordAlbumVisit(
            prev,
            album.id
          );
          if (goalJustReached) {
            showToast(`أحسنت! أنجزت هدفك اليومي (${nextStats.dailyGoal} ألبومات) 🔥`);
          } else if (streakIncremented && nextStats.streakDays >= 2) {
            showToast(`سلسلة رائعة! ${nextStats.streakDays} أيام متتالية في ${siteSettings.siteName} 🔥`);
          }
          return nextStats;
        });
      }

      if (clampedIdx >= total - 1) {
        setExplorerStats((prev) => recordAlbumCompleted(prev, album.id));
      }
    },
    [showToast, siteSettings.siteName]
  );

  const handleLightboxPhotoChange = useCallback((album: GalleryAlbum, photoIndex: number) => {
    const total = Math.max(1, album.photos.length);
    const percent = Math.min(100, Math.round(((photoIndex + 1) / total) * 100));
    setViewingProgress((prev) => ({
      ...prev,
      [album.id]: {
        albumId: album.id,
        slug: album.slug,
        title: album.title,
        coverImage: album.coverImage,
        lastPhotoIndex: photoIndex,
        totalPhotos: total,
        percent: Math.max(prev[album.id]?.percent ?? 0, percent),
        lastViewedAt: new Date().toISOString(),
      },
    }));
    setExplorerStats((prev) => {
      let next = { ...prev, totalPhotosViewed: prev.totalPhotosViewed + 1 };
      if (photoIndex >= total - 1) {
        next = recordAlbumCompleted(next, album.id);
      }
      return next;
    });
  }, []);

  const navigateToTab = (tab: ActiveTab) => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    setActiveTab(tab);
    if (tab === 'discover') {
      setSelectedCategory(null);
      setSelectedPerson(null);
      setSelectedTag(null);
      setBigOnlyFilter(false);
      pushAppUrl(homeHref());
    } else if (tab === 'categories') {
      pushAppUrl(categoriesHref());
    } else if (tab === 'people') {
      pushAppUrl(peopleHref());
    } else if (tab === 'favorites') {
      pushAppUrl(favoritesHref());
    } else if (tab === 'admin') {
      pushAppUrl(adminHref());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAdmin = () => {
    navigateToTab('admin');
  };

  const exitAdmin = () => {
    navigateToTab('discover');
  };

  const openAlbum = useCallback(
    (album: GalleryAlbum, startPhotoIndex?: number) => {
      setActiveTab('discover');
      setSelectedAlbumSlug(album.slug);
      recordViewingAlbum(album, startPhotoIndex ?? 0);
      if (typeof startPhotoIndex === 'number' && startPhotoIndex >= 0) {
        setLightboxState({ index: startPhotoIndex, autoplay: false });
      } else {
        setLightboxState(null);
      }
      pushAppUrl(albumHref(album.slug));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [recordViewingAlbum]
  );

  const openAlbumBySlug = useCallback(
    (slug: string, startPhotoIndex?: number) => {
      const found = albums.find((a) => a.slug === slug);
      if (found) {
        openAlbum(found, startPhotoIndex);
        return;
      }
      setActiveTab('discover');
      setSelectedAlbumSlug(slug);
      if (typeof startPhotoIndex === 'number') {
        setLightboxState({ index: startPhotoIndex, autoplay: false });
      }
      pushAppUrl(albumHref(slug));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [albums, openAlbum]
  );

  const closeAlbum = () => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    if (selectedPerson) {
      pushAppUrl(personHref(selectedPerson));
    } else if (selectedCategory) {
      pushAppUrl(categoryHref(selectedCategory));
    } else if (selectedTag) {
      pushAppUrl(tagHref(selectedTag));
    } else {
      pushAppUrl(homeHref());
    }
  };

  const resetHome = () => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    setActiveTab('discover');
    setSearchQuery('');
    setSelectedCategory(null);
    setSelectedTag(null);
    setSelectedPerson(null);
    setBigOnlyFilter(false);
    setSortMode('popular');
    pushAppUrl(homeHref());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFavoriteAlbum = (albumId: string) => {
    setFavoriteAlbumIds((prev) => {
      const next = new Set(prev);
      if (next.has(albumId)) {
        next.delete(albumId);
        showToast('تمت الإزالة من مجموعتك');
      } else {
        next.add(albumId);
        showToast('تم حفظ الألبوم في مجموعتك ❤️');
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

  const toggleUserReaction = (albumId: string, key: ReactionKey) => {
    setUserReactionsMap((prev) => {
      const curr = prev[albumId] || [];
      const next = curr.includes(key) ? curr.filter((k) => k !== key) : [...curr, key];
      return { ...prev, [albumId]: next };
    });
  };

  const toggleFollowPerson = (personName: string) => {
    setFollowedPeople((prev) => {
      const next = { ...prev };
      if (next[personName]) {
        delete next[personName];
        showToast(`تم إلغاء متابعة ${personName}`);
      } else {
        const count =
          people.find((p) => p.name === personName)?.albumCount ??
          albums.filter((a) => a.people.includes(personName)).length;
        next[personName] = {
          name: personName,
          lastSeenAlbumCount: count,
          followedAt: new Date().toISOString(),
        };
        showToast(`تتابع الآن «${personName}» — سيصلك تنبيه بكل ألبوم جديد 🔔`);
      }
      return next;
    });
  };

  const toggleFollowCategory = (catName: string) => {
    setFollowedCategories((prev) => {
      const next = { ...prev };
      if (next[catName]) {
        delete next[catName];
        showToast(`تم إلغاء متابعة تصنيف ${catName}`);
      } else {
        const count = albums.filter((a) =>
          (a.categories && a.categories.length > 0 ? a.categories : [a.category]).includes(catName)
        ).length;
        next[catName] = {
          name: catName,
          lastSeenAlbumCount: count,
          followedAt: new Date().toISOString(),
        };
        showToast(`تتابع الآن تصنيف «${catName}» 🔔`);
      }
      return next;
    });
  };

  const markPersonSeen = (personName: string) => {
    setFollowedPeople((prev) => {
      const entry = prev[personName];
      if (!entry) return prev;
      const latestCount =
        followUpdatesMap[`person:${personName}`]?.albumCount ??
        albums.filter((a) => a.people.includes(personName)).length;
      if (latestCount <= entry.lastSeenAlbumCount) return prev;
      return {
        ...prev,
        [personName]: { ...entry, lastSeenAlbumCount: latestCount },
      };
    });
  };

  const markCategorySeen = (catName: string) => {
    setFollowedCategories((prev) => {
      const entry = prev[catName];
      if (!entry) return prev;
      const latestCount =
        followUpdatesMap[`category:${catName}`]?.albumCount ??
        albums.filter((a) =>
          (a.categories && a.categories.length > 0 ? a.categories : [a.category]).includes(catName)
        ).length;
      if (latestCount <= entry.lastSeenAlbumCount) return prev;
      return {
        ...prev,
        [catName]: { ...entry, lastSeenAlbumCount: latestCount },
      };
    });
  };

  const syncUpdatedAlbum = useCallback(
    (updated: GalleryAlbum) => {
      setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setSavedAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setActiveAlbumRelated((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setActiveAlbumDetail((prev) => (prev && prev.id === updated.id ? updated : prev));
      if (selectedAlbum?.id === updated.id && updated.slug !== selectedAlbumSlug) {
        setSelectedAlbumSlug(updated.slug);
        window.history.replaceState(null, '', albumHref(updated.slug));
      }
    },
    [selectedAlbum?.id, selectedAlbumSlug]
  );

  const handleAdminEditAlbum = async (album: GalleryAlbum) => {
    if (!isAdminLoggedIn) return;
    const needsFullPhotos =
      typeof album.photoCount === 'number' && album.photoCount > album.photos.length;
    if (!needsFullPhotos) {
      setEditingAlbum(album);
      return;
    }
    try {
      const { album: fullAlbum } = await adminApi.getAlbum(album.id);
      setEditingAlbum(fullAlbum);
    } catch {
      setEditingAlbum(album);
    }
  };

  const handleAdminToggleFeatured = async (album: GalleryAlbum) => {
    try {
      const { album: updated } = await adminApi.updateAlbum(album.id, {
        featured: !album.featured,
      });
      syncUpdatedAlbum(updated);
      showToast(updated.featured ? 'تم تمييز الألبوم ★' : 'تمت إزالة التمييز عن الألبوم');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث حالة التمييز');
    }
  };

  const handleAdminSetCover = async (album: GalleryAlbum, photoSrc: string) => {
    try {
      const { album: updated } = await adminApi.updateAlbum(album.id, {
        coverImage: photoSrc,
      });
      syncUpdatedAlbum(updated);
      showToast('تم تعيين الصورة كغلاف للألبوم');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تعيين صورة الغلاف');
    }
  };

  const handleAdminDeletePhoto = async (album: GalleryAlbum, photoId: string) => {
    try {
      const { album: updated } = await adminApi.deletePhotoFromAlbum(album.id, photoId);
      syncUpdatedAlbum(updated);
      showToast('تم حذف الصورة من الألبوم');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الصورة');
    }
  };

  const handleAdminAddPhotos = async (album: GalleryAlbum, files: File[]) => {
    if (files.length === 0) return;
    try {
      const { album: updated } = await adminApi.addPhotosToAlbum(album.id, files);
      syncUpdatedAlbum(updated);
      showToast(`تمت إضافة ${files.length} صور للألبوم بنجاح`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر رفع الصور الإضافية');
    }
  };

  const handleDeleteAlbum = async (albumId: string) => {
    try {
      await adminApi.deleteAlbum(albumId);
      setAlbums((prev) => prev.filter((a) => a.id !== albumId));
      setSavedAlbums((prev) => prev.filter((a) => a.id !== albumId));
      setActiveAlbumRelated((prev) => prev.filter((a) => a.id !== albumId));
      setFavoriteAlbumIds((prev) => {
        const next = new Set(prev);
        next.delete(albumId);
        return next;
      });
      if (selectedAlbum?.id === albumId) {
        closeAlbum();
      }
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
        showToast('تم حفظ الصورة في مجموعتك ❤️');
      }
      return next;
    });
  };

  const handleSelectCategory = (cat: string | null) => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    setSelectedCategory(cat);
    setSelectedPerson(null);
    setSelectedTag(null);
    setBigOnlyFilter(false);
    setActiveTab('discover');
    if (cat) {
      markCategorySeen(cat);
      pushAppUrl(categoryHref(cat));
    } else {
      pushAppUrl(homeHref());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTag = (tag: string | null) => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    setSelectedTag(tag);
    setSelectedCategory(null);
    setSelectedPerson(null);
    setBigOnlyFilter(false);
    setActiveTab('discover');
    if (tag) {
      pushAppUrl(tagHref(tag));
    } else {
      pushAppUrl(homeHref());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPerson = (personName: string | null) => {
    setSelectedAlbumSlug(null);
    setLightboxState(null);
    lastTrackedAlbumIdRef.current = null;
    setSelectedPerson(personName);
    setSelectedCategory(null);
    setSelectedTag(null);
    setBigOnlyFilter(false);
    setActiveTab('discover');
    if (personName) {
      markPersonSeen(personName);
      pushAppUrl(personHref(personName));
    } else {
      pushAppUrl(homeHref());
    }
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

  const handleOpenExploreFeed = async () => {
    setExploreFeedOpen(true);
    setExplorerStats((prev) => ({
      ...prev,
      exploreFeedSessions: prev.exploreFeedSessions + 1,
    }));
    trackAnalyticsEvent({ eventType: 'explore_feed' });
    if (exploreFeedItems.length > 0) return;
    setLoadingExploreFeed(true);
    try {
      const res = await fetchExplorePhotos(48);
      setExploreFeedItems(res.items);
    } catch {
      // Fallback to client-side albums
      const fallback: ExplorePhotoItem[] = [];
      for (const a of albums) {
        a.photos.slice(0, 3).forEach((photo, idx) => {
          fallback.push({
            photo,
            albumId: a.id,
            albumSlug: a.slug,
            albumTitle: a.title,
            albumCategory: a.category,
            albumPhotoCount: a.photos.length,
            photoIndex: idx,
            people: a.people,
          });
        });
      }
      setExploreFeedItems(fallback);
    } finally {
      setLoadingExploreFeed(false);
    }
  };

  const handleQuickMood = async (mood: 'trending' | 'big' | 'newest' | 'random') => {
    if (mood === 'random') {
      setPickingRandom(true);
      try {
        const res = await fetchRandomAlbum(selectedAlbum?.id);
        openAlbum(res.album);
      } catch {
        if (albums.length > 0) {
          const randomIdx = Math.floor(Math.random() * albums.length);
          openAlbum(albums[randomIdx]);
        } else {
          showToast('لا توجد ألبومات متاحة حالياً');
        }
      } finally {
        setPickingRandom(false);
      }
      return;
    }

    if (mood === 'big') {
      setBigOnlyFilter(true);
      setSortMode('popular');
    } else if (mood === 'trending') {
      setBigOnlyFilter(false);
      setSortMode('trending');
    } else if (mood === 'newest') {
      setBigOnlyFilter(false);
      setSortMode('newest');
    }
    catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleInstallPwa = async () => {
    if (!pwaPromptEvent) return;
    try {
      await pwaPromptEvent.prompt();
      const choice = await pwaPromptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        showToast(`تم تثبيت ${siteSettings.siteName} على جهازك بنجاح!`);
      }
      setPwaPromptEvent(null);
    } catch {
      setPwaPromptEvent(null);
    }
  };

  const handleDismissPwa = () => {
    setPwaDismissed(true);
    try {
      localStorage.setItem(STORAGE_PWA_DISMISSED_KEY, 'true');
    } catch {}
  };

  const continueViewingList = useMemo(() => {
    const albumMap = new Map<string, GalleryAlbum>();
    for (const a of savedAlbums) albumMap.set(a.id, a);
    for (const a of albums) albumMap.set(a.id, a);
    return Object.values(viewingProgress)
      .filter((p) => p.percent > 0 && p.percent < 100)
      .sort((a, b) => b.lastViewedAt.localeCompare(a.lastViewedAt))
      .map((progress) => {
        const album = albumMap.get(progress.albumId);
        return album ? { album, progress } : null;
      })
      .filter(
        (x): x is { album: GalleryAlbum; progress: ViewingProgressMap[string] } => x !== null
      )
      .slice(0, 3);
  }, [albums, savedAlbums, viewingProgress]);

  const relatedAlbums = useMemo(() => {
    if (!selectedAlbum) return [];
    if (activeAlbumRelated.length > 0 && activeAlbumDetail?.id === selectedAlbum.id) {
      return activeAlbumRelated;
    }
    return albums.filter((a) => a.id !== selectedAlbum.id).slice(0, 5);
  }, [albums, selectedAlbum, activeAlbumRelated, activeAlbumDetail]);

  const visibleAlbums = albums;
  const hasMore = catalogHasMore;

  // Infinite scroll observer loads next server page
  useEffect(() => {
    if (!hasMore || loadingMore || loadingAlbums || activeTab !== 'discover' || selectedAlbum) {
      return;
    }
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadCatalogPage(catalogPage + 1, true);
        }
      },
      { rootMargin: '280px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    hasMore,
    loadingMore,
    loadingAlbums,
    activeTab,
    selectedAlbum,
    catalogPage,
    loadCatalogPage,
  ]);

  const isCleanDiscoverHome =
    activeTab === 'discover' &&
    !searchQuery.trim() &&
    !selectedCategory &&
    !selectedTag &&
    !selectedPerson;

  const totalSavedCount = favoriteAlbumIds.size + favoritePhotoIds.size;

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar
        siteName={siteSettings.siteName}
        siteTagline={siteSettings.siteTagline}
        isAdminLoggedIn={isAdminLoggedIn}
        activeTab={activeTab}
        onTabChange={navigateToTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        favoritesCount={totalSavedCount}
        streakDays={explorerStats.streakDays}
        hasFollowAlerts={followUpdateAlerts.length > 0}
        onOpenExploreFeed={handleOpenExploreFeed}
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
              }}
              onDataChanged={refreshSiteData}
              onNotify={showToast}
            />
          </Suspense>
        ) : selectedAlbum ? (
          <AlbumDetailView
            album={selectedAlbum}
            relatedAlbums={relatedAlbums}
            initialReactions={albumReactionsMap[selectedAlbum.id]}
            initialComments={albumCommentsMap[selectedAlbum.id]}
            userReactions={userReactionsMap[selectedAlbum.id] || []}
            viewingProgress={viewingProgress[selectedAlbum.id]}
            followedPeople={followedPeople}
            followedCategories={followedCategories}
            isAdminLoggedIn={isAdminLoggedIn}
            isFavorite={favoriteAlbumIds.has(selectedAlbum.id)}
            isLiked={likedAlbumIds.has(selectedAlbum.id)}
            favoritePhotoIds={favoritePhotoIds}
            onBack={closeAlbum}
            onToggleFavoriteAlbum={toggleFavoriteAlbum}
            onToggleLikeAlbum={toggleLikeAlbum}
            onToggleReaction={toggleUserReaction}
            onToggleFollowPerson={toggleFollowPerson}
            onToggleFollowCategory={toggleFollowCategory}
            onDeleteAlbum={handleDeleteAlbum}
            onAdminEditAlbum={handleAdminEditAlbum}
            onAdminToggleFeatured={handleAdminToggleFeatured}
            onAdminSetCover={handleAdminSetCover}
            onAdminDeletePhoto={handleAdminDeletePhoto}
            onAdminAddPhotos={handleAdminAddPhotos}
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
            categories={categorySummaries}
            onSelectCategory={(cat) => handleSelectCategory(cat)}
          />
        ) : activeTab === 'people' ? (
          <PeopleView
            people={people}
            followedPeople={followedPeople}
            onSelectPerson={handleSelectPerson}
            onToggleFollowPerson={toggleFollowPerson}
          />
        ) : activeTab === 'favorites' ? (
          <MyCollectionView
            siteName={siteSettings.siteName}
            albums={savedAlbums.length > 0 ? savedAlbums : albums}
            favoriteAlbumIds={favoriteAlbumIds}
            favoritePhotoIds={favoritePhotoIds}
            viewingProgress={viewingProgress}
            explorerStats={explorerStats}
            followedPeople={followedPeople}
            followedCategories={followedCategories}
            followUpdatesMap={followUpdatesMap}
            canInstallPwa={Boolean(pwaPromptEvent) && !pwaDismissed}
            onInstallPwa={handleInstallPwa}
            onUpdateDailyGoal={(goal) =>
              setExplorerStats((prev) => ({ ...prev, dailyGoal: goal }))
            }
            onOpenAlbum={openAlbum}
            onToggleFavoriteAlbum={toggleFavoriteAlbum}
            onToggleFavoritePhoto={toggleFavoritePhoto}
            onSelectPerson={handleSelectPerson}
            onSelectCategory={(cat) => handleSelectCategory(cat)}
            onUnfollowPerson={toggleFollowPerson}
            onUnfollowCategory={toggleFollowCategory}
            onSelectTag={(tag) => handleSelectTag(tag)}
            onExploreGallery={resetHome}
            onShowToast={showToast}
          />
        ) : (
          <div className="space-y-6 pb-16">
            {isCleanDiscoverHome ? (
              <h1 className="sr-only">
                {siteSettings.siteName} — {siteSettings.siteTagline}
              </h1>
            ) : (selectedCategory || selectedPerson || selectedTag) && (
              <section
                aria-label="عنوان الأرشيف"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 sm:px-5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="space-y-1">
                  <nav
                    aria-label="مسار التنقل"
                    className="flex flex-wrap items-center gap-1.5 text-xs font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <a
                      href={homeHref()}
                      onClick={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                          resetHome();
                        }
                      }}
                      className="hover:text-[var(--accent-text)]"
                    >
                      الرئيسية
                    </a>
                    <span aria-hidden="true">/</span>
                    {selectedCategory && (
                      <>
                        <a
                          href={categoriesHref()}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              navigateToTab('categories');
                            }
                          }}
                          className="hover:text-[var(--accent-text)]"
                        >
                          التصنيفات
                        </a>
                        <span aria-hidden="true">/</span>
                        <span style={{ color: 'var(--text-primary)' }}>{selectedCategory}</span>
                      </>
                    )}
                    {selectedPerson && (
                      <>
                        <a
                          href={peopleHref()}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              navigateToTab('people');
                            }
                          }}
                          className="hover:text-[var(--accent-text)]"
                        >
                          الشخصيات والموديلز
                        </a>
                        <span aria-hidden="true">/</span>
                        <span style={{ color: 'var(--text-primary)' }}>{selectedPerson}</span>
                      </>
                    )}
                    {selectedTag && (
                      <span style={{ color: 'var(--text-primary)' }}>#{selectedTag}</span>
                    )}
                  </nav>
                  <h1 className="font-display text-xl font-extrabold sm:text-2xl">
                    {selectedPerson
                      ? `صور ${selectedPerson}`
                      : selectedCategory
                        ? `تصنيف: ${selectedCategory}`
                        : `وسم: #${selectedTag}`}
                  </h1>
                </div>
                <span
                  className="tabular-nums-ar rounded-full px-3 py-1 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {catalogTotal} ألبوم
                </span>
              </section>
            )}

            {/* Retention & Discovery Rails (Daily Pick, Streak, Continue Viewing, Personalized, Trending, PWA) */}
            {isCleanDiscoverHome && albums.length > 0 && (
              <DiscoveryRails
                siteName={siteSettings.siteName}
                discover={discoverData}
                explorerStats={explorerStats}
                continueViewingList={continueViewingList}
                personalized={personalizedRecs}
                updateAlerts={followUpdateAlerts}
                onOpenAlbum={openAlbum}
                onOpenAlbumBySlug={(slug) => openAlbumBySlug(slug)}
                onSelectPerson={handleSelectPerson}
                onSelectCategory={(cat) => handleSelectCategory(cat)}
                onOpenCollection={() => navigateToTab('favorites')}
                onOpenExploreFeed={handleOpenExploreFeed}
                onApplyQuickMood={handleQuickMood}
                pickingRandom={pickingRandom}
                canInstallPwa={Boolean(pwaPromptEvent) && !pwaDismissed}
                onInstallPwa={handleInstallPwa}
                onDismissPwa={handleDismissPwa}
              />
            )}

            {/* Filter & Sort Controls */}
            <div ref={catalogSectionRef} className="space-y-4">
              {bigOnlyFilter && (
                <div className="flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <span>عرض الألبومات مرتبة حسب أكبر عدد من الصور</span>
                  <button
                    type="button"
                    onClick={() => setBigOnlyFilter(false)}
                    className="cursor-pointer underline"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              <FilterBar
                sortMode={sortMode}
                onSortChange={(m) => {
                  setBigOnlyFilter(false);
                  setSortMode(m);
                }}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={handleSelectCategory}
                popularTags={popularTags}
                selectedTag={selectedTag}
                onSelectTag={handleSelectTag}
                selectedPerson={selectedPerson}
                onClearPerson={() => handleSelectPerson(null)}
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery('')}
                totalCount={catalogTotal}
              />
            </div>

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
                      isAdminLoggedIn={isAdminLoggedIn}
                      progressPercent={viewingProgress[album.id]?.percent}
                      onToggleFavorite={toggleFavoriteAlbum}
                      onOpenAlbum={openAlbum}
                      onSelectCategory={(cat) => handleSelectCategory(cat)}
                      onSelectTag={(tag) => handleSelectTag(tag)}
                      onSelectPerson={(name) => handleSelectPerson(name)}
                      onAdminEditAlbum={handleAdminEditAlbum}
                      onAdminToggleFeatured={handleAdminToggleFeatured}
                      onAdminDeleteAlbum={(a) => handleDeleteAlbum(a.id)}
                    />
                  ))}
                </section>

                {/* Infinite Scroll Sentinel + Fallback Button */}
                {hasMore && (
                  <div ref={loadMoreSentinelRef} className="flex justify-center pt-4">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => loadCatalogPage(catalogPage + 1, true)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border px-7 py-3 text-sm font-bold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <Images size={18} weight="duotone" />
                      <span>
                        {loadingMore
                          ? 'جاري تحميل المزيد...'
                          : `عرض المزيد (${visibleAlbums.length} من ${catalogTotal})`}
                      </span>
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
                  {albums.length === 0 ? (
                    <Images size={28} weight="duotone" />
                  ) : (
                    <MagnifyingGlass size={28} weight="duotone" />
                  )}
                </div>
                <h2 className="font-display text-lg font-extrabold">
                  {albums.length === 0
                    ? 'المعرض جاهز لاستقبال أول ألبوم'
                    : 'لم نجد ألبومات مطابقة لخيارات البحث'}
                </h2>
                <p className="mt-1.5 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {albums.length === 0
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
          onOpenCategories={() => navigateToTab('categories')}
          onOpenPeople={() => navigateToTab('people')}
          onResetHome={resetHome}
          onOpenAdmin={openAdmin}
        />
      )}

      {/* Fullscreen Lightbox with Zero-Dead-End Up Next Album */}
      {selectedAlbum && lightboxState && (
        <Lightbox
          album={selectedAlbum}
          nextAlbum={relatedAlbums[0] ?? null}
          initialIndex={lightboxState.index}
          initialAutoplay={lightboxState.autoplay}
          isAdminLoggedIn={isAdminLoggedIn}
          favoritePhotoIds={favoritePhotoIds}
          onToggleFavoritePhoto={toggleFavoritePhoto}
          onAdminSetCover={handleAdminSetCover}
          onAdminDeletePhoto={handleAdminDeletePhoto}
          onPhotoChange={handleLightboxPhotoChange}
          onOpenNextAlbum={(nextAlbum) => {
            openAlbum(nextAlbum, 0);
            showToast(`الانتقال إلى «${nextAlbum.title}»`);
          }}
          onClose={() => setLightboxState(null)}
          onShowToast={showToast}
        />
      )}

      {/* Fullscreen Explore Photo Feed Modal */}
      {exploreFeedOpen && (
        <ExploreFeedModal
          items={exploreFeedItems}
          loading={loadingExploreFeed}
          favoritePhotoIds={favoritePhotoIds}
          followedPeople={followedPeople}
          onToggleFavoritePhoto={toggleFavoritePhoto}
          onToggleFollowPerson={toggleFollowPerson}
          onOpenAlbum={(slug, photoIdx) => openAlbumBySlug(slug, photoIdx)}
          onPhotoViewed={() =>
            setExplorerStats((prev) => ({
              ...prev,
              totalPhotosViewed: prev.totalPhotosViewed + 1,
            }))
          }
          onClose={() => setExploreFeedOpen(false)}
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

      {/* Admin-Only Inline Edit Album Modal (accessible directly while viewing any album) */}
      {editingAlbum && isAdminLoggedIn && (
        <Suspense fallback={null}>
          <AlbumEditorModal
            album={editingAlbum}
            categories={categories}
            existingPeople={people.map((p) => p.name)}
            onClose={() => setEditingAlbum(null)}
            onSaved={(updated) => {
              syncUpdatedAlbum(updated);
              setEditingAlbum(null);
              refreshSiteData();
            }}
            onNotify={showToast}
          />
        </Suspense>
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
