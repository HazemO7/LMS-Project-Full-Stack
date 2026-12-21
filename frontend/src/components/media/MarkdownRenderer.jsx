/**
 * @file Safe GitHub-Flavored Markdown renderer with URL sanitization and `lms_media`-aware protected images.
 */

import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isProtectedMediaPath, sanitizeMarkdownUrl } from './mediaFormatters';

const MARKDOWN_COMPONENTS = {
  h1: ({ children }) => (
    <h1 className="mt-6 mb-3 font-display text-2xl font-bold text-[#0D2E2F]">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 mb-2.5 font-display text-xl font-bold text-[#0D2E2F]">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-2 font-display text-lg font-semibold text-[#0D2E2F]">{children}</h3>
  ),
  p: ({ children }) => <p className="mb-3 leading-relaxed text-[#134E4A]">{children}</p>,
  ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 ps-6 text-[#134E4A]">{children}</ul>,
  ol: ({ start, children }) => (
    <ol start={start} className="mb-3 list-decimal space-y-1 ps-6 text-[#134E4A]">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-s-4 border-[#0D9488] bg-[#F0FDFA] px-4 py-2 text-sm text-[#335C5D]">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code dir="ltr" className="rounded bg-[#CCFBF1]/70 px-1.5 py-0.5 font-mono text-xs text-[#0B3B3C]">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre
      dir="ltr"
      className="my-4 overflow-x-auto rounded-lg bg-[#0B3B3C] p-3.5 text-[#F0FDFA] [&_code]:block [&_code]:rounded-none [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs [&_code]:text-[#F0FDFA]"
    >
      {children}
    </pre>
  ),
  hr: () => <hr className="my-6 border-t border-[#99F6E4]" />,
  strong: ({ children }) => <strong className="font-semibold text-[#0D2E2F]">{children}</strong>,
  del: ({ children }) => <del className="text-[#4A6F70] line-through">{children}</del>,
  input: ({ type, checked, ...rest }) => {
    if (type === 'checkbox') {
      // Keep GFM task-list checkboxes read-only so Markdown content cannot behave like interactive form state.
      return (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          readOnly
          disabled
          className="me-2 h-4 w-4 rounded border-[#99F6E4] align-middle accent-[#0D9488]"
        />
      );
    }
    return <input type={type} {...rest} />;
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto rounded-lg border border-[#99F6E4]">
      <table className="min-w-full divide-y divide-[#CCFBF1] text-start text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="bg-[#F0FDFA] px-3 py-2 text-start text-xs font-semibold text-[#0D2E2F]">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-t border-[#CCFBF1] px-3 py-2 text-sm text-[#134E4A]">{children}</td>
  ),
  a: ({ href, children }) => {
    // Re-check sanitized URLs before rendering anchors to drop javascript:/data: schemes and add noopener.
    const safeHref = sanitizeMarkdownUrl(href);
    if (!safeHref) {
      return <span className="text-[#335C5D]">{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-[#0F766E] underline decoration-[#0D9488]/50 underline-offset-2 hover:text-[#D97706]"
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
    className="my-4 inline-flex h-32 w-full max-w-md animate-pulse rounded-lg border border-[#99F6E4] bg-[#E6F7F5]"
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
        className="my-4 max-h-96 rounded-lg border border-[#99F6E4] object-contain"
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
