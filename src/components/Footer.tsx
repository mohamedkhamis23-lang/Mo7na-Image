import React from 'react';
import { Images, ShieldCheck } from '@phosphor-icons/react';

interface FooterProps {
  siteName?: string;
  siteDescription?: string;
  categories: string[];
  onSelectCategory: (cat: string) => void;
  onResetHome: () => void;
  onOpenAdmin: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  siteName = 'مَعرِض',
  siteDescription = 'منصة عربية متخصصة في تصفح ألبومات الصور عالية الدقة، مع بحث فوري بالوسوم والتصنيفات وعارض ملء الشاشة سريع الاستجابة.',
  categories,
  onSelectCategory,
  onResetHome,
  onOpenAdmin,
}) => {
  return (
    <footer
      className="border-t py-10"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="max-w-sm space-y-3">
            <button
              type="button"
              onClick={onResetHome}
              className="flex cursor-pointer items-center gap-2.5"
            >
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Images size={20} weight="bold" />
              </span>
              <span className="font-display text-xl font-extrabold">{siteName}</span>
            </button>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {siteDescription}
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-sm font-extrabold">التصنيفات السريعة</h3>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-6 text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <p>© {new Date().getFullYear()} {siteName} — جميع الحقوق محفوظة.</p>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex cursor-pointer items-center gap-1.5 font-semibold transition-colors hover:text-[var(--accent-text)]"
          >
            <ShieldCheck size={15} weight="duotone" />
            <span>لوحة الإدارة</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
