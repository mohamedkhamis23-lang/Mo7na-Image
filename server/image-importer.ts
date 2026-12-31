import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { db, logAdminAction, UPLOADS_DIR } from './db';
import { createAlbum } from './repository';

const execFileAsync = promisify(execFile);

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface ImportSourceConfig {
  id: string;
  name: string;
  referer: string;
  description: string;
  hosts: string[];
}

export const IMPORT_SOURCES: ImportSourceConfig[] = [
  {
    id: 'fngml.com',
    name: 'fngml.com',
    referer: 'https://fngml.com/',
    description:
      'استخراج العنوان والوصف والتصنيف والتاريخ والوسوم وكامل صور المقال بالدقة الأصلية (data-full-url) من fngml.com وحفظها محلياً كألبوم',
    hosts: ['fngml.com', 'www.fngml.com', 'fngmls.com', 'www.fngmls.com'],
  },
];

export function getImportSource(sourceId: string): ImportSourceConfig {
  const clean = (sourceId || '').trim().toLowerCase();
  const found = IMPORT_SOURCES.find((s) => s.id === clean);
  if (!found) {
    throw new Error(`المصدر "${sourceId}" غير مدعوم حالياً.`);
  }
  return found;
}

// ==================== TEXT & URL HELPERS ====================

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  hellip: '…',
  copy: '©',
  middot: '·',
};

export function decodeHtmlEntities(input: string | null | undefined): string {
  if (!input) return '';
  if (!input.includes('&')) return input;
  let current = input;
  for (let pass = 0; pass < 3; pass++) {
    const decoded = current
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number.parseInt(dec, 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return _m;
        try {
          return String.fromCodePoint(code);
        } catch {
          return _m;
        }
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
        const code = Number.parseInt(hex, 16);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return _m;
        try {
          return String.fromCodePoint(code);
        } catch {
          return _m;
        }
      })
      .replace(/&([a-zA-Z]+);/g, (m, name) => {
        const found = NAMED_HTML_ENTITIES[name.toLowerCase()];
        return found !== undefined ? found : m;
      });
    if (decoded === current) break;
    current = decoded;
  }
  return current;
}

export function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/(?:div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<(?:p|div|li|h[1-6]|blockquote)\b[^>]*>/gi, '\n');
  const withoutTags = withBreaks.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutTags)
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeImportUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let pathname = parsed.pathname.replace(/\/+/g, '/');
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // keep raw
    }
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');

    const keptParams: [string, string][] = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!/^(utm_|fbclid|gclid|ref|source)/i.test(k)) {
        keptParams.push([k, v]);
      }
    }
    keptParams.sort(([a], [b]) => a.localeCompare(b));
    const qs = keptParams.length > 0 ? `?${new URLSearchParams(keptParams).toString()}` : '';
    return `${host}${pathname}${qs}`.toLowerCase();
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/#.*$/, '')
      .replace(/\/+$/, '');
  }
}

// ==================== HTML EXTRACTION FOR fngml.com ====================

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getTagAttr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`\\b${escapeRegex(name)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return m ? decodeHtmlEntities(m[1] ?? m[2] ?? '').trim() : '';
}

function extractAllBalancedTagsByClass(html: string, tagName: string, className: string): string[] {
  const openRe = new RegExp(
    `<${tagName}\\b[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${escapeRegex(className)}\\b[^"']*["'][^>]*>`,
    'gi'
  );
  const tagTokenRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
  const results: string[] = [];

  let startMatch: RegExpExecArray | null;
  while ((startMatch = openRe.exec(html)) !== null) {
    const contentStart = startMatch.index + startMatch[0].length;
    tagTokenRe.lastIndex = contentStart;

    let depth = 1;
    let endIdx = html.length;
    let token: RegExpExecArray | null;
    while ((token = tagTokenRe.exec(html)) !== null) {
      const isClosing = Boolean(token[1]);
      const isSelfClosing = /\/\s*>$/.test(token[0]);
      if (isSelfClosing) continue;
      depth += isClosing ? -1 : 1;
      if (depth === 0) {
        endIdx = token.index;
        break;
      }
    }

    results.push(html.slice(contentStart, endIdx));
    openRe.lastIndex = Math.max(openRe.lastIndex, endIdx);
  }

  return results;
}

function extractBalancedTagByClass(html: string, tagName: string, className: string): string {
  return extractAllBalancedTagsByClass(html, tagName, className)[0] || '';
}

function removeBalancedTags(html: string, tagName: string): string {
  const openRe = new RegExp(`<${tagName}\\b[^>]*>`, 'gi');
  const tokenRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');

  let out = '';
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(html)) !== null) {
    if (match.index < cursor) continue;
    out += html.slice(cursor, match.index);
    const isSelfClosing = /\/\s*>$/.test(match[0]);
    if (isSelfClosing) {
      cursor = match.index + match[0].length;
      continue;
    }

    tokenRe.lastIndex = match.index + match[0].length;
    let depth = 1;
    let endIdx = html.length;
    let token: RegExpExecArray | null;
    while ((token = tokenRe.exec(html)) !== null) {
      const isClosing = Boolean(token[1]);
      const selfClose = /\/\s*>$/.test(token[0]);
      if (selfClose) continue;
      depth += isClosing ? -1 : 1;
      if (depth === 0) {
        endIdx = token.index + token[0].length;
        break;
      }
    }
    cursor = endIdx;
    openRe.lastIndex = Math.max(openRe.lastIndex, endIdx);
  }
  out += html.slice(cursor);
  return out;
}

function extractPrimaryArticleBounds(html: string): {
  scope: string;
  openTag: string;
  endIndex: number;
  found: boolean;
} {
  const openRe = /<article\b[^>]*>/gi;
  const tokenRe = /<(\/)?article\b[^>]*>/gi;
  const articles: { scope: string; openTag: string; endIndex: number }[] = [];

  let startMatch: RegExpExecArray | null;
  while ((startMatch = openRe.exec(html)) !== null) {
    const contentStart = startMatch.index;
    tokenRe.lastIndex = startMatch.index + startMatch[0].length;

    let depth = 1;
    let endIdx = html.length;
    let token: RegExpExecArray | null;
    while ((token = tokenRe.exec(html)) !== null) {
      const isClosing = Boolean(token[1]);
      depth += isClosing ? -1 : 1;
      if (depth === 0) {
        endIdx = token.index + token[0].length;
        break;
      }
    }
    articles.push({
      scope: html.slice(contentStart, endIdx),
      openTag: startMatch[0],
      endIndex: endIdx,
    });
    openRe.lastIndex = Math.max(openRe.lastIndex, endIdx);
  }

  if (articles.length === 0) {
    return { scope: html, openTag: '', endIndex: html.length, found: false };
  }
  const mainWithTitle = articles.find((a) => /\bentry-title\b/i.test(a.scope));
  const picked = mainWithTitle || articles[0];
  return { scope: picked.scope, openTag: picked.openTag, endIndex: picked.endIndex, found: true };
}

function extractMetaContent(
  html: string,
  key: string,
  attr: 'property' | 'name' = 'property'
): string {
  const patterns = [
    new RegExp(
      `<meta\\b[^>]*\\b${attr}\\s*=\\s*["']${escapeRegex(key)}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b${attr}\\s*=\\s*["']${escapeRegex(key)}["'][^>]*>`,
      'i'
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      return decodeHtmlEntities(m[1]).trim();
    }
  }
  return '';
}

