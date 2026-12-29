/**
 * @file Safe GitHub-Flavored Markdown renderer with URL sanitization and `lms_media`-aware protected images.
 */

import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isProtectedMediaPath, sanitizeMarkdownUrl } from './mediaFormatters';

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
  pre: ({ children }) => (
    <pre
      dir="ltr"
      className="my-4 overflow-x-auto rounded-md border border-[#1E3A8A]/60 bg-[#0F234B] p-4 text-[#F8FAFC] sm:p-5 dark:border-mountain dark:bg-[#070D1A] [&_code]:block [&_code]:rounded-none [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs [&_code]:leading-relaxed [&_code]:text-[#F8FAFC]"
    >
      {children}
    </pre>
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
    className="my-4 inline-flex h-32 w-full max-w-md animate-pulse rounded-sm border border-mountain bg-recessed"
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
      <img
        src={safeSrc}
        alt={alt || ''}
        loading="lazy"
        className="my-4 max-h-96 rounded-sm border border-mountain object-contain"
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
  // Memoize component overrides so React does not remount inline <img> nodes on unrelated parent renders.
  const components = useMemo(
    () => ({ ...MARKDOWN_COMPONENTS, img: createMarkdownImage(sessionReady) }),
    [sessionReady]
  );

  if (!content) return null;

  // urlTransform enforces the same protocol and media-path allowlist at ReactMarkdown's parser layer.
  return (
    <div dir="auto" className={`max-w-[70ch] text-start text-base ltr:text-left rtl:text-right ${className}`}>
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
