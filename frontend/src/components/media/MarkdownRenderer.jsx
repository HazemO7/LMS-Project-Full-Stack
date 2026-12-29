/**
 * @file Safe GitHub-Flavored Markdown renderer with URL sanitization and `lms_media`-aware protected images.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { SmoothImage } from '@/components/ui/SmoothImage';
import { isProtectedMediaPath, sanitizeMarkdownUrl } from './mediaFormatters';

const CODE_LANG_LABELS = {
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JSX',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  css: 'CSS',
  html: 'HTML',
  json: 'JSON',
  bash: 'Bash',
  sh: 'Shell',
  shell: 'Shell',
  sql: 'SQL',
  py: 'Python',
  python: 'Python',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  markdown: 'Markdown',
};

const extractTextContent = (node) => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextContent).join('');
  if (React.isValidElement(node)) return extractTextContent(node.props?.children);
  return '';
};

const extractCodeLanguage = (children, fallbackLabel) => {
  const child = React.Children.toArray(children)[0];
  const className = React.isValidElement(child) ? String(child.props?.className || '') : '';
  const match = /language-([a-z0-9_+-]+)/i.exec(className);
  if (!match) return fallbackLabel;
  const raw = match[1].toLowerCase();
  return CODE_LANG_LABELS[raw] || match[1].toUpperCase();
};

const MarkdownCodeBlock = ({ children, t }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  const languageLabel = extractCodeLanguage(children, t('media.codeBlockFallback'));

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleCopy = async () => {
    const text = extractTextContent(children).replace(/\n$/, '');
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission denials in restricted browser contexts.
    }
  };

  return (
    <div
      dir="ltr"
      className="my-4 overflow-hidden rounded-md border border-[#1E3A8A]/60 bg-[#0F234B] text-[#F8FAFC] dark:border-mountain dark:bg-[#070D1A]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A1836] px-4 py-2 dark:bg-[#0B1120]">
        <span className="font-mono text-[11px] font-semibold tracking-wide text-[#CBD5E1]">
          {languageLabel}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-live="polite"
          className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-xs border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#E2E8F0] transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {copied ? (
            <>
              <Check size={13} weight="bold" aria-hidden="true" className="text-[#34D399]" />
              {t('media.copiedCode')}
            </>
          ) : (
            <>
              <Copy size={13} aria-hidden="true" />
              {t('media.copyCode')}
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 sm:p-5 [&_code]:block [&_code]:rounded-none [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs [&_code]:leading-relaxed [&_code]:text-[#F8FAFC]">
        {children}
      </pre>
    </div>
  );
};

const MARKDOWN_COMPONENTS = {
  h1: ({ children }) => (
    <h1 className="mt-6 mb-3 font-display text-2xl font-bold text-ink">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 mb-2.5 font-display text-xl font-bold text-ink">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-2 font-display text-lg font-semibold text-ink">{children}</h3>
  ),
  p: ({ children }) => <p className="mb-3 leading-relaxed text-ink-secondary">{children}</p>,
  ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 ps-6 text-ink-secondary">{children}</ul>,
  ol: ({ start, children }) => (
    <ol start={start} className="mb-3 list-decimal space-y-1 ps-6 text-ink-secondary">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 rounded-md border border-gold/40 bg-gold-soft/75 px-4 py-3.5 text-sm text-ink dark:bg-gold-soft [&_p:last-child]:mb-0">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code dir="ltr" className="rounded-xs border border-mountain bg-recessed px-1.5 py-0.5 font-mono text-xs text-ink">
      {children}
    </code>
  ),
  hr: () => <hr className="my-6 border-t border-mountain" />,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  del: ({ children }) => <del className="text-ink-muted line-through">{children}</del>,
  input: ({ type, checked, ...rest }) => {
    if (type === 'checkbox') {
      // Keep GFM task-list checkboxes read-only so Markdown content cannot behave like interactive form state.
      return (
        <input
          name="markdown-task-item"
          type="checkbox"
          checked={Boolean(checked)}
          readOnly
          disabled
          className="me-2 h-4 w-4 rounded-xs border-strong align-middle accent-cobalt"
        />
      );
    }
    return <input type={type} {...rest} />;
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto rounded-md border border-mountain">
      <table className="min-w-full divide-y divide-mountain text-start text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="bg-recessed px-3 py-2 text-start text-xs font-semibold text-ink">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-t border-mountain px-3 py-2 text-sm text-ink-secondary">{children}</td>
  ),
  a: ({ href, children }) => {
    // Re-check sanitized URLs before rendering anchors to drop javascript:/data: schemes and add noopener.
    const safeHref = sanitizeMarkdownUrl(href);
    if (!safeHref) {
      return <span className="text-ink-muted">{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-cobalt-ink underline decoration-valley-line underline-offset-2 transition-colors hover:text-cobalt dark:hover:text-cobalt-ink"
      >
        {children}
      </a>
    );
  },
};

const ProtectedImagePlaceholder = ({ alt }) => (
  <span
    role="status"
    aria-label={alt || ''}
    className="skeleton-shimmer my-4 inline-flex h-32 w-full max-w-md rounded-sm border border-mountain"
  />
);

const createMarkdownImage = (sessionReady) =>
  function MarkdownImage({ src, alt }) {
    const safeSrc = sanitizeMarkdownUrl(src);
    if (!safeSrc) return <span>{alt || ''}</span>;
    // Defer /api/files/... image requests until the lms_media cookie is ready so authenticated fetches do not 401.
    if (isProtectedMediaPath(safeSrc) && !sessionReady) {
      return <ProtectedImagePlaceholder alt={alt} />;
    }
    return (
      <SmoothImage
        src={safeSrc}
        alt={alt || ''}
        loading="lazy"
        wrapperClassName="my-4 inline-block max-w-full rounded-sm border border-mountain"
        placeholderClassName="min-h-36 min-w-[min(100%,20rem)]"
        className="block max-h-96 max-w-full object-contain"
      />
    );
  };

/**
 * Renders untrusted Markdown using `react-markdown` and `remark-gfm` with strict URL filtering
 * and placeholder gating for protected `/api/files/...` images.
 *
 * @param {object} props Component props.
 * @param {string} props.content Raw Markdown string; returns `null` when empty.
 * @param {string} [props.className=''] Extra Tailwind classes applied to the wrapper container.
 * @param {boolean} [props.sessionReady=true] Whether the `lms_media` cookie is active for protected inline images.
 * @returns {JSX.Element|null} Rendered Markdown container, or `null` if `content` is empty.
 */
export const MarkdownRenderer = ({ content, className = '', sessionReady = true }) => {
  const { t } = useLanguage();
  // Memoize component overrides so React does not remount inline <img> or code nodes on unrelated renders.
  const components = useMemo(
    () => ({
      ...MARKDOWN_COMPONENTS,
      img: createMarkdownImage(sessionReady),
      pre: ({ children }) => <MarkdownCodeBlock t={t}>{children}</MarkdownCodeBlock>,
    }),
    [sessionReady, t]
  );

  if (!content) return null;

  // urlTransform enforces the same protocol and media-path allowlist at ReactMarkdown's parser layer.
  return (
    <div dir="auto" className={`max-w-[70ch] text-start text-base ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeMarkdownUrl}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
