/**
 * @file Progressive image wrapper with directional shimmer placeholder and smooth opacity fade-in.
 * Uses `<span>` wrappers so it remains valid HTML5 inside `<p>`, `<button>`, and `<div>` containers.
 */
import React, { useCallback, useState } from 'react';
import { cn } from '@/lib/utils';

const INITIAL_LOAD_STATE = { src: '', state: 'idle' };

const isImageAlreadyComplete = (node) => Boolean(node?.complete) && node.naturalWidth > 0;

const markLoaded = (src) => (prev) =>
  prev.src === src && prev.state === 'loaded' ? prev : { src, state: 'loaded' };

const invokeOptional = (callback, event) => {
  if (typeof callback === 'function') callback(event);
};

const resolveImagePhase = (src, loadState) => {
  if (!src || loadState.src !== src) return 'idle';
  return loadState.state;
};

const useSmoothImageState = (src, onLoad, onError) => {
  const [loadState, setLoadState] = useState(INITIAL_LOAD_STATE);
  const phase = resolveImagePhase(src, loadState);

  const imgRef = useCallback(
    (node) => {
      if (src && isImageAlreadyComplete(node)) {
        setLoadState(markLoaded(src));
      }
    },
    [src]
  );

  const handleLoad = (event) => {
    setLoadState({ src: src || '', state: 'loaded' });
    invokeOptional(onLoad, event);
  };

  const handleError = (event) => {
    setLoadState({ src: src || '', state: 'error' });
    invokeOptional(onError, event);
  };

  return {
    isLoaded: phase === 'loaded',
    showPlaceholder: phase === 'idle',
    imgRef,
    handleLoad,
    handleError,
  };
};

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
  const { isLoaded, showPlaceholder, imgRef, handleLoad, handleError } = useSmoothImageState(
    src,
    onLoad,
    onError
  );
  const imgClassName = cn(
    'transition-opacity duration-300 ease-out motion-reduce:transition-none',
    isLoaded ? 'opacity-100' : 'opacity-0',
    className
  );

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
        className={imgClassName}
        {...imgProps}
      />
    </span>
  );
}
