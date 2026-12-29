/**
 * @file Progressive image wrapper with directional shimmer placeholder and smooth opacity fade-in.
 * Uses `<span>` wrappers so it remains valid HTML5 inside `<p>`, `<button>`, and `<div>` containers.
 */
import React, { useCallback, useState } from 'react';
import { cn } from '@/lib/utils';

const isImageAlreadyComplete = (node) => Boolean(node?.complete) && node.naturalWidth > 0;

/**
 * Renders an image over a shimmer placeholder that fades in smoothly once loaded.
 * Handles already-cached images via a callback ref and resets state cleanly when `src` changes.
 *
 * @param {object} props
 * @param {string} props.src - Image source URL.
 * @param {string} [props.alt=''] - Accessible image alt text.
 * @param {string} [props.className] - Classes applied to the `<img>` element.
 * @param {string} [props.wrapperClassName] - Classes applied to the outer `<span>` wrapper.
 * @param {string} [props.placeholderClassName] - Classes applied to the shimmer underlay `<span>`.
 * @param {'lazy'|'eager'} [props.loading='lazy'] - Native loading hint.
 * @param {'async'|'sync'|'auto'} [props.decoding='async'] - Native decoding hint.
 * @param {Function} [props.onLoad] - Optional forwarded load handler.
 * @param {Function} [props.onError] - Optional forwarded error handler.
 * @returns {JSX.Element}
 */
export function SmoothImage({
  src,
  alt = '',
  className,
  wrapperClassName,
  placeholderClassName,
  loading = 'lazy',
  decoding = 'async',
  onLoad,
  onError,
  ...imgProps
}) {
  const [loadedSrc, setLoadedSrc] = useState('');
  const [failedSrc, setFailedSrc] = useState('');

  const isLoaded = Boolean(src) && loadedSrc === src;
  const isFailed = Boolean(src) && failedSrc === src;
  const showPlaceholder = !isLoaded && !isFailed;

  const imgRef = useCallback(
    (node) => {
      if (isImageAlreadyComplete(node) && src) {
        setLoadedSrc((prev) => (prev === src ? prev : src));
      }
    },
    [src]
  );

  const handleLoad = (event) => {
    setLoadedSrc(src || '');
    onLoad?.(event);
  };

  const handleError = (event) => {
    setFailedSrc(src || '');
    onError?.(event);
  };

  return (
    <span className={cn('relative block overflow-hidden', wrapperClassName)}>
      {showPlaceholder && (
        <span
          aria-hidden="true"
          className={cn(
            'skeleton-shimmer pointer-events-none absolute inset-0',
            placeholderClassName
          )}
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        onLoad={handleLoad}
        onError={handleError}
        className={cn(
          'transition-opacity duration-300 ease-out motion-reduce:transition-none',
          isLoaded ? 'opacity-100' : 'opacity-0',
          className
        )}
        {...imgProps}
      />
    </span>
  );
}
