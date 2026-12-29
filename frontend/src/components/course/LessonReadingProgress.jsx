/**
 * @file Sticky lesson reading-progress bar tracking viewport scroll depth within the lesson panel.
 */
import React, { useEffect, useState } from 'react';

const computeElementScrollProgress = (el) => {
  if (!el) return 0;
  const rect = el.getBoundingClientRect();
  const totalScrollable = rect.height - window.innerHeight * 0.65;
  if (totalScrollable <= 0) return rect.top <= 160 ? 100 : 0;
  const scrolled = Math.max(0, 120 - rect.top);
  return Math.max(0, Math.min(100, Math.round((scrolled / totalScrollable) * 100)));
};

export const LessonReadingProgress = ({ targetRef, lessonKey, t }) => {
  const [state, setState] = useState({ key: '', pct: 0 });

  useEffect(() => {
    let rafId = null;
    const sync = () => {
      rafId = null;
      const pct = computeElementScrollProgress(targetRef.current);
      setState({ key: lessonKey, pct });
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(sync);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    rafId = window.requestAnimationFrame(sync);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [targetRef, lessonKey]);

  const pct = state.key === lessonKey ? state.pct : 0;

  return (
    <div
      role="progressbar"
      aria-label={t('player.readingProgressAria')}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="sticky top-14 z-20 h-1 w-full overflow-hidden rounded-t-md bg-recessed/85 sm:top-16 lg:top-[72px]"
    >
      <div
        className="h-full bg-gradient-to-r from-cobalt via-indigo to-success-fill transition-[width] duration-150 ease-out rtl:bg-gradient-to-l"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};
