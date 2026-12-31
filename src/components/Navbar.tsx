import React, { useEffect, useRef, useState } from 'react';
import {
  MagnifyingGlass,
  Sun,
  Moon,
  Heart,
  Plus,
  X,
  Images,
  Compass,
  SquaresFour,
  Users,
  Sparkle,
  ShieldCheck,
  Flame,
  Lightning,
} from '@phosphor-icons/react';
import { ActiveTab, GalleryAlbum } from '../types';
import { fetchAlbums } from '../services/api';
import {
  adminHref,
  albumHref,
  categoriesHref,
  favoritesHref,
  homeHref,
  isPlainLeftClick,
  peopleHref,
  resolveAssetUrl,
  tagHref,
} from '../utils/paths';

interface NavbarProps {
  siteName?: string;
  siteTagline?: string;
  isAdminLoggedIn?: boolean;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  favoritesCount: number;
  streakDays?: number;
  hasFollowAlerts?: boolean;
  onOpenExploreFeed: () => void;
  onOpenUpload: () => void;
  onOpenAdmin: () => void;
  onSelectAlbum: (album: GalleryAlbum) => void;
  albums: GalleryAlbum[];
  popularTags: string[];
  onSelectTag: (tag: string) => void;
  onResetHome: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  siteName = 'مَعرِض',
  siteTagline = 'ألبومات وصور عربية عالية الدقة',
  isAdminLoggedIn = false,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  darkMode,
  onToggleDarkMode,
  favoritesCount,
  streakDays = 0,
  hasFollowAlerts = false,
  onOpenExploreFeed,
  onOpenUpload,
  onOpenAdmin,
  onSelectAlbum,
  albums,
  popularTags,
  onSelectTag,
  onResetHome,
}) => {
  const [searchFocused, setSearchFocused] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<GalleryAlbum[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Server-side FTS5 search for quick dropdown suggestions (scales to 50,000+ albums)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || !searchFocused) {
      setRemoteSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        const res = await fetchAlbums({ q, page: 1, limit: 5 });
        if (!cancelled) setRemoteSuggestions(res.albums);
      } catch {
        // fallback handled below
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [searchQuery, searchFocused]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const suggestions = searchQuery.trim()
    ? remoteSuggestions.length > 0
      ? remoteSuggestions
      : albums
          .filter((a) => {
            const q = searchQuery.trim().toLowerCase();
            return (
              a.title.toLowerCase().includes(q) ||
              a.category.toLowerCase().includes(q) ||
              a.tags.some((t) => t.toLowerCase().includes(q)) ||
              a.people.some((p) => p.toLowerCase().includes(q))
            );
          })
          .slice(0, 5)
    : [];

  const navItems: {
    id: ActiveTab;
    href: string;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    alert?: boolean;
  }[] = [
    { id: 'discover', href: homeHref(), label: 'استكشاف', icon: <Compass size={18} weight="duotone" /> },
    { id: 'categories', href: categoriesHref(), label: 'التصنيفات', icon: <SquaresFour size={18} weight="duotone" /> },
    { id: 'people', href: peopleHref(), label: 'الشخصيات', icon: <Users size={18} weight="duotone" /> },
    {
      id: 'favorites',
      href: favoritesHref(),
      label: 'مجموعتي',
      icon: <Heart size={18} weight={activeTab === 'favorites' ? 'fill' : 'duotone'} />,
      badge: favoritesCount > 0 ? favoritesCount : undefined,
      alert: hasFollowAlerts,
    },
  ];

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md transition-colors"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="mx-auto max-w-[1600px] px-3 sm:px-5 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand Logo */}
          <a
            href={homeHref()}
            onClick={(e) => {
              if (isPlainLeftClick(e)) {
                e.preventDefault();
                onResetHome();
              }
            }}
            className="group flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ outlineColor: 'var(--accent)' }}
            aria-label={`${siteName} - الصفحة الرئيسية`}
          >
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm transition-transform duration-200 group-hover:scale-105"
              style={{
                background: 'linear-gradient(135deg, var(--accent) 0%, #8e3611 100%)',
              }}
            >
              <Images size={22} weight="bold" aria-hidden="true" />
            </div>
            <div className="flex flex-col text-right leading-none">
              <span className="font-display text-xl font-extrabold tracking-tight">{siteName}</span>
              <span
                className="mt-0.5 hidden text-[11px] font-medium sm:block"
                style={{ color: 'var(--text-muted)' }}
              >
                {siteTagline}
              </span>
            </div>
          </a>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onTabChange(item.id);
                    }
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-150"
                  style={{
                    backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                    color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className="tabular-nums-ar inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {item.badge}
                    </span>
                  )}
                  {item.alert && (
                    <span
                      className="h-2 w-2 rounded-full bg-rose-500"
                      title="توجد ألبومات جديدة لمتابَعاتك"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          {/* Search Bar */}
          <div ref={dropdownRef} className="relative flex-1 max-w-xl">
            <label htmlFor="global-gallery-search" className="sr-only">
              ابحث في الألبومات، الوسوم، التصنيفات، أو الشخصيات
            </label>
            <div
              className="flex items-center rounded-xl border px-3 transition-all duration-150"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: searchFocused ? 'var(--accent)' : 'var(--border-subtle)',
              }}
            >
              <MagnifyingGlass
                size={18}
                weight="bold"
                className="shrink-0"
                style={{ color: searchFocused ? 'var(--accent)' : 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                id="global-gallery-search"
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  if (activeTab !== 'discover') onTabChange('discover');
                }}
                placeholder="ابحث في الألبومات، الوسوم، التصنيفات، أو الشخصيات..."
                className="h-10 w-full bg-transparent px-2.5 text-sm outline-none placeholder:text-[var(--text-muted)]"
                style={{ color: 'var(--text-primary)' }}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10"
                  aria-label="مسح البحث"
                >
                  <X size={15} weight="bold" />
                </button>
              ) : (
                <kbd
                  className="hidden rounded-md border px-1.5 py-0.5 text-[11px] font-semibold sm:inline-block"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-muted)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  /
                </kbd>
              )}
            </div>

            {/* Instant Search Suggestions Dropdown */}
            {searchFocused && (searchQuery.trim() || popularTags.length > 0) && (
              <div
                className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl border p-3 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {searchQuery.trim() ? (
                  suggestions.length > 0 ? (
                    <div className="space-y-1">
                      <p
                        className="px-2 pb-1 text-xs font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        نتائج سريعة ({suggestions.length})
                      </p>
                      {suggestions.map((album) => (
                        <a
                          key={album.id}
                          href={albumHref(album.slug)}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onSelectAlbum(album);
                              setSearchFocused(false);
                            }
                          }}
                          className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-right transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <img
                            src={resolveAssetUrl(album.coverImage)}
                            alt={album.title}
                            className="h-11 w-11 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{album.title}</p>
                            <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                              {album.category} • {album.photoCount ?? album.photos.length} صورة
                              {album.people.length > 0 ? ` • ${album.people.join('، ')}` : ''}
                            </p>
                          </div>
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="py-4 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                      لا توجد ألبومات مطابقة لـ «{searchQuery}»
                    </p>
                  )
                ) : (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 px-1">
                      <Sparkle
                        size={14}
                        weight="fill"
                        style={{ color: 'var(--accent)' }}
                        aria-hidden="true"
                      />
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        وسوم شائعة للبحث السريع
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {popularTags.slice(0, 10).map((tag) => (
                        <a
                          key={tag}
                          href={tagHref(tag)}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onSelectTag(tag);
                              setSearchFocused(false);
                            }
                          }}
                          className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface-muted)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          #{tag}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right/End Utility Controls (Upload visible ONLY to logged-in Admin) */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onOpenExploreFeed}
              title="عرض سريع للصور (ملء الشاشة)"
              aria-label="عرض سريع للصور"
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition-colors hover:border-[var(--accent)] sm:px-3"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-text)',
              }}
            >
              <Lightning size={16} weight="fill" aria-hidden="true" />
              <span className="hidden xl:inline">عرض سريع</span>
            </button>

            {streakDays > 0 && (
              <button
                type="button"
                onClick={() => onTabChange('favorites')}
                title={`سلسلة زياراتك: ${streakDays} أيام`}
                className="hidden h-10 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold sm:inline-flex"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Flame size={15} weight="fill" className="text-orange-500" aria-hidden="true" />
                <span className="tabular-nums-ar">{streakDays}</span>
              </button>
            )}

            {isAdminLoggedIn && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:opacity-95 active:scale-[0.98]"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus size={17} weight="bold" aria-hidden="true" />
                <span className="hidden sm:inline">أضف ألبوماً</span>
              </button>
            )}

            {isAdminLoggedIn && (
              <a
                href={adminHref()}
                onClick={(e) => {
                  if (isPlainLeftClick(e)) {
                    e.preventDefault();
                    onOpenAdmin();
                  }
                }}
                className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors hover:border-[var(--accent)] sm:px-3"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
                aria-label="لوحة الإدارة"
                title="لوحة الإدارة"
              >
                <ShieldCheck size={18} weight={activeTab === 'admin' ? 'fill' : 'duotone'} />
                <span className="hidden md:inline">الإدارة</span>
              </a>
            )}

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border transition-colors hover:border-[var(--border-strong)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label={darkMode ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الداكن'}
              title={darkMode ? 'الوضع النهاري' : 'الوضع الداكن'}
            >
              {darkMode ? (
                <Sun size={19} weight="duotone" className="text-amber-400" />
              ) : (
                <Moon size={19} weight="duotone" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Bottom-of-Header Navigation Strip */}
        <nav
          className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-2.5 lg:hidden"
          aria-label="التنقل على الجوال"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => {
                  if (isPlainLeftClick(e)) {
                    e.preventDefault();
                    onTabChange(item.id);
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                  color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <span aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className="tabular-nums-ar inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {item.badge}
                  </span>
                )}
              </a>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
