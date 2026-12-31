import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  Broom,
  CalendarBlank,
  Check,
  CheckCircle,
  CloudArrowDown,
  Code,
  Eye,
  GlobeHemisphereEast,
  Images,
  LinkSimple,
  ListBullets,
  ListChecks,
  MagnifyingGlass,
  Plus,
  Star,
  Trash,
  Users,
  Warning,
  X,
} from '@phosphor-icons/react';
import {
  adminApi,
  CategorySummary,
  DiscoveredArchiveLink,
  ImportDuplicateReason,
  ImportDuplicateReport,
  ImportedArticleImage,
  ImportJobRecord,
  ImportJobStage,
  ImportPreviewResult,
  ImportSourceOption,
} from '../../services/adminApi';
import { PersonSummary } from '../../types';
import { resolveAssetUrl } from '../../utils/paths';
import { BatchPreviewCard, BatchPreviewItem } from './BatchPreviewCard';

interface AdminImportTabProps {
  categories: CategorySummary[];
  availablePeople: PersonSummary[];
  onOpenAlbumBySlug: (slug: string) => void;
  onDataChanged: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const STAGE_LABELS: Record<ImportJobStage, string> = {
  queued: 'في الانتظار',
  scraping: 'استخراج البيانات من المقال',
  downloading: 'تحميل الصور وحفظها محلياً',
  saving: 'حفظ الألبوم في المنصة',
  completed: 'مكتمل',
  failed: 'فشل',
};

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

const RemotePreviewImg: React.FC<{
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

export const AdminImportTab: React.FC<AdminImportTabProps> = ({
  categories,
  availablePeople,
  onOpenAlbumBySlug,
  onDataChanged,
  onNotify,
}) => {
  const [sources, setSources] = useState<ImportSourceOption[]>([
    {
      id: 'fngml.com',
      name: 'fngml.com',
      referer: 'https://fngml.com/',
      description:
        'استخراج العنوان والوصف والتصنيف والتاريخ والوسوم وكامل صور المقال بالدقة الأصلية (data-full-url) من fngml.com وحفظها محلياً كألبوم',
    },
  ]);
  const [selectedSource, setSelectedSource] = useState('fngml.com');

  // Import mode & defaults
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [defaultCategory, setDefaultCategory] = useState<string>('__auto__');
  const [mapCategoryToPeople, setMapCategoryToPeople] = useState<boolean>(true);
  const [useOriginalDate, setUseOriginalDate] = useState<boolean>(true);
  const [featured, setFeatured] = useState<boolean>(false);

  // Single URL state
  const [pageUrl, setPageUrl] = useState('');
  const [showAdvancedInput, setShowAdvancedInput] = useState(false);
  const [pastedHtml, setPastedHtml] = useState('');
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);

  // Editable preview fields
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategories, setEditCategories] = useState<string[]>([]);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [editPublishedAt, setEditPublishedAt] = useState('');
  const [editPeople, setEditPeople] = useState<string[]>([]);
  const [newPersonInput, setNewPersonInput] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [editImages, setEditImages] = useState<ImportedArticleImage[]>([]);
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [newImageUrlInput, setNewImageUrlInput] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [submittingJob, setSubmittingJob] = useState(false);

