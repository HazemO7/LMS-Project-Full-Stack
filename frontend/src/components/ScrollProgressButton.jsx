/**
 * @file Floating back-to-top button with a scroll-driven SVG progress ring.
 */
import React, { useEffect, useState } from 'react';
import { ArrowUp } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { prefersReducedMotion } from '@/utils/motion';

const RING_RADIUS = 18;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SHOW_AFTER_PX = 320;

const computeScrollState = () => {
  const scrollTop = window.scrollY || 0;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const ratio = maxScroll > 0 ? Math.min(1, scrollTop / maxScroll) : 0;
  return {
    visible: scrollTop > SHOW_AFTER_PX,
    progress: Math.round(ratio * 100),
  };
};

const useScrollProgress = () => {
  const [state, setState] = useState({ visible: false, progress: 0 });

  useEffect(() => {
    let rafId = null;
    const sync = () => {
      rafId = null;
      setState(computeScrollState());
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(sync);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return state;
};

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
};

export const ScrollProgressButton = () => {
  const { t } = useLanguage();
  const { visible, progress } = useScrollProgress();
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress / 100);
  const visibilityClass = visible
    ? 'translate-y-0 opacity-100'
    : 'pointer-events-none translate-y-3 opacity-0';

  return (
    <button
      type="button"
      onClick={scrollToTop}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      aria-label={t('search.backToTopAria')}
      className={`fixed bottom-4 end-4 z-20 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-strong bg-surface/95 text-cobalt-ink shadow-[var(--shadow-sheet-md)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:bottom-5 sm:end-5 ${visibilityClass}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 44 44"
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
      >
        <circle
          cx="22"
          cy="22"
          r={RING_RADIUS}
          fill="none"
          stroke="var(--border-mountain)"
          strokeWidth="2.5"
        />
        <circle
          cx="22"
          cy="22"
          r={RING_RADIUS}
          fill="none"
          stroke="var(--brand-primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <ArrowUp size={16} weight="bold" aria-hidden="true" className="relative z-10" />
    </button>
  );
};