function resolveMaybeRelativeUrl(rawUrl: string, baseUrl: string): string {
  const clean = decodeHtmlEntities(rawUrl).replace(/\\\//g, '/').trim();
  if (!clean) return '';
  try {
    return new URL(clean, baseUrl || 'https://fngml.com/').toString();
  } catch {
    return clean;
  }
}

function isHomeLink(anchorOpenTag: string, pageUrl: string): boolean {
  const rel = getTagAttr(anchorOpenTag, 'rel').toLowerCase();
  if (/\bhome\b/.test(rel)) return true;
  const href = getTagAttr(anchorOpenTag, 'href');
  if (!href) return false;
  try {
    const parsed = new URL(href, pageUrl || 'https://fngml.com/');
    const cleanPath = parsed.pathname.replace(/\/+/g, '/');
    if ((cleanPath === '/' || cleanPath === '') && !parsed.search) {
      return true;
    }
  } catch {
    // ignore malformed href
  }
  return false;
}

function extractAnchorTexts(fragment: string, pageUrl: string, skipHome = false): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const re = /(<a\b[^>]*>)([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment)) !== null) {
    if (skipHome && isHomeLink(m[1], pageUrl)) continue;
    const text = stripHtmlToText(m[2]).replace(/^#+/, '').trim();
    if (!text) continue;
    const norm = normalizeArabic(text);
    if (seen.has(norm)) continue;
    seen.add(norm);
    results.push(text);
  }
  return results;
}

function pickLargestFromSrcset(srcset: string): string {
  if (!srcset) return '';
  const entries = srcset
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const pieces = part.split(/\s+/);
      const url = pieces[0] || '';
      const descriptor = pieces[1] || '';
      let score = 0;
      const wMatch = descriptor.match(/^(\d+)w$/i);
      const xMatch = descriptor.match(/^([\d.]+)x$/i);
      if (wMatch) score = Number(wMatch[1]);
      else if (xMatch) score = Number(xMatch[1]) * 1000;
      return { url, score };
    })
    .filter((e) => e.url && !/^data:/i.test(e.url));

  if (entries.length === 0) return '';
  entries.sort((a, b) => b.score - a.score);
  return entries[0].url;
}