  // Batch mode state
  const [batchText, setBatchText] = useState('');
  const [batchPeopleText, setBatchPeopleText] = useState('');
  const [batchTagsText, setBatchTagsText] = useState('');
  const [archiveUrl, setArchiveUrl] = useState('');
  const [archiveMaxPages, setArchiveMaxPages] = useState(1);
  const [discoveringLinks, setDiscoveringLinks] = useState(false);
  const [discoveredLinks, setDiscoveredLinks] = useState<DiscoveredArchiveLink[]>([]);
  const [discoveredSelected, setDiscoveredSelected] = useState<Set<string>>(new Set());
  const [discoveredNextPage, setDiscoveredNextPage] = useState<string | undefined>(undefined);
  const [checkingBatch, setCheckingBatch] = useState(false);
  const [batchChecks, setBatchChecks] = useState<
    { url: string; duplicate: ImportDuplicateReport }[]
  >([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [batchPreviewItems, setBatchPreviewItems] = useState<BatchPreviewItem[]>([]);
  const [fetchingBatchPreviews, setFetchingBatchPreviews] = useState(false);
  const [submittingPreviewAll, setSubmittingPreviewAll] = useState(false);
  const batchFetchAbortRef = useRef<boolean>(false);

  // Jobs list & polling
  const [jobs, setJobs] = useState<ImportJobRecord[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const prevCompletedIdsRef = useRef<Set<string>>(new Set());

  const loadInitial = useCallback(async () => {
    try {
      const [srcRes, jobsRes] = await Promise.all([
        adminApi.importer.sources(),
        adminApi.importer.listJobs(100),
      ]);
      if (srcRes.sources.length > 0) {
        setSources(srcRes.sources);
        setSelectedSource((prev) =>
          srcRes.sources.some((s) => s.id === prev) ? prev : srcRes.sources[0].id
        );
      }
      setJobs(jobsRes.jobs);
      prevCompletedIdsRef.current = new Set(
        jobsRes.jobs.filter((j) => j.status === 'completed').map((j) => j.id)
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر تحميل بيانات الاستيراد');
    } finally {
      setLoadingJobs(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const hasActiveJobs = useMemo(
    () => jobs.some((j) => j.status === 'queued' || j.status === 'running'),
    [jobs]
  );

  // Poll job statuses every 1.2s while any job is active
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await adminApi.importer.listJobs(100);
        setJobs(res.jobs);

        let newlyCompleted = false;
        for (const j of res.jobs) {
          if (j.status === 'completed' && !prevCompletedIdsRef.current.has(j.id)) {
            prevCompletedIdsRef.current.add(j.id);
            newlyCompleted = true;
            onNotify(`تم استيراد الألبوم بنجاح (${j.downloadedImages} صورة): ${j.title}`);
          }
        }
        if (newlyCompleted) {
          await onDataChanged();
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1200);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, onDataChanged, onNotify]);

  const handleFetchPreview = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!pageUrl.trim() && !pastedHtml.trim()) {
      onNotify('أدخل رابط مقال الصور من المصدر أو الصق كود HTML أولاً');
      return;
    }
    setFetchingPreview(true);
    setAllowDuplicate(false);
    try {
      const res = await adminApi.importer.preview({
        source: selectedSource,
        url: pageUrl.trim(),
        html: pastedHtml.trim() || undefined,
      });
      const p = res.preview;
      setPreview(p);
      setEditTitle(p.title);
      setEditDescription(p.description);
      const initialCats =
        defaultCategory !== '__auto__'
          ? [defaultCategory]
          : p.suggestedCategories && p.suggestedCategories.length > 0
            ? p.suggestedCategories
            : p.categories.length > 0
              ? p.categories
              : [p.suggestedCategory || 'عام'];
      setEditCategories(initialCats);
      setNewCategoryInput('');
      setEditPublishedAt(
        useOriginalDate && p.publishedAt
          ? p.publishedAt
          : new Date().toISOString().slice(0, 10)
      );

      // Populate people from existing matches + optionally extracted entry-category
      const initialPeople: string[] = [...p.suggestedPeople];
      if (mapCategoryToPeople) {
        for (const c of p.categories) {
          if (
            c.trim() &&
            !initialPeople.some((x) => normalizeArabicText(x) === normalizeArabicText(c))
          ) {
            initialPeople.push(c.trim());
          }
        }
      }
      setEditPeople(initialPeople);
      setNewPersonInput('');
      setEditTags(p.tags);
      setNewTagInput('');
      setEditImages(p.images);
      setEditCoverUrl(p.ogImage || p.images[0]?.url || '');
      setNewImageUrlInput('');

      if (p.duplicate.isDuplicate) {
        onNotify('تحذير: تم اكتشاف استيراد مكرر لهذا الألبوم!');
      } else if (p.images.length === 0) {
        onNotify('تم جلب البيانات لكن لم يُعثر على صور داخل المقال — يمكنك إضافتها يدوياً.');
      } else {
        onNotify(`تم استخراج ${p.images.length} صورة بنجاح — راجع البيانات ثم اضغط استيراد`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر جلب بيانات المقال');
    } finally {
      setFetchingPreview(false);
    }
  };

  const handleAddCategories = (rawValue?: string) => {
    const src = rawValue ?? newCategoryInput;
    const parts = src
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...editCategories];
    for (const c of parts) {
      if (!next.some((existing) => normalizeArabicText(existing) === normalizeArabicText(c))) {
        next.push(c);
      }
    }
    setEditCategories(next);
    if (rawValue === undefined) setNewCategoryInput('');
  };

  const handleAddPeople = (rawValue?: string) => {
    const src = rawValue ?? newPersonInput;
    const parts = src
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...editPeople];
    for (const p of parts) {
      if (!next.some((existing) => normalizeArabicText(existing) === normalizeArabicText(p))) {
        next.push(p);
      }
    }
    setEditPeople(next);
    if (rawValue === undefined) setNewPersonInput('');
  };

  const handleAddTags = () => {
    const parts = newTagInput
      .split(/[,،]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...editTags];
    for (const p of parts) {
      if (!next.some((t) => normalizeArabicText(t) === normalizeArabicText(p))) {
        next.push(p);
      }
    }
    setEditTags(next);
    setNewTagInput('');
  };

  const handleAddImageUrl = () => {
    const url = newImageUrlInput.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      onNotify('الرجاء إدخال رابط صورة صالح يبدأ بـ http:// أو https://');
      return;
    }
    if (!editImages.some((img) => img.url === url)) {
      const next = [...editImages, { url, isFullRes: true }];
      setEditImages(next);
      if (!editCoverUrl) setEditCoverUrl(url);
    }
    setNewImageUrlInput('');
  };

  const handleRemoveImage = (idx: number) => {
    const removed = editImages[idx];
    const next = editImages.filter((_, i) => i !== idx);
    setEditImages(next);
    if (removed && editCoverUrl === removed.url) {
      setEditCoverUrl(preview?.ogImage || next[0]?.url || '');
    }
  };

  const handleUpdateImageCaption = (idx: number, caption: string) => {
    setEditImages((prev) =>
      prev.map((img, i) => (i === idx ? { ...img, caption } : img))
    );
  };

  const handleStartSingleImport = async () => {
    if (!editTitle.trim()) {
      onNotify('الرجاء إدخال عنوان الألبوم (entry-title)');
      return;
    }
    if (editImages.length === 0) {
      onNotify('يجب وجود صورة واحدة على الأقل للاستيراد');
      return;
    }
    if (preview?.duplicate.isDuplicate && !allowDuplicate) {
      onNotify('هذا الألبوم مكرر — فعّل خيار السماح بالاستيراد المكرر إذا كنت متأكداً.');
      return;
    }

    setSubmittingJob(true);
    try {
      const res = await adminApi.importer.startJob({
        source: selectedSource,
        url: preview?.sourceUrl || pageUrl.trim(),
        html: pastedHtml.trim() || undefined,
        title: editTitle.trim(),
        description: editDescription.trim(),
        publishedAt: editPublishedAt.trim() || undefined,
        useOriginalDate,
        category: editCategories[0] || 'عام',
        categories: editCategories.length > 0 ? editCategories : ['عام'],
        people: editPeople,
        tags: editTags,
        coverImageUrl: editCoverUrl || editImages[0]?.url,
        images: editImages,
        featured,
        allowDuplicate,
      });
      setJobs((prev) => [res.job, ...prev]);
      setPreview(null);
      setPageUrl('');
      setPastedHtml('');
      setEditImages([]);
      setEditPeople([]);
      setEditTags([]);
      setAllowDuplicate(false);
      onNotify(`بدأت عملية تحميل ${editImages.length} صورة وحفظ الألبوم في الخلفية`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر بدء عملية الاستيراد');
    } finally {
      setSubmittingJob(false);
    }
  };

  const parsedBatchUrls = useMemo(() => {
    const matches = batchText.match(/https?:\/\/[^\s"'<>،,)\]]+/gi) || [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of matches) {
      const cleaned = raw.replace(/[.;:]+$/, '').trim();
      if (!cleaned) continue;
      const key = cleaned.replace(/\/+$/, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
    return out;
  }, [batchText]);

  const handleDiscoverArchiveLinks = async (targetUrl?: string) => {
    const urlToScan = (targetUrl ?? archiveUrl).trim();
    if (!urlToScan || !/^https?:\/\//i.test(urlToScan)) {
      onNotify('أدخل رابط صفحة تصنيف أو أرشيف من fngml.com أولاً');
      return;
    }
    setDiscoveringLinks(true);
    try {
      const res = await adminApi.importer.discoverLinks({
        source: selectedSource,
        url: urlToScan,
        maxPages: targetUrl ? 1 : archiveMaxPages,
      });
      setDiscoveredLinks((prev) => {
        if (!targetUrl) return res.links;
        const existing = new Set(prev.map((l) => l.url.toLowerCase()));
        return [...prev, ...res.links.filter((l) => !existing.has(l.url.toLowerCase()))];
      });
      setDiscoveredSelected((prev) => {
        const next = targetUrl ? new Set(prev) : new Set<string>();
        for (const item of res.links) {
          if (!item.duplicate.isDuplicate) next.add(item.url);
        }
        return next;
      });
      setDiscoveredNextPage(res.nextPageUrl);
      const newCount = res.links.filter((l) => !l.duplicate.isDuplicate).length;
      onNotify(
        res.links.length > 0
          ? `تم استخراج ${res.links.length} رابط (${newCount} جديد) من ${res.pagesScanned} صفحة`
          : 'لم يُعثر على روابط مقالات في هذه الصفحة'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر استخراج الروابط من الصفحة');
    } finally {
      setDiscoveringLinks(false);
    }
  };

  const handleAppendSelectedDiscovered = () => {
    const chosen = discoveredLinks
      .filter((l) => discoveredSelected.has(l.url))
      .map((l) => l.url);
    if (chosen.length === 0) {
      onNotify('حدد رابطاً واحداً على الأقل لإضافته للقائمة');
      return;
    }
    const merged = Array.from(new Set([...parsedBatchUrls, ...chosen]));
    setBatchText(merged.join('\n'));
    setBatchChecks([]);
    onNotify(`تمت إضافة ${chosen.length} رابط إلى قائمة الاستيراد المتعدد`);
  };

  const handleRemoveDuplicateUrlsFromBatch = () => {
    if (batchChecks.length === 0) return;
    const dupSet = new Set(
      batchChecks.filter((c) => c.duplicate.isDuplicate).map((c) => c.url)
    );
    const remaining = parsedBatchUrls.filter((u) => !dupSet.has(u));
    setBatchText(remaining.join('\n'));
    setBatchChecks((prev) => prev.filter((c) => !c.duplicate.isDuplicate));
    onNotify(`تمت إزالة ${dupSet.size} رابط مكرر من القائمة`);
  };

  const toggleBatchSharedPerson = (name: string) => {
    const list = batchPeopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.some((x) => normalizeArabicText(x) === normalizeArabicText(name))) {
      setBatchPeopleText(
        list.filter((x) => normalizeArabicText(x) !== normalizeArabicText(name)).join('، ')
      );
    } else {
      setBatchPeopleText([...list, name].join('، '));
    }
  };

  const handleCheckBatchDuplicates = async () => {
    if (parsedBatchUrls.length === 0) {
      onNotify('أدخل رابطاً واحداً على الأقل يبدأ بـ http:// أو https://');
      return;
    }
    setCheckingBatch(true);
    try {
      const res = await adminApi.importer.checkDuplicates(parsedBatchUrls);
      setBatchChecks(res.results);
      onNotify(
        res.duplicateCount > 0
          ? `تم فحص ${res.total} رابط — وُجد ${res.duplicateCount} رابط مكرر`
          : `تم فحص ${res.total} رابط — جميعها جديدة بدون تكرار`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر فحص التكرارات');
    } finally {
      setCheckingBatch(false);
    }
  };

  const handleStartBatchImport = async () => {
    if (parsedBatchUrls.length === 0) {
      onNotify('أدخل روابط صالحة أولاً');
      return;
    }
    const batchPeople = batchPeopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const batchTags = batchTagsText
      .split(/[,،\n]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);

    setSubmittingBatch(true);
    try {
      const res = await adminApi.importer.startBatchJobs({
        source: selectedSource,
        urls: parsedBatchUrls,
        skipDuplicates,
        defaultCategory,
        mapCategoryToPeople,
        useOriginalDate,
        featured,
        people: batchPeople.length > 0 ? batchPeople : undefined,
        tags: batchTags.length > 0 ? batchTags : undefined,
      });
      if (res.queued.length > 0) {
        setJobs((prev) => [...res.queued, ...prev]);
      }
      const msgParts = [`تمت جدولة ${res.queued.length} مقال للاستيراد`];
      if (res.skippedDuplicates.length > 0) {
        msgParts.push(`وتم تخطي ${res.skippedDuplicates.length} مكرر`);
      }
      if (res.errors.length > 0) {
        msgParts.push(`مع ${res.errors.length} أخطاء`);
      }
      onNotify(msgParts.join(' '));
      if (res.queued.length > 0) {
        setBatchText('');
        setBatchChecks([]);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر بدء الاستيراد المتعدد');
    } finally {
      setSubmittingBatch(false);
    }
  };

  const buildBatchPreviewEntry = useCallback(
    (
      id: string,
      url: string,
      p: ImportPreviewResult,
      sharedPeople: string[],
      sharedTags: string[],
      expandByDefault: boolean
    ): BatchPreviewItem => {
      const initialPeople: string[] = [...sharedPeople];
      const pushUnique = (arr: string[], val: string) => {
        const clean = val.trim();
        if (!clean) return;
        if (!arr.some((x) => normalizeArabicText(x) === normalizeArabicText(clean))) {
          arr.push(clean);
        }
      };
      for (const sp of p.suggestedPeople) pushUnique(initialPeople, sp);
      if (mapCategoryToPeople) {
        for (const c of p.categories) pushUnique(initialPeople, c);
      }

      const initialTags: string[] = [...sharedTags];
      for (const t of p.tags) pushUnique(initialTags, t);

      const initialCats =
        defaultCategory !== '__auto__'
          ? [defaultCategory]
          : p.suggestedCategories && p.suggestedCategories.length > 0
            ? p.suggestedCategories
            : p.categories.length > 0
              ? p.categories
              : [p.suggestedCategory || 'عام'];

      return {
        id,
        url: p.sourceUrl || url,
        source: selectedSource,
        status: 'ready',
        expanded: expandByDefault,
        preview: p,
        title: p.title,
        description: p.description,
        categories: initialCats,
        publishedAt:
          useOriginalDate && p.publishedAt
            ? p.publishedAt
            : new Date().toISOString().slice(0, 10),
        people: initialPeople,
        tags: initialTags,
        images: p.images,
        coverUrl: p.ogImage || p.images[0]?.url || '',
        featured,
        allowDuplicate: false,
      };
    },
    [selectedSource, defaultCategory, mapCategoryToPeople, useOriginalDate, featured]
  );

  const handleFetchBatchPreviews = async () => {
    if (parsedBatchUrls.length === 0) {
      onNotify('أدخل رابطاً واحداً على الأقل لمعاينته');
      return;
    }

    const sharedPeople = batchPeopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sharedTags = batchTagsText
      .split(/[,،\n]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);

    const urlsToPreview = parsedBatchUrls.slice(0, 200);
    const initialItems: BatchPreviewItem[] = urlsToPreview.map((url, idx) => ({
      id: `bp-${Date.now()}-${idx}`,
      url,
      source: selectedSource,
      status: 'loading',
      expanded: false,
      title: '',
      description: '',
      categories: [],
      publishedAt: '',
      people: [],
      tags: [],
      images: [],
      coverUrl: '',
      featured,
      allowDuplicate: false,
    }));

    batchFetchAbortRef.current = false;
    setBatchPreviewItems(initialItems);
    setFetchingBatchPreviews(true);

    let cursor = 0;
    let okCount = 0;
    let errCount = 0;
    const CONCURRENCY = 3;

    const worker = async () => {
      while (!batchFetchAbortRef.current) {
        const idx = cursor;
        cursor += 1;
        if (idx >= initialItems.length) break;

        const target = initialItems[idx];
        try {
          const res = await adminApi.importer.preview({
            source: selectedSource,
            url: target.url,
          });
          if (batchFetchAbortRef.current) break;
          okCount += 1;
          const built = buildBatchPreviewEntry(
            target.id,
            target.url,
            res.preview,
            sharedPeople,
            sharedTags,
            idx === 0 && initialItems.length <= 3
          );
          setBatchPreviewItems((prev) => prev.map((it) => (it.id === target.id ? built : it)));
        } catch (err) {
          if (batchFetchAbortRef.current) break;
          errCount += 1;
          const msg = err instanceof Error ? err.message : 'تعذّر جلب بيانات المقال';
          setBatchPreviewItems((prev) =>
            prev.map((it) =>
              it.id === target.id ? { ...it, status: 'error', error: msg } : it
            )
          );
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, initialItems.length) }, () => worker())
    );

    if (batchFetchAbortRef.current) {
      setBatchPreviewItems((prev) => prev.filter((it) => it.status !== 'loading'));
      onNotify(`تم إيقاف الجلب بعد معاينة ${okCount} مقال`);
    } else {
      onNotify(
        errCount > 0
          ? `تمت معاينة ${okCount} مقال (${errCount} فشل) — يمكنك تعديل أو حذف أي مقال ثم الضغط على رفع الكل`
          : `تمت معاينة جميع الروابط (${okCount}) بنجاح — راجعها ثم اضغط رفع الكل`
      );
    }
    setFetchingBatchPreviews(false);
  };

  const handleRetryBatchPreviewItem = async (id: string) => {
    const target = batchPreviewItems.find((x) => x.id === id);
    if (!target) return;
    const sharedPeople = batchPeopleText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sharedTags = batchTagsText
      .split(/[,،\n]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);

    setBatchPreviewItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, status: 'loading', error: undefined } : it))
    );
    try {
      const res = await adminApi.importer.preview({
        source: target.source,
        url: target.url,
      });
      const built = buildBatchPreviewEntry(id, target.url, res.preview, sharedPeople, sharedTags, false);
      setBatchPreviewItems((prev) => prev.map((it) => (it.id === id ? built : it)));
    } catch (err) {
      setBatchPreviewItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                status: 'error',
                error: err instanceof Error ? err.message : 'تعذّر جلب بيانات المقال',
              }
            : it
        )
      );
    }
  };

  const handlePatchBatchPreviewItem = (id: string, patch: Partial<BatchPreviewItem>) => {
    setBatchPreviewItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveBatchPreviewItem = (id: string) => {
    setBatchPreviewItems((prev) => prev.filter((it) => it.id !== id));
  };

  const isBatchPreviewUploadable = (it: BatchPreviewItem): boolean =>
    it.status === 'ready' &&
    Boolean(it.title.trim()) &&
    it.images.length > 0 &&
    (!it.preview?.duplicate.isDuplicate || it.allowDuplicate);

  const batchPreviewStats = useMemo(() => {
    let loading = 0;
    let readyToUpload = 0;
    let duplicates = 0;
    let failedOrEmpty = 0;
    for (const it of batchPreviewItems) {
      if (it.status === 'loading') loading += 1;
      else if (it.status === 'error' || it.images.length === 0) failedOrEmpty += 1;
      else if (it.preview?.duplicate.isDuplicate && !it.allowDuplicate) duplicates += 1;
      else if (it.title.trim()) readyToUpload += 1;
    }
    return {
      total: batchPreviewItems.length,
      loading,
      readyToUpload,
      duplicates,
      failedOrEmpty,
    };
  }, [batchPreviewItems]);

  const toBatchSubmitPayload = (it: BatchPreviewItem) => ({
    source: it.source,
    url: it.url,
    title: it.title.trim(),
    description: it.description.trim(),
    publishedAt: it.publishedAt.trim() || undefined,
    useOriginalDate,
    category: it.categories[0] || 'عام',
    categories: it.categories.length > 0 ? it.categories : ['عام'],
    people: it.people,
    tags: it.tags,
    coverImageUrl: it.coverUrl || it.images[0]?.url,
    images: it.images,
    featured: it.featured,
    allowDuplicate: it.allowDuplicate,
  });

  const handleUploadSinglePreviewCard = async (id: string) => {
    const target = batchPreviewItems.find((x) => x.id === id);
    if (!target || !isBatchPreviewUploadable(target)) return;
    try {
      const res = await adminApi.importer.startJob(toBatchSubmitPayload(target));
      setJobs((prev) => [res.job, ...prev]);
      setBatchPreviewItems((prev) => prev.filter((x) => x.id !== id));
      onNotify(`تمت جدولة رفع الألبوم: ${target.title}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر بدء رفع الألبوم');
    }
  };

  const handleUploadAllPreviewed = async () => {
    const uploadable = batchPreviewItems.filter(isBatchPreviewUploadable);
    if (uploadable.length === 0) {
      onNotify('لا توجد مقالات جاهزة للرفع حالياً');
      return;
    }
    setSubmittingPreviewAll(true);
    try {
      const res = await adminApi.importer.startBatchItems(uploadable.map(toBatchSubmitPayload));
      if (res.queued.length > 0) {
        setJobs((prev) => [...res.queued, ...prev]);
      }
      const queuedUrlSet = new Set(res.queued.map((j) => j.sourceUrl.toLowerCase()));
      setBatchPreviewItems((prev) =>
        prev.filter((it) => !queuedUrlSet.has(it.url.toLowerCase()))
      );

      const parts = [`تمت جدولة رفع ${res.queued.length} ألبوم بنجاح`];
      if (res.skippedDuplicates.length > 0) {
        parts.push(`وتم تخطي ${res.skippedDuplicates.length} مكرر`);
      }
      if (res.errors.length > 0) {
        parts.push(`مع ${res.errors.length} أخطاء`);
      }
      onNotify(parts.join(' '));

      if (res.queued.length === batchPreviewItems.length) {
        setBatchText('');
        setBatchChecks([]);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر رفع الألبومات المحددة');
    } finally {
      setSubmittingPreviewAll(false);
    }
  };

  const handleRetryJob = async (id: string) => {
    try {
      const res = await adminApi.importer.retryJob(id);
      setJobs((prev) => prev.map((j) => (j.id === id ? res.job : j)));
      onNotify('تمت إعادة جدولة المهمة في قائمة الاستيراد');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر إعادة المحاولة');
    }
  };

  const handleClearFinishedJobs = async () => {
    try {
      const res = await adminApi.importer.clearFinishedJobs();
      setJobs((prev) => prev.filter((j) => j.status === 'queued' || j.status === 'running'));
      onNotify(`تم مسح ${res.removed} سجل منتهٍ`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر مسح السجلات');
    }
  };

  const handleDeleteJob = async (id: string) => {
    try {
      await adminApi.importer.deleteJob(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذّر حذف السجل');
    }
  };

  const queueStats = useMemo(() => {
    let running = 0;
    let queued = 0;
    let completed = 0;
    let failed = 0;
    for (const j of jobs) {
      if (j.status === 'running') running += 1;
      else if (j.status === 'queued') queued += 1;
      else if (j.status === 'completed') completed += 1;
      else if (j.status === 'failed') failed += 1;
    }
    return { running, queued, completed, failed };
  }, [jobs]);

  const activeSourceObj = sources.find((s) => s.id === selectedSource) || sources[0];
  const fullResCount = editImages.filter((i) => i.isFullRes).length;

  return (
    <div className="space-y-6">
      {/* Main Importer Card */}
      <div
        className="space-y-5 rounded-2xl border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <CloudArrowDown size={22} weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-extrabold sm:text-lg">
                استيراد ألبوم صور من مقال خارجي
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeSourceObj?.description}
              </p>
            </div>
          </div>

          {/* Single vs Batch Mode Switch */}
          <div
            className="flex items-center gap-1 rounded-full border p-1 text-xs font-bold"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setMode('single')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors"
              style={
                mode === 'single'
                  ? { backgroundColor: 'var(--accent)', color: '#ffffff' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <LinkSimple size={14} weight="bold" />
              <span>رابط واحد (معاينة)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('batch')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors"
              style={
                mode === 'batch'
                  ? { backgroundColor: 'var(--accent)', color: '#ffffff' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <ListBullets size={14} weight="bold" />
              <span>استيراد متعدد (روابط متعددة)</span>
            </button>
          </div>
        </div>

        {/* Source + Default Mapping Controls */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="img-imp-source" className="mb-1.5 block text-xs font-bold">
              المصدر (Source)
            </label>
            <select
              id="img-imp-source"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
              className="h-10 w-full rounded-xl border px-3 text-sm font-semibold outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="img-imp-defcat" className="mb-1.5 block text-xs font-bold">
              التصنيف الافتراضي للألبوم
            </label>
            <select
              id="img-imp-defcat"
              value={defaultCategory}
              onChange={(e) => setDefaultCategory(e.target.value)}
              className="h-10 w-full rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <option value="__auto__">تلقائي من المقال (entry-category)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-end gap-x-4 gap-y-2 pb-1.5 sm:col-span-5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={mapCategoryToPeople}
                onChange={(e) => setMapCategoryToPeople(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>إضافة تصنيف المقال كشخصية/موديل</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={useOriginalDate}
                onChange={(e) => setUseOriginalDate(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>تاريخ المقال الأصلي</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <Star size={14} weight="fill" className="text-amber-500" />
              <span>مميز</span>
            </label>
          </div>
        </div>

        {/* SINGLE URL MODE */}
        {mode === 'single' && (
          <div className="space-y-4">
            <form onSubmit={handleFetchPreview} className="space-y-3">
              <div>
                <label htmlFor="img-imp-url" className="mb-1.5 block text-xs font-bold">
                  رابط مقال الصور من {selectedSource}
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="img-imp-url"
                    type="url"
                    dir="ltr"
                    value={pageUrl}
                    onChange={(e) => setPageUrl(e.target.value)}
                    placeholder="https://fngml.com/..."
                    className="h-10 min-w-[240px] flex-1 rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={fetchingPreview}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50 sm:text-sm"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <MagnifyingGlass size={16} weight="bold" />
                    <span>{fetchingPreview ? 'جاري الجلب والفحص...' : 'جلب البيانات ومعاينة'}</span>
                  </button>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedInput((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Code size={14} weight="bold" />
                  <span>
                    {showAdvancedInput
                      ? 'إخفاء الخيارات المتقدمة (لصق كود HTML)'
                      : 'خيارات متقدمة (في حال حجب المصدر: لصق كود HTML للمقال أو <article>)'}
                  </span>
                </button>
                {showAdvancedInput && (
                  <div
                    className="mt-2.5 rounded-xl border p-3.5"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <label htmlFor="img-imp-html" className="mb-1 block text-xs font-bold">
                      الصق كود HTML للصفحة أو عنصر {'<article id="post-...">'} (اختياري)
                    </label>
                    <textarea
                      id="img-imp-html"
                      dir="ltr"
                      rows={5}
                      value={pastedHtml}
                      onChange={(e) => setPastedHtml(e.target.value)}
                      placeholder='<article id="post-1103"> ... <h1 class="entry-title">...</h1> ... <figure class="wp-block-gallery">...</figure> </article>'
                      className="w-full rounded-xl border p-2.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                  </div>
                )}
              </div>
            </form>

            {/* Preview & Duplicate Flag Panel */}
            {preview && (
              <div
                className="space-y-5 rounded-2xl border p-4 sm:p-5"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                {/* Duplicate Warning Banner */}
                {preview.duplicate.isDuplicate && (
                  <div
                    role="alert"
                    className="space-y-3 rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-4"
                  >
                    <div className="flex items-start gap-2.5">
                      <Warning
                        size={22}
                        weight="fill"
                        className="mt-0.5 shrink-0 text-amber-500"
                      />
                      <div className="space-y-1">
                        <h3 className="text-sm font-extrabold text-amber-700 dark:text-amber-300">
                          تنبيه: استيراد مكرر محتمل (Duplicate Import Flagged)
                        </h3>
                        <p className="text-xs text-amber-800/90 dark:text-amber-200/90">
                          سبب التطابق:{' '}
                          {preview.duplicate.reasons
                            .map((r) => DUPLICATE_REASON_LABELS[r] || r)
                            .join(' • ')}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {preview.duplicate.matches.map((m, idx) => (
                        <div
                          key={`${m.albumId || m.jobId || idx}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 p-2.5"
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {m.coverImage && (
                              <img
                                src={resolveAssetUrl(m.coverImage)}
                                alt=""
                                className="h-11 w-14 shrink-0 rounded-lg object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold">{m.title}</p>
                              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {m.matchedBy.map((r) => DUPLICATE_REASON_LABELS[r]).join(' + ')}
                                {typeof m.photoCount === 'number' ? ` • ${m.photoCount} صورة` : ''}
                              </p>
                            </div>
                          </div>
                          {m.slug && (
                            <button
                              type="button"
                              onClick={() => onOpenAlbumBySlug(m.slug!)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-amber-500/20 px-3 text-xs font-bold text-amber-700 hover:bg-amber-500/30 dark:text-amber-300"
                            >
                              <Eye size={14} weight="bold" />
                              <span>عرض الموجود</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                      <input
                        type="checkbox"
                        checked={allowDuplicate}
                        onChange={(e) => setAllowDuplicate(e.target.checked)}
                        className="h-4 w-4 accent-amber-500"
                      />
                      <span>أؤكد رغبتي في الاستيراد رغم وجود نسخة مكررة</span>
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Cover Preview & Summary */}
                  <div className="space-y-3 lg:col-span-4">
                    <div
                      className="aspect-[4/5] w-full overflow-hidden rounded-2xl border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {editCoverUrl ? (
                        <RemotePreviewImg
                          url={editCoverUrl}
                          source={selectedSource}
                          alt={editTitle || 'غلاف الألبوم'}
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

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="prev-cover-url" className="text-[11px] font-bold">
                          صورة الغلاف (og:image)
                        </label>
                        {preview.ogImage && editCoverUrl !== preview.ogImage && (
                          <button
                            type="button"
                            onClick={() => setEditCoverUrl(preview.ogImage)}
                            className="cursor-pointer text-[11px] font-bold hover:underline"
                            style={{ color: 'var(--accent-text)' }}
                          >
                            استعادة og:image الأصلي
                          </button>
                        )}
                      </div>
                      <input
                        id="prev-cover-url"
                        type="url"
                        dir="ltr"
                        value={editCoverUrl}
                        onChange={(e) => setEditCoverUrl(e.target.value)}
                        placeholder="https://fngml.com/wp-content/uploads/..."
                        className="h-8 w-full rounded-lg border px-2.5 text-[11px] outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                    </div>

                    <div
                      className="space-y-1.5 rounded-xl border p-3 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <p className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                        تفاصيل الاستيراد التلقائي:
                      </p>
                      <p>
                        • عدد الصور المستخرجة:{' '}
                        <strong className="tabular-nums-ar">{editImages.length}</strong> صورة (
                        {fullResCount} بالدقة الأصلية{' '}
                        <code dir="ltr" className="text-[10px]">
                          data-full-url
                        </code>
                        )
                      </p>
                      <p>
                        • سيتم تحميل جميع الصور محلياً باستخدام Referer:{' '}
                        <code dir="ltr">{activeSourceObj?.referer}</code>
                      </p>
                      <p>• يتم اكتشاف أبعاد كل صورة تلقائياً وحفظها في مكتبة الموقع</p>
                      {preview.postId && (
                        <p>
                          • معرف المقال في WordPress:{' '}
                          <code dir="ltr">post-{preview.postId}</code>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Metadata Fields */}
                  <div className="space-y-3.5 lg:col-span-8">
                    <div>
                      <label htmlFor="prev-alb-title" className="mb-1 block text-xs font-bold">
                        عنوان الألبوم (entry-title) *
                      </label>
                      <input
                        id="prev-alb-title"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="h-10 w-full rounded-xl border px-3.5 text-sm font-bold outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="prev-alb-cat" className="block text-xs font-bold">
                          التصنيفات (entry-category — يدعم عدة تصنيفات)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {editCategories.map((c) => (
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
                              <button
                                type="button"
                                aria-label={`إزالة ${c}`}
                                onClick={() =>
                                  setEditCategories(editCategories.filter((x) => x !== c))
                                }
                                className="cursor-pointer"
                              >
                                <X size={11} weight="bold" />
                              </button>
                            </span>
                          ))}
                          {editCategories.length === 0 && (
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              أضف تصنيفاً واحداً أو أكثر
                            </span>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            id="prev-alb-cat"
                            type="text"
                            list="img-import-categories-list"
                            value={newCategoryInput}
                            onChange={(e) => setNewCategoryInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCategories();
                              }
                            }}
                            placeholder="أضف تصنيفاً أو عدة تصنيفات مفصولة بفاصلة..."
                            className="h-9 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          />
                          <datalist id="img-import-categories-list">
                            {Array.from(
                              new Set([
                                ...preview.categories,
                                ...categories.map((c) => c.name),
                              ])
                            ).map((name) => (
                              <option key={name} value={name} />
                            ))}
                          </datalist>
                          <button
                            type="button"
                            onClick={() => handleAddCategories()}
                            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-xs font-bold hover:border-[var(--accent)]"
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
                            new Set([...preview.categories, ...categories.map((c) => c.name)])
                          )
                            .filter(
                              (c) =>
                                !editCategories.some(
                                  (sel) => normalizeArabicText(sel) === normalizeArabicText(c)
                                )
                            )
                            .slice(0, 8)
                            .map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => handleAddCategories(c)}
                                className="cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors hover:border-[var(--accent)]"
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
                        <label
                          htmlFor="prev-alb-date"
                          className="mb-1 flex items-center gap-1 text-xs font-bold"
                        >
                          <CalendarBlank size={13} weight="bold" />
                          <span>تاريخ النشر (entry-date)</span>
                        </label>
                        <input
                          id="prev-alb-date"
                          type="date"
                          dir="ltr"
                          value={editPublishedAt}
                          onChange={(e) => setEditPublishedAt(e.target.value)}
                          className="h-10 w-full rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="prev-alb-desc" className="mb-1 block text-xs font-bold">
                        الوصف (entry-content)
                      </label>
                      <textarea
                        id="prev-alb-desc"
                        rows={3}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full rounded-xl border p-3 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                    </div>

                    {/* People / Models */}
                    <div className="space-y-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Users size={14} weight="duotone" style={{ color: 'var(--accent-text)' }} />
                        <span>الشخصيات / الموديلز</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {editPeople.map((person) => (
                          <span
                            key={person}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            <span>{person}</span>
                            <button
                              type="button"
                              aria-label={`إزالة ${person}`}
                              onClick={() =>
                                setEditPeople(editPeople.filter((x) => x !== person))
                              }
                              className="cursor-pointer"
                            >
                              <X size={11} weight="bold" />
                            </button>
                          </span>
                        ))}
                        {editPeople.length === 0 && (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            لم يتم إضافة شخصيات بعد — يمكنك الاختيار من الأسفل أو الكتابة هنا
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          list="img-import-people-list"
                          value={newPersonInput}
                          onChange={(e) => setNewPersonInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddPeople();
                            }
                          }}
                          placeholder="اكتب اسماً أو عدة أسماء مفصولة بفاصلة..."
                          className="h-9 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                        <datalist id="img-import-people-list">
                          {availablePeople.map((p) => (
                            <option key={p.id} value={p.name} />
                          ))}
                        </datalist>
                        <button
                          type="button"
                          onClick={() => handleAddPeople()}
                          className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <Plus size={13} weight="bold" />
                          <span>إضافة</span>
                        </button>
                      </div>

                      {/* Quick-add pills from extracted entry-category & existing people */}
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {preview.categories
                          .filter(
                            (c) =>
                              !editPeople.some(
                                (sel) => normalizeArabicText(sel) === normalizeArabicText(c)
                              )
                          )
                          .map((c) => (
                            <button
                              key={`cat-person-${c}`}
                              type="button"
                              onClick={() => handleAddPeople(c)}
                              className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors hover:border-[var(--accent)]"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border-strong)',
                                color: 'var(--accent-text)',
                              }}
                            >
                              + {c} (من المقال)
                            </button>
                          ))}
                        {availablePeople
                          .filter(
                            (p) =>
                              !editPeople.some(
                                (sel) => normalizeArabicText(sel) === normalizeArabicText(p.name)
                              ) &&
                              !preview.categories.some(
                                (c) => normalizeArabicText(c) === normalizeArabicText(p.name)
                              )
                          )
                          .slice(0, 10)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleAddPeople(p.name)}
                              className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors hover:border-[var(--accent)]"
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
                        {editTags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <span>#{t}</span>
                            <button
                              type="button"
                              onClick={() => setEditTags(editTags.filter((x) => x !== t))}
                              className="cursor-pointer"
                            >
                              <X size={11} weight="bold" />
                            </button>
                          </span>
                        ))}
                        {editTags.length === 0 && (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            لا توجد وسوم مستخرجة
                          </span>
                        )}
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
                          className="h-9 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleAddTags}
                          className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <Plus size={13} weight="bold" />
                          <span>إضافة</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Extracted Gallery Images Grid */}
                <div
                  className="space-y-3 rounded-2xl border p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-extrabold">
                      <Images
                        size={18}
                        weight="duotone"
                        style={{ color: 'var(--accent-text)' }}
                      />
                      <span>
                        صور المقال المستخرجة ({editImages.length})
                      </span>
                    </span>
                    {editImages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditImages([]);
                          setEditCoverUrl('');
                        }}
                        className="cursor-pointer text-xs font-bold text-rose-500 hover:underline"
                      >
                        إزالة كل الصور
                      </button>
                    )}
                  </div>

                  {editImages.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                      {editImages.map((img, idx) => {
                        const isCover = editCoverUrl === img.url;
                        return (
                          <div
                            key={`${img.url}-${idx}`}
                            className={`flex flex-col overflow-hidden rounded-xl border-2 ${
                              isCover ? 'border-[var(--accent)]' : 'border-transparent'
                            }`}
                            style={{
                              backgroundColor: 'var(--bg-surface-muted)',
                              borderColor: isCover ? 'var(--accent)' : 'var(--border-subtle)',
                            }}
                          >
                            <div className="group relative aspect-[4/5] w-full overflow-hidden">
                              <RemotePreviewImg
                                url={img.url}
                                source={selectedSource}
                                alt={img.caption || img.alt || `صورة ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute top-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums-ar">
                                {idx + 1}
                                {img.isFullRes ? ' • HD' : ''}
                              </span>
                              <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditCoverUrl(img.url)}
                                  className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                                  style={{
                                    backgroundColor: isCover
                                      ? 'var(--accent)'
                                      : 'rgba(0, 0, 0, 0.72)',
                                  }}
                                >
                                  {isCover && <Check size={10} weight="bold" />}
                                  <span>{isCover ? 'الغلاف' : 'تعيين غلاف'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImage(idx)}
                                  aria-label={`حذف صورة ${idx + 1}`}
                                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/75 text-white transition-colors hover:bg-rose-600"
                                >
                                  <X size={12} weight="bold" />
                                </button>
                              </div>
                            </div>
                            <div className="p-2">
                              <textarea
                                rows={2}
                                value={img.caption ?? ''}
                                onChange={(e) => handleUpdateImageCaption(idx, e.target.value)}
                                placeholder={`وصف/تعليق الصورة ${idx + 1} (اختياري)...`}
                                className="w-full resize-none rounded-lg border px-2 py-1.5 text-[11px] leading-relaxed outline-none focus:border-[var(--accent)]"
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
                      لم يُعثر على صور داخل المقال — يمكنك لصق روابط الصور يدوياً بالأسفل.
                    </p>
                  )}

                  <div className="flex gap-2 pt-1">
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
                      placeholder="https://fngml.com/wp-content/uploads/... (إضافة رابط صورة إضافية)"
                      className="h-9 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddImageUrl}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold hover:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <Plus size={13} weight="bold" />
                      <span>إضافة صورة</span>
                    </button>
                  </div>
                </div>

                {/* Action Footer */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-t pt-3.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div
                    className="max-w-md truncate text-xs"
                    dir="ltr"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {preview.sourceUrl || 'HTML مخصص'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="h-10 cursor-pointer rounded-xl border px-4 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      إلغاء المعاينة
                    </button>
                    <button
                      type="button"
                      onClick={handleStartSingleImport}
                      disabled={
                        submittingJob ||
                        editImages.length === 0 ||
                        (preview.duplicate.isDuplicate && !allowDuplicate)
                      }
                      className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50 sm:text-sm"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <CloudArrowDown size={17} weight="bold" />
                      <span>
                        {submittingJob
                          ? 'جاري الإضافة للقائمة...'
                          : `تحميل الصور وحفظ الألبوم (${editImages.length})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* BATCH URL MODE */}
        {mode === 'batch' && (
          <div className="space-y-5">
            {/* Archive / Category Page Link Extractor */}
            <div
              className="space-y-3 rounded-2xl border p-4"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-2">
                <GlobeHemisphereEast
                  size={18}
                  weight="duotone"
                  style={{ color: 'var(--accent-text)' }}
                />
                <div>
                  <h3 className="text-xs font-extrabold sm:text-sm">
                    استخراج تلقائي للروابط من صفحة تصنيف أو أرشيف ({selectedSource})
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    الصق رابط صفحة تصنيف مثل{' '}
                    <code dir="ltr">https://fngml.com/angie-khoury/</code> لجلب جميع روابط المقالات منها تلقائياً
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={archiveUrl}
                  onChange={(e) => setArchiveUrl(e.target.value)}
                  placeholder="https://fngml.com/angie-khoury/"
                  className="h-9 min-w-[220px] flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
                <select
                  value={archiveMaxPages}
                  onChange={(e) => setArchiveMaxPages(Number(e.target.value))}
                  aria-label="عدد الصفحات"
                  className="h-9 rounded-xl border px-2.5 text-xs font-bold outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <option value={1}>صفحة واحدة</option>
                  <option value={2}>صفحتان</option>
                  <option value={3}>3 صفحات</option>
                  <option value={5}>5 صفحات</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleDiscoverArchiveLinks()}
                  disabled={discoveringLinks}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <MagnifyingGlass size={14} weight="bold" />
                  <span>{discoveringLinks ? 'جاري الجلب...' : 'جلب روابط المقالات'}</span>
                </button>
              </div>

              {discoveredLinks.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold">
                      تم العثور على {discoveredLinks.length} مقال (المحدد: {discoveredSelected.size})
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setDiscoveredSelected(new Set(discoveredLinks.map((l) => l.url)))
                        }
                        className="cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        تحديد الكل
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDiscoveredSelected(
                            new Set(
                              discoveredLinks
                                .filter((l) => !l.duplicate.isDuplicate)
                                .map((l) => l.url)
                            )
                          )
                        }
                        className="cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        الجديدة فقط
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscoveredSelected(new Set())}
                        className="cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        إلغاء الكل
                      </button>
                      {discoveredNextPage && (
                        <button
                          type="button"
                          disabled={discoveringLinks}
                          onClick={() => void handleDiscoverArchiveLinks(discoveredNextPage)}
                          className="cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          + جلب الصفحة التالية
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {discoveredLinks.map((item) => {
                      const checked = discoveredSelected.has(item.url);
                      return (
                        <label
                          key={item.url}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: checked ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setDiscoveredSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.url)) next.delete(item.url);
                                  else next.add(item.url);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-bold">{item.title}</p>
                              <p
                                dir="ltr"
                                className="truncate font-mono text-[10px]"
                                style={{ color: 'var(--text-muted)', textAlign: 'right' }}
                              >
                                {item.url}
                              </p>
                            </div>
                          </div>
                          {item.duplicate.isDuplicate ? (
                            <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                              مكرر
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              جديد
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDiscoveredLinks([]);
                        setDiscoveredSelected(new Set());
                        setDiscoveredNextPage(undefined);
                      }}
                      className="h-8 cursor-pointer rounded-lg border px-3 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      إغلاق القائمة
                    </button>
                    <button
                      type="button"
                      onClick={handleAppendSelectedDiscovered}
                      disabled={discoveredSelected.size === 0}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-3.5 text-xs font-bold text-white disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Plus size={13} weight="bold" />
                      <span>إضافة المحدد ({discoveredSelected.size}) إلى قائمة الاستيراد</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Multiple URLs Textarea */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="img-imp-batch" className="text-xs font-bold">
                  روابط مقالات {selectedSource} (رابط في كل سطر أو مفصولة بمسافة/فاصلة — حتى 200 رابط)
                </label>
                {parsedBatchUrls.length > 0 && (
                  <span
                    className="tabular-nums-ar rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    تم التعرف على {parsedBatchUrls.length} رابط فريد
                  </span>
                )}
              </div>
              <textarea
                id="img-imp-batch"
                dir="ltr"
                rows={6}
                value={batchText}
                onChange={(e) => {
                  setBatchText(e.target.value);
                  setBatchChecks([]);
                }}
                placeholder={
                  'https://fngml.com/1103/\nhttps://fngml.com/1126/\nhttps://fngml.com/54309/'
                }
                className="w-full rounded-xl border p-3 font-mono text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            {/* Shared Batch People & Tags (Optional) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="batch-people" className="block text-xs font-bold">
                  شخصيات / موديلز إضافية لكل الدفعة (اختياري)
                </label>
                <input
                  id="batch-people"
                  type="text"
                  value={batchPeopleText}
                  onChange={(e) => setBatchPeopleText(e.target.value)}
                  placeholder="مثال: انجي خوري، ..."
                  className="h-9 w-full rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
                {availablePeople.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {availablePeople.slice(0, 8).map((p) => {
                      const active = batchPeopleText
                        .split(/[,،\n]+/)
                        .map((s) => normalizeArabicText(s))
                        .includes(normalizeArabicText(p.name));
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleBatchSharedPerson(p.name)}
                          className="cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-soft)'
                              : 'var(--bg-surface-muted)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                          }}
                        >
                          {active ? '✓ ' : '+ '}
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="batch-tags" className="mb-1.5 block text-xs font-bold">
                  وسوم إضافية لكل الدفعة (اختياري — مفصولة بفاصلة)
                </label>
                <input
                  id="batch-tags"
                  type="text"
                  value={batchTagsText}
                  onChange={(e) => setBatchTagsText(e.target.value)}
                  placeholder="مثال: صور، جلسة تصوير، ..."
                  className="h-9 w-full rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>تخطي الروابط المكررة تلقائياً</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                {batchText.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setBatchText('');
                      setBatchChecks([]);
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--bg-surface-muted)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <X size={14} weight="bold" />
                    <span>مسح</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCheckBatchDuplicates}
                  disabled={checkingBatch || parsedBatchUrls.length === 0}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <ListChecks size={15} weight="bold" />
                  <span>
                    {checkingBatch
                      ? 'جاري الفحص...'
                      : `فحص التكرارات (${parsedBatchUrls.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleFetchBatchPreviews()}
                  disabled={fetchingBatchPreviews || parsedBatchUrls.length === 0}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-xs font-bold text-white shadow-sm disabled:opacity-50 sm:text-sm"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <MagnifyingGlass size={16} weight="bold" />
                  <span>
                    {fetchingBatchPreviews
                      ? `جاري المعاينة (${batchPreviewStats.total - batchPreviewStats.loading} / ${batchPreviewStats.total})...`
                      : `جلب ومعاينة كل الروابط (${parsedBatchUrls.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleStartBatchImport}
                  disabled={submittingBatch || parsedBatchUrls.length === 0}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <CloudArrowDown size={15} weight="bold" />
                  <span>
                    {submittingBatch ? 'جاري الجدولة...' : 'استيراد مباشر بدون معاينة'}
                  </span>
                </button>
              </div>
            </div>

            {/* Interactive Per-Link Preview Cards (Edit, Delete, Upload All) */}
            {batchPreviewItems.length > 0 && (
              <div
                className="space-y-4 rounded-2xl border p-4 sm:p-5"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                {/* Top Batch Preview Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-display text-sm font-extrabold sm:text-base">
                      معاينة وتعديل الروابط قبل الرفع ({batchPreviewStats.total})
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-700 dark:text-emerald-400">
                        جاهز للرفع: {batchPreviewStats.readyToUpload}
                      </span>
                      {batchPreviewStats.loading > 0 && (
                        <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-sky-700 dark:text-sky-400">
                          جاري الجلب: {batchPreviewStats.loading}
                        </span>
                      )}
                      {batchPreviewStats.duplicates > 0 && (
                        <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-amber-700 dark:text-amber-300">
                          مكرر: {batchPreviewStats.duplicates}
                        </span>
                      )}
                      {batchPreviewStats.failedOrEmpty > 0 && (
                        <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-rose-600 dark:text-rose-400">
                          فشل / بدون صور: {batchPreviewStats.failedOrEmpty}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {fetchingBatchPreviews && (
                      <button
                        type="button"
                        onClick={() => {
                          batchFetchAbortRef.current = true;
                        }}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-600 dark:text-rose-400"
                      >
                        <X size={13} weight="bold" />
                        <span>إيقاف الجلب</span>
                      </button>
                    )}
                    {batchPreviewStats.duplicates > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchPreviewItems((prev) =>
                            prev.filter(
                              (it) => !it.preview?.duplicate.isDuplicate || it.allowDuplicate
                            )
                          )
                        }
                        className="h-9 cursor-pointer rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-bold text-amber-700 dark:text-amber-300"
                      >
                        حذف المكرر ({batchPreviewStats.duplicates})
                      </button>
                    )}
                    {batchPreviewStats.failedOrEmpty > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchPreviewItems((prev) =>
                            prev.filter(
                              (it) =>
                                it.status === 'loading' ||
                                (it.status === 'ready' && it.images.length > 0)
                            )
                          )
                        }
                        className="h-9 cursor-pointer rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-600 dark:text-rose-400"
                      >
                        حذف الفاشلة ({batchPreviewStats.failedOrEmpty})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const anyCollapsed = batchPreviewItems.some(
                          (it) => it.status === 'ready' && !it.expanded
                        );
                        setBatchPreviewItems((prev) =>
                          prev.map((it) =>
                            it.status === 'ready' ? { ...it, expanded: anyCollapsed } : it
                          )
                        );
                      }}
                      className="h-9 cursor-pointer rounded-xl border px-3 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {batchPreviewItems.some((it) => it.status === 'ready' && !it.expanded)
                        ? 'توسيع الكل'
                        : 'طي الكل'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        batchFetchAbortRef.current = true;
                        setBatchPreviewItems([]);
                      }}
                      className="h-9 cursor-pointer rounded-xl border px-3 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      إلغاء الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUploadAllPreviewed()}
                      disabled={
                        submittingPreviewAll ||
                        fetchingBatchPreviews ||
                        batchPreviewStats.readyToUpload === 0
                      }
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white shadow-sm disabled:opacity-50 sm:text-sm"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <CloudArrowDown size={16} weight="bold" />
                      <span>
                        {submittingPreviewAll
                          ? 'جاري الرفع...'
                          : `رفع الكل (${batchPreviewStats.readyToUpload} ألبوم)`}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Live Preview Fetch Progress Bar */}
                {fetchingBatchPreviews && batchPreviewStats.total > 0 && (
                  <div className="space-y-1">
                    <div
                      className="tabular-nums-ar flex items-center justify-between text-[11px] font-semibold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>جاري جلب بيانات الروابط...</span>
                      <span>
                        {batchPreviewStats.total - batchPreviewStats.loading} /{' '}
                        {batchPreviewStats.total}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            5,
                            Math.round(
                              ((batchPreviewStats.total - batchPreviewStats.loading) /
                                batchPreviewStats.total) *
                                100
                            )
                          )}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Per-Link Editable Preview Cards */}
                <div className="space-y-3">
                  {batchPreviewItems.map((item, idx) => (
                    <BatchPreviewCard
                      key={item.id}
                      item={item}
                      index={idx}
                      categories={categories}
                      availablePeople={availablePeople}
                      onChange={handlePatchBatchPreviewItem}
                      onRemove={handleRemoveBatchPreviewItem}
                      onRetry={(id) => void handleRetryBatchPreviewItem(id)}
                      onUploadSingle={(id) => void handleUploadSinglePreviewCard(id)}
                      onOpenAlbumBySlug={onOpenAlbumBySlug}
                      onNotify={onNotify}
                    />
                  ))}
                </div>

                {/* Bottom Upload All Footer */}
                {batchPreviewItems.length > 1 && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-t pt-3.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                      جاهز للرفع: {batchPreviewStats.readyToUpload} من أصل{' '}
                      {batchPreviewStats.total} مقال
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleUploadAllPreviewed()}
                      disabled={
                        submittingPreviewAll ||
                        fetchingBatchPreviews ||
                        batchPreviewStats.readyToUpload === 0
                      }
                      className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-6 text-xs font-extrabold text-white shadow-sm disabled:opacity-50 sm:text-sm"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <CloudArrowDown size={17} weight="bold" />
                      <span>
                        {submittingPreviewAll
                          ? 'جاري الجدولة والرفع...'
                          : `رفع الكل (${batchPreviewStats.readyToUpload} ألبوم)`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Batch Duplicate Results */}
            {batchChecks.length > 0 && (
              <div
                className="space-y-2.5 rounded-xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold">
                    نتائج فحص التكرارات: جديد (
                    {batchChecks.filter((c) => !c.duplicate.isDuplicate).length}) • مكرر (
                    {batchChecks.filter((c) => c.duplicate.isDuplicate).length})
                  </p>
                  {batchChecks.some((c) => c.duplicate.isDuplicate) && (
                    <button
                      type="button"
                      onClick={handleRemoveDuplicateUrlsFromBatch}
                      className="cursor-pointer rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                    >
                      إزالة المكرر من القائمة
                    </button>
                  )}
                </div>
                <div className="max-h-60 space-y-1.5 overflow-y-auto">
                  {batchChecks.map((item) => (
                    <div
                      key={item.url}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        item.duplicate.isDuplicate
                          ? 'border-amber-500/40 bg-amber-500/10'
                          : 'border-emerald-500/30 bg-emerald-500/10'
                      }`}
                    >
                      <span dir="ltr" className="max-w-md truncate font-mono text-[11px]">
                        {item.url}
                      </span>
                      {item.duplicate.isDuplicate ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <Warning size={13} weight="fill" />
                            <span>مكرر ({item.duplicate.matches[0]?.title || 'موجود'})</span>
                          </span>
                          {item.duplicate.matches[0]?.slug && (
                            <button
                              type="button"
                              onClick={() => onOpenAlbumBySlug(item.duplicate.matches[0].slug!)}
                              className="cursor-pointer text-[11px] font-bold hover:underline"
                              style={{ color: 'var(--accent-text)' }}
                            >
                              عرض
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle size={13} weight="fill" />
                          <span>جديد</span>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Import Queue & History */}
      <div
        className="space-y-4 rounded-2xl border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Images size={20} weight="duotone" style={{ color: 'var(--accent-text)' }} />
            <h2 className="font-display text-base font-extrabold">
              سجل وحالة عمليات الاستيراد ({jobs.length})
            </h2>
            {queueStats.running > 0 && (
              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-400">
                جاري: {queueStats.running}
              </span>
            )}
            {queueStats.queued > 0 && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                في الانتظار: {queueStats.queued}
              </span>
            )}
            {queueStats.completed > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                مكتمل: {queueStats.completed}
              </span>
            )}
            {queueStats.failed > 0 && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                فشل: {queueStats.failed}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(queueStats.completed > 0 || queueStats.failed > 0) && (
              <button
                type="button"
                onClick={() => void handleClearFinishedJobs()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold hover:text-rose-500"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Broom size={14} weight="bold" />
                <span>مسح السجل المنتهي</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadInitial()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <ArrowsClockwise
                size={14}
                weight="bold"
                className={hasActiveJobs ? 'animate-spin' : ''}
              />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {loadingJobs ? (
          <p className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            جاري تحميل سجل الاستيراد...
          </p>
        ) : jobs.length === 0 ? (
          <div
            className="rounded-xl border border-dashed py-10 text-center text-xs"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
          >
            لم يتم استيراد أي ألبوم بعد. أدخل رابط مقال من fngml.com أعلاه للبدء.
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => {
              const isRunning = job.status === 'running' || job.status === 'queued';
              const isDone = job.status === 'completed';
              const isFailed = job.status === 'failed';

              return (
                <div
                  key={job.id}
                  className="space-y-2.5 rounded-xl border p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {job.coverImage ? (
                        <RemotePreviewImg
                          url={job.coverImage}
                          source={job.sourceId}
                          alt=""
                          className="h-14 w-12 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-12 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <Images size={20} />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold">
                            {job.title || job.sourceUrl}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {job.sourceId}
                          </span>
                          {job.category && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-text)',
                              }}
                            >
                              {job.category}
                            </span>
                          )}
                          {job.isDuplicate && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                              <Warning size={11} weight="fill" />
                              <span>مكرر</span>
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isDone
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : isFailed
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                            }`}
                          >
                            {STAGE_LABELS[job.stage] || job.stage}
                          </span>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {job.totalImages > 0 && (
                            <span
                              className="tabular-nums-ar font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              الصور: {job.downloadedImages} / {job.totalImages}
                              {job.failedImages > 0 ? ` (فشل ${job.failedImages})` : ''}
                            </span>
                          )}
                          {job.people.length > 0 && (
                            <span>الشخصيات: {job.people.join('، ')}</span>
                          )}
                          {/^https?:\/\//i.test(job.sourceUrl) && (
                            <a
                              href={job.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              dir="ltr"
                              className="inline-flex max-w-xs items-center gap-1 truncate hover:underline"
                            >
                              <LinkSimple size={12} />
                              <span className="truncate">{job.sourceUrl}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isDone && job.albumSlug && (
                        <button
                          type="button"
                          onClick={() => onOpenAlbumBySlug(job.albumSlug!)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-3 text-xs font-bold text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <Eye size={14} weight="bold" />
                          <span>عرض الألبوم</span>
                        </button>
                      )}
                      {isFailed && /^https?:\/\//i.test(job.sourceUrl) && (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(job.id)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-bold hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <ArrowsClockwise size={13} weight="bold" />
                          <span>إعادة</span>
                        </button>
                      )}
                      {!isRunning && (
                        <button
                          type="button"
                          onClick={() => handleDeleteJob(job.id)}
                          aria-label="حذف السجل"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border hover:text-rose-500"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <Trash size={14} weight="bold" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Live Progress Bar */}
                  {isRunning && (
                    <div className="space-y-1">
                      <div
                        className="tabular-nums-ar flex items-center justify-between text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span>
                          {STAGE_LABELS[job.stage]}
                          {job.totalImages > 0
                            ? ` (${job.downloadedImages} / ${job.totalImages})`
                            : ''}
                        </span>
                        <span>{job.progress}%</span>
                      </div>
                      <div
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, job.progress)}%`,
                            backgroundColor: 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Error Message */}
                  {isFailed && job.errorMessage && (
                    <p className="rounded-lg bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {job.errorMessage}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