function isDirectImageUrl(url: string): boolean {
  return /\.(?:jpe?g|png|webp|gif|avif)(?:[?#].*)?$/i.test(url);
}

export interface ParsedArticleImage {
  url: string;
  fallbackUrl?: string;
  alt?: string;
  caption?: string;
  width?: number;
  height?: number;
  isFullRes?: boolean;
}

export interface ParsedArticleMetadata {
  source: string;
  sourceUrl: string;
  postId?: string;
  title: string;
  description: string;
  publishedAt: string;
  ogImage: string;
  categories: string[];
  tags: string[];
  images: ParsedArticleImage[];
}

function extractEntryContentImages(entryContent: string, pageUrl: string): ParsedArticleImage[] {
  if (!entryContent) return [];
  const cleaned = entryContent
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');

  const results: ParsedArticleImage[] = [];
  const seen = new Set<string>();

  const pushImgTag = (imgTag: string, parentHref?: string, figCaption?: string) => {
    const dataFullUrl = getTagAttr(imgTag, 'data-full-url');
    const dataOrigFile = getTagAttr(imgTag, 'data-orig-file');
    const dataLargeFile = getTagAttr(imgTag, 'data-large-file');
    const dataSrc = getTagAttr(imgTag, 'data-src');
    const dataLazySrc = getTagAttr(imgTag, 'data-lazy-src');
    const srcAttr = getTagAttr(imgTag, 'src');
    const srcsetLargest = pickLargestFromSrcset(
      getTagAttr(imgTag, 'data-srcset') || getTagAttr(imgTag, 'srcset')
    );

    const directParentImg =
      parentHref && isDirectImageUrl(parentHref) ? parentHref : '';

    const orderedCandidates: { raw: string; isFull: boolean }[] = [
      { raw: dataFullUrl, isFull: true },
      { raw: dataOrigFile, isFull: true },
      { raw: directParentImg, isFull: true },
      { raw: dataLargeFile, isFull: false },
      { raw: srcsetLargest, isFull: false },
      { raw: dataSrc, isFull: false },
      { raw: dataLazySrc, isFull: false },
      { raw: srcAttr, isFull: false },
    ].filter((c) => Boolean(c.raw) && !/^data:/i.test(c.raw));

    if (orderedCandidates.length === 0) return;

    const primary = orderedCandidates[0];
    const resolved = resolveMaybeRelativeUrl(primary.raw, pageUrl);
    if (!resolved || !/^https?:\/\//i.test(resolved)) return;
    if (/\/smilies\/|gravatar\.com|emoji|wp-includes\/images\/wlw/i.test(resolved)) return;

    const w = Number(getTagAttr(imgTag, 'width')) || 0;
    const h = Number(getTagAttr(imgTag, 'height')) || 0;
    if ((w > 0 && w <= 32) || (h > 0 && h <= 32)) return;

    const normKey = resolved.replace(/#.*$/, '').toLowerCase();
    if (seen.has(normKey)) return;
    seen.add(normKey);

    let fallbackUrl: string | undefined;
    const resolvedSrc = srcAttr && !/^data:/i.test(srcAttr) ? resolveMaybeRelativeUrl(srcAttr, pageUrl) : '';
    if (resolvedSrc && /^https?:\/\//i.test(resolvedSrc) && resolvedSrc.toLowerCase() !== normKey) {
      fallbackUrl = resolvedSrc;
    }

    const alt = getTagAttr(imgTag, 'alt');
    const caption = (figCaption || '').trim() || alt || undefined;
    const isFullRes = primary.isFull || !/-\d+x\d+\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(resolved);

    results.push({
      url: resolved,
      ...(fallbackUrl ? { fallbackUrl } : {}),
      ...(alt ? { alt } : {}),
      ...(caption ? { caption } : {}),
      ...(w > 0 ? { width: w } : {}),
      ...(h > 0 ? { height: h } : {}),
      isFullRes,
    });
  };

  // Match figure/anchor wrappers first so we capture parent <a href="...jpg"> and <figcaption>
  const figureItemRe = /<figure\b[^>]*>([\s\S]*?)<\/figure>/gi;
  // Walk all <img> tags in document order, inspecting surrounding context for <a href> and <figcaption>
  const imgRe = /<img\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRe.exec(cleaned)) !== null) {
    const imgTag = m[0];
    const startIdx = m.index;
    const endIdx = startIdx + imgTag.length;

    // Look back up to 300 chars for an unclosed <a ...>
    const beforeSlice = cleaned.slice(Math.max(0, startIdx - 300), startIdx);
    let parentHref: string | undefined;
    const lastOpenA = beforeSlice.lastIndexOf('<a');
    const lastCloseA = beforeSlice.lastIndexOf('</a');
    if (lastOpenA !== -1 && lastOpenA > lastCloseA) {
      const aTagMatch = beforeSlice.slice(lastOpenA).match(/^<a\b[^>]*>/i);
      if (aTagMatch) {
        const href = getTagAttr(aTagMatch[0], 'href');
        if (href) parentHref = resolveMaybeRelativeUrl(href, pageUrl);
      }
    }

    // Look ahead up to 4000 chars before </figure> for <figcaption> (supports long Arabic captions)
    const afterSlice = cleaned.slice(endIdx, Math.min(cleaned.length, endIdx + 4000));
    let figCaption: string | undefined;
    const closeFigIdx = afterSlice.search(/<\/figure>/i);
    if (closeFigIdx !== -1) {
      const withinFig = afterSlice.slice(0, closeFigIdx);
      const capMatch = withinFig.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      if (capMatch?.[1]) {
        figCaption = stripHtmlToText(capMatch[1]);
      }
    }

    pushImgTag(imgTag, parentHref, figCaption);
  }
  void figureItemRe;

  return results;
}

function extractPublishedDate(articleScope: string, fullHtml: string): string {
  // 1. <span class="entry-date"><time datetime="2019-10-25T17:38:00+02:00">2019-10-25</time></span>
  const entryDateBlock = extractBalancedTagByClass(articleScope, 'span', 'entry-date');
  if (entryDateBlock) {
    const dtMatch = entryDateBlock.match(/\bdatetime\s*=\s*["'](\d{4}-\d{2}-\d{2})/i);
    if (dtMatch?.[1]) return dtMatch[1];
    const textDate = stripHtmlToText(entryDateBlock).match(/(\d{4}-\d{2}-\d{2})/);
    if (textDate?.[1]) return textDate[1];
  }

  // 2. Any <time datetime="YYYY-MM-DD..."> inside article
  const anyTime = articleScope.match(/<time\b[^>]*\bdatetime\s*=\s*["'](\d{4}-\d{2}-\d{2})/i);
  if (anyTime?.[1]) return anyTime[1];

  // 3. Meta article:published_time / JSON-LD datePublished
  const metaPublished = extractMetaContent(fullHtml, 'article:published_time', 'property');
  const metaMatch = metaPublished.match(/^(\d{4}-\d{2}-\d{2})/);
  if (metaMatch?.[1]) return metaMatch[1];

  const jsonLdDate = fullHtml.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/i);
  if (jsonLdDate?.[1]) return jsonLdDate[1];

  return new Date().toISOString().slice(0, 10);
}

export function parseFngmlArticleHtml(html: string, pageUrl: string): ParsedArticleMetadata {
  const { scope: articleScope, openTag: articleOpenTag, endIndex: primaryArticleEnd } =
    extractPrimaryArticleBounds(html);
  const upToPrimaryEnd = html.slice(0, primaryArticleEnd);

  // Post ID from <article id="post-1103" ...>
  let postId: string | undefined;
  const postIdMatch = articleOpenTag.match(/\bid\s*=\s*["']post-(\d+)["']/i);
  if (postIdMatch?.[1]) postId = postIdMatch[1];

  // 1. Title: <h1 class="entry-title">...</h1>
  let title = '';
  const h1Match = upToPrimaryEnd.match(
    /<h1\b[^>]*\bclass\s*=\s*["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i
  );
  if (h1Match?.[1]) {
    title = stripHtmlToText(h1Match[1]);
  }
  if (!title) {
    title = extractMetaContent(html, 'og:title', 'property');
  }
  if (!title) {
    const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (titleTag?.[1]) {
      title = stripHtmlToText(titleTag[1]).replace(/\s*[-–—|]\s*(?:fngml|الفن والجمال).*$/i, '').trim();
    }
  }

  // 2. og:image / twitter:image
  const ogImage = resolveMaybeRelativeUrl(
    extractMetaContent(html, 'og:image', 'property') ||
      extractMetaContent(html, 'twitter:image', 'name'),
    pageUrl
  );

  // 3. Publish date: <span class="entry-date"><time datetime="...">
  const publishedAt = extractPublishedDate(articleScope, html);

  // 4. Categories: <span class="entry-category"><a ...>...</a></span> (skip rel="home" site breadcrumb!)
  const categoryBlocks = extractAllBalancedTagsByClass(upToPrimaryEnd, 'span', 'entry-category');
  const categories: string[] = [];
  const seenCats = new Set<string>();
  const pushCategory = (name: string) => {
    for (const piece of name.split(/[,،]+/)) {
      const clean = piece.trim();
      if (!clean) continue;
      const norm = normalizeArabic(clean);
      if (seenCats.has(norm)) continue;
      seenCats.add(norm);
      categories.push(clean);
    }
  };
  for (const block of categoryBlocks) {
    for (const name of extractAnchorTexts(block, pageUrl, true)) {
      pushCategory(name);
    }
  }
  if (categories.length === 0) {
    const relCatRe = /(<a\b[^>]*\brel\s*=\s*["'][^"']*category[^"']*["'][^>]*>)([\s\S]*?)<\/a>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = relCatRe.exec(upToPrimaryEnd)) !== null) {
      if (isHomeLink(cm[1], pageUrl)) continue;
      pushCategory(stripHtmlToText(cm[2]));
    }
  }

  // 5. Description & Images from <div class="entry-content">
  const entryContent = extractBalancedTagByClass(articleScope, 'div', 'entry-content');
  const images = extractEntryContentImages(entryContent || articleScope, pageUrl);
  if (images.length === 0 && ogImage) {
    images.push({ url: ogImage, isFullRes: true });
  }

  let description = '';
  if (entryContent) {
    const withoutFigures = removeBalancedTags(entryContent, 'figure');
    const sanitized = withoutFigures
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<video[\s\S]*?<\/video>/gi, ' ')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<img\b[^>]*>/gi, ' ');

    description = stripHtmlToText(sanitized);
  }
  if (!description) {
    description =
      extractMetaContent(html, 'og:description', 'property') ||
      extractMetaContent(html, 'description', 'name');
  }

  // 6. Tags: <span class="entry-tags">...</span>
  const tagsBlocks = extractAllBalancedTagsByClass(articleScope, 'span', 'entry-tags');
  const tags: string[] = [];
  const seenTags = new Set<string>();
  const pushTag = (name: string) => {
    const clean = name.replace(/^#+/, '').trim();
    if (!clean) return;
    const norm = normalizeArabic(clean);
    if (seenTags.has(norm)) return;
    seenTags.add(norm);
    tags.push(clean);
  };
  for (const block of tagsBlocks) {
    for (const name of extractAnchorTexts(block, pageUrl, true)) {
      pushTag(name);
    }
  }
  if (tags.length === 0) {
    const relTagRe = /<a\b[^>]*\brel\s*=\s*["']tag["'][^>]*>([\s\S]*?)<\/a>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = relTagRe.exec(articleScope)) !== null) {
      pushTag(stripHtmlToText(tm[1]));
    }
  }

  return {
    source: 'fngml.com',
    sourceUrl: pageUrl.trim(),
    ...(postId ? { postId } : {}),
    title: title.trim(),
    description: description.trim(),
    publishedAt,
    ogImage,
    categories,
    tags,
    images,
  };
}

export interface DiscoveredArchiveLink {
  url: string;
  title: string;
  duplicate: DuplicateReport;
}

export function extractArticleLinksFromHtml(
  html: string,
  pageUrl: string
): { links: { url: string; title: string }[]; nextPageUrl?: string } {
  const results: { url: string; title: string }[] = [];
  const seen = new Set<string>();

  const pushLink = (rawHref: string, rawTitle: string) => {
    const resolved = resolveMaybeRelativeUrl(rawHref, pageUrl);
    if (!resolved || !/^https?:\/\//i.test(resolved)) return;
    const norm = normalizeImportUrl(resolved);
    if (!norm || seen.has(norm)) return;
    // Skip root homepage & pagination links
    try {
      const parsed = new URL(resolved);
      const p = parsed.pathname.replace(/\/+$/, '');
      if (!p || /\/page\/\d+$/i.test(p)) return;
    } catch {
      return;
    }
    seen.add(norm);
    results.push({
      url: resolved,
      title: stripHtmlToText(rawTitle) || resolved,
    });
  };

  // 1. Primary WordPress archive pattern on fngml.com: <h2/h3 class="entry-title"><a href="...">Title</a></h2>
  const headingRe =
    /<h[1-4]\b[^>]*\bclass\s*=\s*["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h[1-4]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(html)) !== null) {
    const aMatch = hm[1].match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (aMatch?.[1]) {
      pushLink(aMatch[1], aMatch[2] || '');
    }
  }

  // 2. Fallback: <a rel="bookmark" href="...">Title</a>
  if (results.length === 0) {
    const bookmarkRe = /<a\b[^>]*\brel\s*=\s*["'][^"']*\bbookmark\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    let bm: RegExpExecArray | null;
    while ((bm = bookmarkRe.exec(html)) !== null) {
      const openTag = bm[0].match(/^<a\b[^>]*>/i)?.[0] || '';
      const href = getTagAttr(openTag, 'href');
      if (href) pushLink(href, bm[1] || '');
    }
  }

  // Next pagination link: <a class="next page-numbers" href="...">
  let nextPageUrl: string | undefined;
  const nextPatterns = [
    /<a\b[^>]*\bclass\s*=\s*["'][^"']*\bnext\b[^"']*["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i,
    /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\bclass\s*=\s*["'][^"']*\bnext\b[^"']*["']/i,
    /<link\b[^>]*\brel\s*=\s*["']next["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i,
  ];
  for (const re of nextPatterns) {
    const nm = html.match(re);
    if (nm?.[1]) {
      const resolvedNext = resolveMaybeRelativeUrl(nm[1], pageUrl);
      if (resolvedNext && /^https?:\/\//i.test(resolvedNext)) {
        nextPageUrl = resolvedNext;
        break;
      }
    }
  }

  return { links: results, nextPageUrl };
}

export async function discoverArchiveLinks(input: {
  source: string;
  url: string;
  maxPages?: number;
}): Promise<{
  sourceUrl: string;
  pagesScanned: number;
  nextPageUrl?: string;
  links: DiscoveredArchiveLink[];
}> {
  const srcConfig = getImportSource(input.source);
  const startUrl = (input.url || '').trim();
  if (!startUrl || !/^https?:\/\//i.test(startUrl)) {
    throw new Error('الرجاء إدخال رابط صفحة تصنيف أو أرشيف صالح يبدأ بـ http:// أو https://');
  }

  const maxPages = Math.min(5, Math.max(1, Math.round(Number(input.maxPages) || 1)));
  const allLinks: { url: string; title: string }[] = [];
  const seenUrls = new Set<string>();

  let currentUrl: string | undefined = startUrl;
  let pagesScanned = 0;
  let nextPageUrl: string | undefined;

  for (let p = 0; p < maxPages && currentUrl; p++) {
    const html = await fetchPageHtml(currentUrl, srcConfig.referer);
    pagesScanned += 1;
    const extracted = extractArticleLinksFromHtml(html, currentUrl);
    for (const item of extracted.links) {
      const norm = normalizeImportUrl(item.url);
      if (!seenUrls.has(norm)) {
        seenUrls.add(norm);
        allLinks.push(item);
      }
    }
    nextPageUrl = extracted.nextPageUrl;
    if (!nextPageUrl || normalizeImportUrl(nextPageUrl) === normalizeImportUrl(currentUrl)) {
      nextPageUrl = undefined;
      break;
    }
    currentUrl = nextPageUrl;
  }

  return {
    sourceUrl: startUrl,
    pagesScanned,
    nextPageUrl,
    links: allLinks.map((item) => ({
      url: item.url,
      title: item.title,
      duplicate: checkDuplicateImport({ sourceUrl: item.url, title: item.title }),
    })),
  };
}

// ==================== IMAGE BINARY METADATA DETECTION ====================

interface DetectedImageInfo {
  ext: string;
  mime: string;
  width: number;
  height: number;
  aspectRatio: 'portrait' | 'landscape' | 'square';
}

function computeAspectRatio(w: number, h: number): 'portrait' | 'landscape' | 'square' {
  if (w <= 0 || h <= 0) return 'portrait';
  if (Math.abs(w - h) / Math.max(w, h) <= 0.08) return 'square';
  return w > h ? 'landscape' : 'portrait';
}

export function detectImageBufferInfo(buf: Buffer, contentType = ''): DetectedImageInfo | null {
  if (!buf || buf.length < 32) return null;

  // Reject HTML / XML error responses masquerading as images
  const headText = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<svg')
  ) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return {
      ext: '.png',
      mime: 'image/png',
      width: width || 1600,
      height: height || 2000,
      aspectRatio: computeAspectRatio(width, height),
    };
  }

  // GIF: GIF87a / GIF89a
  if (
    buf.length >= 10 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    return {
      ext: '.gif',
      mime: 'image/gif',
      width: width || 1200,
      height: height || 1200,
      aspectRatio: computeAspectRatio(width, height),
    };
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunkType = buf.toString('ascii', 12, 16);
    let width = 0;
    let height = 0;
    if (chunkType === 'VP8X' && buf.length >= 30) {
      width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    } else if (chunkType === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21];
      const b1 = buf[22];
      const b2 = buf[23];
      const b3 = buf[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    } else if (chunkType === 'VP8 ' && buf.length >= 30) {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    }
    return {
      ext: '.webp',
      mime: 'image/webp',
      width: width || 1600,
      height: height || 2000,
      aspectRatio: computeAspectRatio(width, height),
    };
  }

  // JPEG: FF D8
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    let width = 0;
    let height = 0;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) offset += 1;
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;

      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
        break;
      }
      offset += segLen;
    }
    return {
      ext: '.jpg',
      mime: 'image/jpeg',
      width: width || 1600,
      height: height || 2000,
      aspectRatio: computeAspectRatio(width, height),
    };
  }

  // AVIF / HEIF: ISO BMFF ftyp box
  if (buf.length >= 16 && buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12).toLowerCase();
    if (brand.includes('avif') || brand.includes('avis')) {
      return {
        ext: '.avif',
        mime: 'image/avif',
        width: 1600,
        height: 2000,
        aspectRatio: 'portrait',
      };
    }
  }

  // Fallback by content-type if header explicitly says image/*
  const ct = contentType.toLowerCase();
  if (ct.startsWith('image/')) {
    const ext = ct.includes('png')
      ? '.png'
      : ct.includes('webp')
        ? '.webp'
        : ct.includes('gif')
          ? '.gif'
          : ct.includes('avif')
            ? '.avif'
            : '.jpg';
    return {
      ext,
      mime: ct.split(';')[0].trim(),
      width: 1600,
      height: 2000,
      aspectRatio: 'portrait',
    };
  }

  return null;
}

// ==================== NETWORKING WITH REFERER + CURL FALLBACK ====================

function getCurlBinary(): string {
  return process.platform === 'win32' ? 'curl.exe' : 'curl';
}

async function fetchWithPersistentReferer(
  url: string,
  referer: string,
  timeoutMs = 30_000,
  accept = '*/*'
): Promise<Response> {
  let currentUrl = url;
  for (let hop = 0; hop < 10; hop++) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Referer: referer,
        'User-Agent': BROWSER_UA,
        Accept: accept,
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error('عدد التحويلات (Redirects) تجاوز الحد المسموح.');
}

export async function fetchPageHtml(url: string, referer: string): Promise<string> {
  try {
    const res = await fetchWithPersistentReferer(
      url,
      referer,
      30_000,
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    );
    if (res.ok) {
      return await res.text();
    }
    if (res.status !== 403 && res.status !== 503) {
      throw new Error(`فشل جلب الصفحة من المصدر (HTTP ${res.status}).`);
    }
  } catch (err) {
    try {
      const { stdout } = await execFileAsync(
        getCurlBinary(),
        ['-fsSL', '-e', referer, '-A', BROWSER_UA, '--max-time', '30', url],
        { maxBuffer: 15 * 1024 * 1024 }
      );
      if (stdout && stdout.length > 100) {
        return stdout;
      }
    } catch {
      // throw original error
    }
    throw err instanceof Error ? err : new Error('تعذّر جلب الصفحة من المصدر.');
  }

  try {
    const { stdout } = await execFileAsync(
      getCurlBinary(),
      ['-fsSL', '-e', referer, '-A', BROWSER_UA, '--max-time', '30', url],
      { maxBuffer: 15 * 1024 * 1024 }
    );
    if (stdout && stdout.length > 100) {
      return stdout;
    }
  } catch {
    // ignore
  }
  throw new Error(
    'حجب المصدر الطلب التلقائي (HTTP 403/503). يمكنك استخدام خيار لصق كود HTML للمقال في الخيارات المتقدمة.'
  );
}

export async function fetchRemoteImageBuffer(
  imageUrl: string,
  referer: string
): Promise<{ buffer: Buffer; info: DetectedImageInfo }> {
  const MAX_BYTES = 25 * 1024 * 1024;
  let lastError: Error | null = null;

  try {
    const res = await fetchWithPersistentReferer(
      imageUrl,
      referer,
      30_000,
      'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const ct = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256 || buf.length > MAX_BYTES) {
      throw new Error('حجم الصورة غير صالح.');
    }
    const info = detectImageBufferInfo(buf, ct);
    if (!info) {
      throw new Error('الرابط لم يرجع ملف صورة صالح.');
    }
    return { buffer: buf, info };
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
  }

  // Fallback to curl -fsSL -e <referer>
  try {
    const { stdout } = await execFileAsync(
      getCurlBinary(),
      ['-fsSL', '-e', referer, '-A', BROWSER_UA, '--max-time', '30', imageUrl],
      { encoding: 'buffer', maxBuffer: MAX_BYTES }
    );
    const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
    if (buf.length < 256 || buf.length > MAX_BYTES) {
      throw new Error('حجم الصورة عبر curl غير صالح.');
    }
    const info = detectImageBufferInfo(buf, '');
    if (!info) {
      throw new Error('الملف المُحمَّل ليس صورة صالحة.');
    }
    return { buffer: buf, info };
  } catch (curlErr) {
    throw lastError || (curlErr instanceof Error ? curlErr : new Error('فشل تحميل الصورة.'));
  }
}

export interface DownloadedImageResult {
  src: string;
  filename: string;
  width: number;
  height: number;
  aspectRatio: 'portrait' | 'landscape' | 'square';
  sizeBytes: number;
}

export async function downloadImageToUploads(
  imageUrl: string,
  referer: string,
  fallbackUrl?: string
): Promise<DownloadedImageResult> {
  let fetched: { buffer: Buffer; info: DetectedImageInfo };
  try {
    fetched = await fetchRemoteImageBuffer(imageUrl, referer);
  } catch (primaryErr) {
    if (fallbackUrl && fallbackUrl !== imageUrl) {
      fetched = await fetchRemoteImageBuffer(fallbackUrl, referer);
    } else {
      throw primaryErr;
    }
  }

  const filename = `imp-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${fetched.info.ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, fetched.buffer);

  return {
    src: `/uploads/${filename}`,
    filename,
    width: fetched.info.width,
    height: fetched.info.height,
    aspectRatio: fetched.info.aspectRatio,
    sizeBytes: fetched.buffer.length,
  };
}

// ==================== DUPLICATE DETECTION ====================

export type DuplicateReason = 'source_url' | 'title' | 'in_progress';

export interface DuplicateMatch {
  albumId?: string;
  jobId?: string;
  slug?: string;
  title: string;
  coverImage?: string;
  photoCount?: number;
  sourceUrl?: string;
  matchedBy: DuplicateReason[];
  createdAt: number;
}

export interface DuplicateReport {
  isDuplicate: boolean;
  reasons: DuplicateReason[];
  matches: DuplicateMatch[];
}

export function checkDuplicateImport(input: {
  sourceUrl?: string;
  title?: string;
  excludeJobId?: string;
}): DuplicateReport {
  const normSourceUrl = normalizeImportUrl(input.sourceUrl);
  const normTitle = input.title?.trim() ? normalizeArabic(decodeHtmlEntities(input.title)) : '';

  const matchesMap = new Map<string, DuplicateMatch>();
  const allReasons = new Set<DuplicateReason>();

  const addMatch = (
    key: string,
    entry: Omit<DuplicateMatch, 'matchedBy'>,
    reason: DuplicateReason
  ) => {
    allReasons.add(reason);
    const existing = matchesMap.get(key);
    if (existing) {
      if (!existing.matchedBy.includes(reason)) existing.matchedBy.push(reason);
      return;
    }
    matchesMap.set(key, { ...entry, matchedBy: [reason] });
  };

  // 1. Check all existing albums
  if (normSourceUrl || normTitle) {
    const albums = db
      .prepare(
        `SELECT a.id, a.slug, a.title, a.cover_image, a.source_url, a.created_at,
                (SELECT COUNT(*) FROM photos p WHERE p.album_id = a.id) as photo_count
         FROM albums a`
      )
      .all() as unknown as {
      id: string;
      slug: string;
      title: string;
      cover_image: string;
      source_url: string | null;
      created_at: number;
      photo_count: number;
    }[];

    for (const alb of albums) {
      const aSourceNorm = normalizeImportUrl(alb.source_url);
      const aTitleNorm = normalizeArabic(decodeHtmlEntities(alb.title));

      const baseInfo = {
        albumId: alb.id,
        slug: alb.slug,
        title: decodeHtmlEntities(alb.title),
        coverImage: alb.cover_image,
        photoCount: alb.photo_count,
        sourceUrl: alb.source_url || undefined,
        createdAt: alb.created_at,
      };

      if (normSourceUrl && aSourceNorm && normSourceUrl === aSourceNorm) {
        addMatch(`alb:${alb.id}`, baseInfo, 'source_url');
      }
      if (normTitle && aTitleNorm && normTitle === aTitleNorm) {
        addMatch(`alb:${alb.id}`, baseInfo, 'title');
      }
    }
  }

  // 2. Check active / in-progress jobs
  if (normSourceUrl) {
    const activeJobs = db
      .prepare(
        `SELECT id, source_url, source_url_norm, title, cover_image, total_images, created_at
         FROM album_imports
         WHERE status IN ('queued', 'running')`
      )
      .all() as unknown as {
      id: string;
      source_url: string;
      source_url_norm: string;
      title: string;
      cover_image: string | null;
      total_images: number;
      created_at: number;
    }[];

    for (const job of activeJobs) {
      if (input.excludeJobId && job.id === input.excludeJobId) continue;
      if (job.source_url_norm === normSourceUrl) {
        addMatch(
          `job:${job.id}`,
          {
            jobId: job.id,
            title: job.title || job.source_url,
            coverImage: job.cover_image || undefined,
            photoCount: job.total_images,
            sourceUrl: job.source_url,
            createdAt: job.created_at,
          },
          'in_progress'
        );
      }
    }
  }

  const matches = Array.from(matchesMap.values());
  return {
    isDuplicate: matches.length > 0,
    reasons: Array.from(allReasons),
    matches,
  };
}

// ==================== PREVIEW & JOB PIPELINE ====================

export interface ImportPreviewOutput extends ParsedArticleMetadata {
  suggestedCategory: string;
  suggestedCategories: string[];
  suggestedPeople: string[];
  duplicate: DuplicateReport;
}

function suggestCategoryAndPeople(extractedCategories: string[]): {
  suggestedCategory: string;
  suggestedCategories: string[];
  suggestedPeople: string[];
} {
  const dbCategories = (
    db.prepare('SELECT name FROM categories ORDER BY sort_order ASC, id ASC').all() as unknown as {
      name: string;
    }[]
  ).map((r) => r.name);

  const dbPeople = (
    db.prepare('SELECT name FROM people ORDER BY name ASC').all() as unknown as { name: string }[]
  ).map((r) => r.name);

  const suggestedCategories: string[] = [];
  const seenCats = new Set<string>();
  const suggestedPeople: string[] = [];

  for (const extCat of extractedCategories) {
    const normExt = normalizeArabic(extCat);
    const catHit = dbCategories.find((c) => normalizeArabic(c) === normExt);
    const resolvedCat = catHit || extCat.trim();
    if (resolvedCat && !seenCats.has(normalizeArabic(resolvedCat))) {
      seenCats.add(normalizeArabic(resolvedCat));
      suggestedCategories.push(resolvedCat);
    }
    const personHit = dbPeople.find((p) => normalizeArabic(p) === normExt);
    if (personHit && !suggestedPeople.includes(personHit)) {
      suggestedPeople.push(personHit);
    }
  }

  if (suggestedCategories.length === 0) {
    suggestedCategories.push(dbCategories[0] || 'عام');
  }

  return {
    suggestedCategory: suggestedCategories[0],
    suggestedCategories,
    suggestedPeople,
  };
}

export async function previewImageImport(input: {
  source: string;
  url: string;
  html?: string;
}): Promise<ImportPreviewOutput> {
  const srcConfig = getImportSource(input.source);
  const pageUrl = (input.url || '').trim();
  const rawHtml = typeof input.html === 'string' && input.html.trim() ? input.html.trim() : '';

  if (!pageUrl && !rawHtml) {
    throw new Error('الرجاء إدخال رابط المقال المراد استيراده أو لصق كود HTML.');
  }

  let html = rawHtml;
  if (!html) {
    if (!/^https?:\/\//i.test(pageUrl)) {
      throw new Error('الرجاء إدخال رابط يبدأ بـ http:// أو https://');
    }
    html = await fetchPageHtml(pageUrl, srcConfig.referer);
  }

  const parsed = parseFngmlArticleHtml(html, pageUrl || srcConfig.referer);
  const { suggestedCategory, suggestedCategories, suggestedPeople } = suggestCategoryAndPeople(
    parsed.categories
  );
  const duplicate = checkDuplicateImport({
    sourceUrl: parsed.sourceUrl,
    title: parsed.title,
  });

  return {
    ...parsed,
    suggestedCategory,
    suggestedCategories,
    suggestedPeople,
    duplicate,
  };
}

export type ImportJobStage =
  | 'queued'
  | 'scraping'
  | 'downloading'
  | 'saving'
  | 'completed'
  | 'failed';

export interface ImportJobRow {
  id: string;
  source_id: string;
  source_url: string;
  source_url_norm: string;
  title: string;
  title_norm: string;
  cover_image: string | null;
  category: string;
  people_json: string;
  tags_json: string;
  total_images: number;
  downloaded_images: number;
  failed_images: number;
  album_id: string | null;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: ImportJobStage;
  progress: number;
  is_duplicate: number;
  duplicate_of_album_id: string | null;
  error_message: string | null;
  created_by: string | null;
  created_at: number;
  updated_at: number;
}

export interface ImportJobView {
  id: string;
  sourceId: string;
  sourceUrl: string;
  title: string;
  coverImage?: string;
  category: string;
  people: string[];
  tags: string[];
  totalImages: number;
  downloadedImages: number;
  failedImages: number;
  albumId?: string;
  albumSlug?: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: ImportJobStage;
  progress: number;
  isDuplicate: boolean;
  duplicateOfAlbumId?: string;
  errorMessage?: string;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CreateImportJobInput {
  source: string;
  url: string;
  html?: string;
  title?: string;
  description?: string;
  publishedAt?: string;
  useOriginalDate?: boolean;
  category?: string;
  categories?: string[];
  defaultCategory?: string;
  mapCategoryToPeople?: boolean;
  people?: string[];
  tags?: string[];
  coverImageUrl?: string;
  images?: ParsedArticleImage[];
  featured?: boolean;
  allowDuplicate?: boolean;
}

interface PendingJobTask {
  jobId: string;
  input: CreateImportJobInput;
  adminUsername: string;
}

const jobQueue: PendingJobTask[] = [];
let queueActive = false;

export function markStaleImportJobsOnStartup(): void {
  try {
    db.prepare(
      `UPDATE album_imports
       SET status = 'failed', stage = 'failed',
           error_message = COALESCE(error_message, 'توقفت العملية بسبب إعادة تشغيل الخادم.'),
           updated_at = ?
       WHERE status IN ('queued', 'running')`
    ).run(Date.now());
  } catch {
    // ignore before table init
  }
}

function updateJobProgress(
  jobId: string,
  fields: Partial<{
    status: 'queued' | 'running' | 'completed' | 'failed';
    stage: ImportJobStage;
    progress: number;
    title: string;
    title_norm: string;
    cover_image: string | null;
    category: string;
    people_json: string;
    tags_json: string;
    total_images: number;
    downloaded_images: number;
    failed_images: number;
    album_id: string | null;
    is_duplicate: number;
    duplicate_of_album_id: string | null;
    error_message: string | null;
  }>
): void {
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  const setSql = entries.map(([k]) => `${k} = ?`).join(', ');
  const values = entries.map(([, v]) => v) as (string | number | null)[];
  db.prepare(`UPDATE album_imports SET ${setSql}, updated_at = ? WHERE id = ?`).run(
    ...values,
    Date.now(),
    jobId
  );
}

export function mapImportJobRow(row: ImportJobRow): ImportJobView {
  let albumSlug: string | undefined;
  if (row.album_id) {
    const alb = db.prepare('SELECT slug FROM albums WHERE id = ?').get(row.album_id) as
      | { slug: string }
      | undefined;
    albumSlug = alb?.slug;
  }
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceUrl: row.source_url,
    title: row.title,
    coverImage: row.cover_image || undefined,
    category: row.category || '',
    people: safeJsonParse<string[]>(row.people_json, []),
    tags: safeJsonParse<string[]>(row.tags_json, []),
    totalImages: row.total_images || 0,
    downloadedImages: row.downloaded_images || 0,
    failedImages: row.failed_images || 0,
    albumId: row.album_id || undefined,
    albumSlug,
    status: row.status,
    stage: row.stage,
    progress: row.progress || 0,
    isDuplicate: row.is_duplicate === 1,
    duplicateOfAlbumId: row.duplicate_of_album_id || undefined,
    errorMessage: row.error_message || undefined,
    createdBy: row.created_by || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listImportJobs(limit = 50): ImportJobView[] {
  const rows = db
    .prepare('SELECT * FROM album_imports ORDER BY created_at DESC LIMIT ?')
    .all(Math.min(200, Math.max(1, limit))) as unknown as ImportJobRow[];
  return rows.map(mapImportJobRow);
}

export function getImportJob(id: string): ImportJobView | null {
  const row = db
    .prepare('SELECT * FROM album_imports WHERE id = ?')
    .get(id) as unknown as ImportJobRow | undefined;
  return row ? mapImportJobRow(row) : null;
}

export function deleteImportJob(id: string): boolean {
  const row = db
    .prepare('SELECT id, status FROM album_imports WHERE id = ?')
    .get(id) as { id: string; status: string } | undefined;
  if (!row) return false;
  if (row.status === 'running' || row.status === 'queued') {
    throw new Error('لا يمكن حذف مهمة استيراد قيد التنفيذ.');
  }
  db.prepare('DELETE FROM album_imports WHERE id = ?').run(id);
  return true;
}

export function clearFinishedImportJobs(): number {
  const info = db
    .prepare("DELETE FROM album_imports WHERE status IN ('completed', 'failed')")
    .run();
  return Number(info.changes || 0);
}

export function retryImportJob(id: string, adminUsername: string): ImportJobView {
  const row = db
    .prepare('SELECT * FROM album_imports WHERE id = ?')
    .get(id) as unknown as ImportJobRow | undefined;
  if (!row) {
    throw new Error('مهمة الاستيراد غير موجودة.');
  }
  if (row.status === 'running' || row.status === 'queued') {
    throw new Error('هذه المهمة قيد التنفيذ بالفعل.');
  }
  const sourceUrl = (row.source_url || '').trim();
  if (!/^https?:\/\//i.test(sourceUrl)) {
    throw new Error('لا يمكن إعادة المحاولة لمهمة بدون رابط أصلي.');
  }

  const people = safeJsonParse<string[]>(row.people_json, []);
  const tags = safeJsonParse<string[]>(row.tags_json, []);
  const category = row.category && row.category !== '__auto__' ? row.category : undefined;

  updateJobProgress(id, {
    status: 'queued',
    stage: 'queued',
    progress: 0,
    downloaded_images: 0,
    failed_images: 0,
    error_message: null,
  });

  jobQueue.push({
    jobId: id,
    input: {
      source: row.source_id,
      url: sourceUrl,
      defaultCategory: category || '__auto__',
      mapCategoryToPeople: true,
      useOriginalDate: true,
      people,
      tags,
      allowDuplicate: row.is_duplicate === 1,
    },
    adminUsername,
  });
  void drainQueue();

  return getImportJob(id)!;
}

export class DuplicateImportError extends Error {
  public readonly duplicate: DuplicateReport;
  constructor(duplicate: DuplicateReport) {
    super('هذا الألبوم مستورد مسبقاً (استيراد مكرر).');
    this.name = 'DuplicateImportError';
    this.duplicate = duplicate;
  }
}

export function enqueueImportJob(
  input: CreateImportJobInput,
  adminUsername: string
): ImportJobView {
  const srcConfig = getImportSource(input.source);
  const sourceUrl = (input.url || '').trim();
  const hasHtml = Boolean(input.html?.trim());
  const hasImages = Array.isArray(input.images) && input.images.length > 0;

  if (!sourceUrl && !hasHtml && !hasImages) {
    throw new Error('الرجاء إدخال رابط المقال أو لصق كود HTML.');
  }

  const effectiveSourceUrl = sourceUrl || (input.title?.trim() ? `html://${input.title.trim()}` : srcConfig.referer);
  const duplicate = checkDuplicateImport({
    sourceUrl: sourceUrl || undefined,
    title: input.title,
  });

  if (duplicate.isDuplicate && !input.allowDuplicate) {
    throw new DuplicateImportError(duplicate);
  }

  const id = `imp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const now = Date.now();
  const cleanTitle = decodeHtmlEntities(input.title || '').trim();
  const inputCats: string[] = [];
  if (Array.isArray(input.categories)) {
    for (const c of input.categories) {
      for (const p of decodeHtmlEntities(c).split(/[,،]+/)) {
        const clean = p.trim();
        if (clean && !inputCats.includes(clean)) inputCats.push(clean);
      }
    }
  }
  if (inputCats.length === 0) {
    const rawCat =
      input.category || (input.defaultCategory !== '__auto__' ? input.defaultCategory : '');
    for (const p of decodeHtmlEntities(rawCat || '').split(/[,،]+/)) {
      const clean = p.trim();
      if (clean && !inputCats.includes(clean)) inputCats.push(clean);
    }
  }
  const cleanCategory = inputCats.join('، ');
  const cleanPeople = Array.isArray(input.people)
    ? input.people.map((p) => decodeHtmlEntities(p).trim()).filter(Boolean)
    : [];
  const cleanTags = Array.isArray(input.tags)
    ? input.tags.map((t) => decodeHtmlEntities(t).trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const totalImages = Array.isArray(input.images) ? input.images.length : 0;

  db.prepare(
    `INSERT INTO album_imports (
      id, source_id, source_url, source_url_norm,
      title, title_norm, cover_image, category, people_json, tags_json,
      total_images, downloaded_images, failed_images,
      status, stage, progress, is_duplicate, duplicate_of_album_id,
      created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'queued', 'queued', 0, ?, ?, ?, ?, ?)`
  ).run(
    id,
    srcConfig.id,
    effectiveSourceUrl,
    sourceUrl ? normalizeImportUrl(sourceUrl) : '',
    cleanTitle,
    cleanTitle ? normalizeArabic(cleanTitle) : '',
    input.coverImageUrl?.trim() || (input.images?.[0]?.url ?? null),
    cleanCategory,
    JSON.stringify(cleanPeople),
    JSON.stringify(cleanTags),
    totalImages,
    duplicate.isDuplicate ? 1 : 0,
    duplicate.matches[0]?.albumId || null,
    adminUsername,
    now,
    now
  );

  jobQueue.push({ jobId: id, input, adminUsername });
  void drainQueue();

  return getImportJob(id)!;
}

async function drainQueue(): Promise<void> {
  if (queueActive) return;
  queueActive = true;
  try {
    while (jobQueue.length > 0) {
      const task = jobQueue.shift()!;
      await executeImportTask(task);
    }
  } finally {
    queueActive = false;
  }
}

async function executeImportTask(task: PendingJobTask): Promise<void> {
  const { jobId, input, adminUsername } = task;
  const savedFiles: string[] = [];

  try {
    const srcConfig = getImportSource(input.source);
    updateJobProgress(jobId, { status: 'running', stage: 'scraping', progress: 5 });

    let title = decodeHtmlEntities(input.title || '').trim();
    let description = decodeHtmlEntities(input.description || '').trim();
    let publishedAt = (input.publishedAt || '').trim();
    let categories: string[] = [];
    const pushUniqueCat = (raw: string) => {
      for (const piece of decodeHtmlEntities(raw).split(/[,،]+/)) {
        const clean = piece.trim();
        if (!clean) continue;
        if (!categories.some((c) => normalizeArabic(c) === normalizeArabic(clean))) {
          categories.push(clean);
        }
      }
    };
    if (Array.isArray(input.categories)) {
      for (const c of input.categories) {
        if (typeof c === 'string') pushUniqueCat(c);
      }
    }
    if (categories.length === 0 && input.category) {
      pushUniqueCat(input.category);
    }
    let people = Array.isArray(input.people)
      ? Array.from(new Set(input.people.map((p) => decodeHtmlEntities(p).trim()).filter(Boolean)))
      : [];
    let tags = Array.isArray(input.tags)
      ? Array.from(
          new Set(input.tags.map((t) => decodeHtmlEntities(t).trim().replace(/^#+/, '')).filter(Boolean))
        )
      : [];
    let coverImageUrl = (input.coverImageUrl || '').trim();
    let images: ParsedArticleImage[] = Array.isArray(input.images)
      ? input.images
          .map((img) => ({
            url: typeof img?.url === 'string' ? img.url.trim() : '',
            fallbackUrl: typeof img?.fallbackUrl === 'string' ? img.fallbackUrl.trim() : undefined,
            alt: typeof img?.alt === 'string' ? decodeHtmlEntities(img.alt).trim() : undefined,
            caption:
              typeof img?.caption === 'string' ? decodeHtmlEntities(img.caption).trim() : undefined,
          }))
          .filter((img) => Boolean(img.url))
      : [];

    // Scrape page if key fields are missing (e.g. batch URL import)
    const needsScrape = images.length === 0 || !title;
    if (needsScrape) {
      const html =
        input.html?.trim() ||
        (input.url?.trim() ? await fetchPageHtml(input.url.trim(), srcConfig.referer) : '');
      if (html) {
        const parsed = parseFngmlArticleHtml(html, input.url?.trim() || srcConfig.referer);
        const suggestions = suggestCategoryAndPeople(parsed.categories);

        if (!title) title = parsed.title;
        if (!description) description = parsed.description;
        if (!publishedAt) {
          publishedAt =
            input.useOriginalDate !== false
              ? parsed.publishedAt
              : new Date().toISOString().slice(0, 10);
        }
        if (categories.length === 0) {
          if (input.defaultCategory && input.defaultCategory !== '__auto__') {
            pushUniqueCat(input.defaultCategory);
          } else {
            for (const c of suggestions.suggestedCategories) pushUniqueCat(c);
          }
        }
        // Merge batch/manual people with auto-matched & optional entry-category people
        const mergedPeople = [...people];
        const addPerson = (name: string) => {
          const clean = name.trim();
          if (!clean) return;
          if (!mergedPeople.some((p) => normalizeArabic(p) === normalizeArabic(clean))) {
            mergedPeople.push(clean);
          }
        };
        for (const p of suggestions.suggestedPeople) addPerson(p);
        if (input.mapCategoryToPeople) {
          for (const c of parsed.categories) addPerson(c);
        }
        people = mergedPeople;

        // Merge batch/manual tags with extracted article tags
        const mergedTags = [...tags];
        for (const t of parsed.tags) {
          const clean = t.trim().replace(/^#+/, '');
          if (clean && !mergedTags.some((x) => normalizeArabic(x) === normalizeArabic(clean))) {
            mergedTags.push(clean);
          }
        }
        tags = mergedTags;

        if (images.length === 0) images = parsed.images;
        if (!coverImageUrl) coverImageUrl = parsed.ogImage || images[0]?.url || '';
      }
    }

    if (categories.length === 0) {
      if (input.defaultCategory && input.defaultCategory !== '__auto__') {
        pushUniqueCat(input.defaultCategory);
      } else {
        categories = ['عام'];
      }
    }
    const categoryDisplay = categories.join('، ');
    if (!publishedAt || !/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) {
      publishedAt = new Date().toISOString().slice(0, 10);
    }

    if (!title) {
      throw new Error('لم يتم العثور على عنوان المقال (entry-title) في الصفحة.');
    }
    if (images.length === 0) {
      throw new Error('لم يتم العثور على أي صور داخل المقال (entry-content).');
    }

    // Re-check duplicates after scraping title
    const postScrapeDup = checkDuplicateImport({
      sourceUrl: input.url?.trim() || undefined,
      title,
      excludeJobId: jobId,
    });
    if (postScrapeDup.isDuplicate && !input.allowDuplicate) {
      updateJobProgress(jobId, {
        status: 'failed',
        stage: 'failed',
        is_duplicate: 1,
        duplicate_of_album_id: postScrapeDup.matches[0]?.albumId || null,
        title,
        title_norm: normalizeArabic(title),
        category: categoryDisplay,
        total_images: images.length,
        error_message: `تم اكتشاف استيراد مكرر (${postScrapeDup.reasons.join(', ')}) — مطابق للألبوم: ${postScrapeDup.matches[0]?.title || ''}`,
      });
      return;
    }

    const maxImages = Math.min(images.length, 150);
    const targetImages = images.slice(0, maxImages);

    updateJobProgress(jobId, {
      title,
      title_norm: normalizeArabic(title),
      category: categoryDisplay,
      people_json: JSON.stringify(people),
      tags_json: JSON.stringify(tags),
      cover_image: coverImageUrl || targetImages[0]?.url || null,
      total_images: targetImages.length,
      downloaded_images: 0,
      failed_images: 0,
      is_duplicate: postScrapeDup.isDuplicate ? 1 : 0,
      duplicate_of_album_id: postScrapeDup.matches[0]?.albumId || null,
      stage: 'downloading',
      progress: 10,
    });

    // Download images with bounded concurrency (3 parallel workers) while preserving order
    const results: (
      | {
          remoteUrl: string;
          src: string;
          caption: string;
          width: number;
          height: number;
          aspectRatio: 'portrait' | 'landscape' | 'square';
        }
      | null
    )[] = new Array(targetImages.length).fill(null);

    let nextIdx = 0;
    let completedCount = 0;
    let downloadedCount = 0;
    let failedCount = 0;
    const CONCURRENCY = 3;

    const worker = async () => {
      while (true) {
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= targetImages.length) break;

        const img = targetImages[idx];
        try {
          const downloaded = await downloadImageToUploads(
            img.url,
            srcConfig.referer,
            img.fallbackUrl
          );
          savedFiles.push(downloaded.filename);
          results[idx] = {
            remoteUrl: img.url,
            src: downloaded.src,
            caption: (img.caption || img.alt || '').trim(),
            width: downloaded.width,
            height: downloaded.height,
            aspectRatio: downloaded.aspectRatio,
          };
          downloadedCount += 1;
        } catch {
          failedCount += 1;
        } finally {
          completedCount += 1;
          const pct = Math.min(92, 10 + Math.round((completedCount / targetImages.length) * 82));
          updateJobProgress(jobId, {
            stage: 'downloading',
            progress: pct,
            downloaded_images: downloadedCount,
            failed_images: failedCount,
          });
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, targetImages.length) }, () => worker())
    );

    const downloadedPhotos = results.filter(
      (r): r is NonNullable<typeof r> => r !== null
    );

    if (downloadedPhotos.length === 0) {
      throw new Error(
        'تعذّر تحميل أي صورة من المقال. تأكّد من إمكانية الوصول للصور أو جرّب لصق كود HTML.'
      );
    }

    // Resolve chosen cover image (og:image or selected gallery image) to a local /uploads/... path
    let finalCoverSrc = downloadedPhotos[0].src;
    if (coverImageUrl) {
      const stripQuery = (u: string) => u.split(/[?#]/)[0].toLowerCase();
      const coverMatch = downloadedPhotos.find(
        (p) =>
          p.remoteUrl.toLowerCase() === coverImageUrl.toLowerCase() ||
          stripQuery(p.remoteUrl) === stripQuery(coverImageUrl)
      );
      if (coverMatch) {
        finalCoverSrc = coverMatch.src;
      } else if (coverImageUrl.startsWith('/uploads/')) {
        finalCoverSrc = coverImageUrl;
      } else if (/^https?:\/\//i.test(coverImageUrl)) {
        try {
          const downloadedCover = await downloadImageToUploads(coverImageUrl, srcConfig.referer);
          savedFiles.push(downloadedCover.filename);
          finalCoverSrc = downloadedCover.src;
        } catch {
          // Fall back to first downloaded gallery image if og:image cannot be downloaded
          finalCoverSrc = downloadedPhotos[0].src;
        }
      }
    }

    updateJobProgress(jobId, {
      stage: 'saving',
      progress: 96,
      cover_image: finalCoverSrc,
    });

    const album = createAlbum({
      title,
      description,
      category: categories[0],
      categories,
      people,
      tags,
      featured: Boolean(input.featured),
      publishedAt,
      coverImage: finalCoverSrc,
      sourceWebsite: srcConfig.id,
      sourceUrl: input.url?.trim() || undefined,
      photos: downloadedPhotos.map((p) => ({
        src: p.src,
        caption: p.caption,
        width: p.width,
        height: p.height,
        aspectRatio: p.aspectRatio,
      })),
    });

    logAdminAction(
      adminUsername,
      `استيراد ألبوم (${srcConfig.name})`,
      album.title,
      `${downloadedPhotos.length} صور${failedCount > 0 ? ` (فشل ${failedCount})` : ''}`
    );

    updateJobProgress(jobId, {
      status: 'completed',
      stage: 'completed',
      progress: 100,
      cover_image: album.coverImage,
      album_id: album.id,
      downloaded_images: downloadedPhotos.length,
      failed_images: failedCount,
      error_message: null,
    });
  } catch (err) {
    // Cleanup downloaded files if album was not created
    for (const filename of savedFiles) {
      try {
        fs.rmSync(path.join(UPLOADS_DIR, filename), { force: true });
      } catch {
        // ignore cleanup error
      }
    }
    const message = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاستيراد.';
    updateJobProgress(jobId, {
      status: 'failed',
      stage: 'failed',
      error_message: message,
    });
  }
}
