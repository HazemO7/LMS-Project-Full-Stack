/**
 * @file Auto-sliding Sprints-inspired educational Hero carousel using Nano Banana photography.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CaretLeft,
  CaretRight,
  ChalkboardTeacher,
  CheckCircle,
  Code,
  ListChecks,
  ShieldCheck,
  Sparkle,
  Stack,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  buildHeroSlides,
  HERO_AUTOPLAY_MS,
  HERO_SWIPE_THRESHOLD_PX,
  stepSlideIndex,
} from './heroCarouselData';

const PILL_ICONS = {
  books: BookOpen,
  stack: Stack,
  code: Code,
  sparkle: Sparkle,
  checks: ListChecks,
  checkCircle: CheckCircle,
  teacher: ChalkboardTeacher,
  shield: ShieldCheck,
};

const PILL_TONE_CLASSES = {
  cobalt: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
  gold: 'border-gold/40 bg-gold-soft text-gold-ink',
  emerald: 'border-success-border bg-success-bg text-success',
  indigo: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
};

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const subscribeMediaQuery = (mediaQuery, listener) => {
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }
  mediaQuery.addListener?.(listener);
  return () => mediaQuery.removeListener?.(listener);
};

const usePrefersReducedMotion = () => {
  const [prefersReduced, setPrefersReduced] = useState(
    () => Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches),
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia?.(REDUCED_MOTION_QUERY);
    if (!mediaQuery) return undefined;
    return subscribeMediaQuery(mediaQuery, (event) => setPrefersReduced(event.matches));
  }, []);

  return prefersReduced;
};

const useHeroAutoplay = (slideCount, paused) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const prefersReduced = usePrefersReducedMotion();

  useEffect(() => {
    if (paused || prefersReduced) return undefined;
    if (slideCount <= 1) return undefined;

    const timer = window.setTimeout(() => {
      setActiveIndex(stepSlideIndex(activeIndex, 1, slideCount));
    }, HERO_AUTOPLAY_MS);

    return () => window.clearTimeout(timer);
  }, [paused, prefersReduced, slideCount, activeIndex]);

  const goPrev = () => setActiveIndex((prev) => stepSlideIndex(prev, -1, slideCount));
  const goNext = () => setActiveIndex((prev) => stepSlideIndex(prev, 1, slideCount));

  return { activeIndex, setActiveIndex, goPrev, goNext };
};

const HeroWaveBackdrop = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 600 380"
    fill="none"
    className="pointer-events-none absolute -top-6 -start-6 h-[112%] w-[112%] text-cobalt/15 dark:text-cobalt-ink/15"
  >
    <path
      d="M40 90 C 160 10, 320 150, 520 50"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeDasharray="6 6"
    />
    <path
      d="M20 170 C 180 60, 360 250, 580 120"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path
      d="M35 280 C 200 180, 410 350, 585 230"
      stroke="currentColor"
      strokeWidth="1.25"
    />
    <circle cx="520" cy="50" r="5" fill="currentColor" opacity="0.55" />
    <circle cx="40" cy="90" r="4" fill="currentColor" opacity="0.45" />
  </svg>
);

const HeroFloatingPill = ({ pill, positionClass }) => {
  const Icon = PILL_ICONS[pill.iconName] || Sparkle;
  const toneClass = PILL_TONE_CLASSES[pill.tone || 'cobalt'] || PILL_TONE_CLASSES.cobalt;

  return (
    <div
      className={`absolute z-10 flex max-w-[13rem] items-center gap-2.5 rounded-xl border border-mountain/85 bg-surface/95 px-3 py-2 shadow-[var(--shadow-sheet-md)] backdrop-blur-sm ${positionClass}`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${toneClass}`}
      >
        <Icon size={16} weight="duotone" aria-hidden="true" />
      </span>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[10px] font-medium text-ink-muted">{pill.label}</p>
        <p className="truncate text-xs font-bold text-ink">{pill.value}</p>
      </div>
    </div>
  );
};

const HeroSlidePhotoCard = ({ slide, index }) => (
  <div className="relative mx-auto w-full max-w-[40rem]">
    <HeroWaveBackdrop />
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-mountain bg-surface shadow-[var(--shadow-sheet-md)]">
      <img
        src={slide.image}
        alt={slide.alt}
        loading={index === 0 ? 'eager' : 'lazy'}
        decoding="async"
        className="h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1120]/35 via-transparent to-transparent"
      />
      <HeroFloatingPill pill={slide.topPill} positionClass="top-3 end-3" />
      <HeroFloatingPill pill={slide.bottomPill} positionClass="bottom-3 start-3" />
    </div>
  </div>
);

const HeroSlideCopy = ({ slide, index, userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');
  const HeadingTag = index === 0 ? 'h1' : 'h2';

  return (
    <div className="min-w-0 lg:col-span-5">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-valley-line bg-cobalt-soft px-3.5 py-1 text-xs font-semibold text-cobalt-ink shadow-[0_1px_4px_rgba(29,78,216,0.12)]">
        <Sparkle size={13} weight="fill" aria-hidden="true" />
        {slide.badge}
      </span>

      <HeadingTag className="mt-4 font-display text-3xl font-bold text-ink text-balance sm:text-4xl lg:text-[44px] ltr:tracking-[-0.025em] ltr:leading-[1.1] rtl:leading-[1.3]">
        {slide.titleLead}{' '}
        <span className="bg-gradient-to-r from-cobalt via-[#2563EB] to-[#0EA5E9] bg-clip-text text-transparent dark:from-[#60A5FA] dark:via-[#38BDF8] dark:to-[#34D399]">
          {slide.titleAccent}
        </span>
      </HeadingTag>

      <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-ink-secondary text-pretty sm:text-base">
        {slide.body}
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Button asChild variant="default" size="lg" className="group/cta">
          <Link to="/courses">
            {t('home.browseCourses')}
            <ArrowRight size={16} weight="bold" aria-hidden="true" className="cta-arrow-glide rtl:rotate-180" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link to={secondaryTo}>{secondaryLabel}</Link>
        </Button>
      </div>
    </div>
  );
};

const HeroPaginationDot = ({ index, active, onSelect, t }) => {
  const pillClass = active
    ? 'w-7 bg-cobalt dark:bg-cobalt-ink'
    : 'w-2 bg-strong/45 hover:bg-strong/75';

  return (
    <button
      type="button"
      onClick={() => onSelect(index)}
      aria-label={t('home.heroGoToSlide', { num: index + 1 })}
      aria-current={active ? 'true' : undefined}
      className={`h-2 cursor-pointer rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${pillClass}`}
    />
  );
};

const HeroCarouselControls = ({ slides, activeIndex, onPrev, onNext, onSelect, t }) => (
  <div className="mt-8 flex items-center justify-center gap-3">
    <button
      type="button"
      onClick={onPrev}
      aria-label={t('home.heroPrevSlide')}
      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-mountain bg-surface text-ink-secondary shadow-[var(--shadow-sheet-sm)] transition-colors hover:border-strong hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt"
    >
      <CaretLeft size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
    </button>

    <div className="flex items-center gap-2 px-1">
      {slides.map((slide, idx) => (
        <HeroPaginationDot
          key={slide.id}
          index={idx}
          active={activeIndex === idx}
          onSelect={onSelect}
          t={t}
        />
      ))}
    </div>

    <button
      type="button"
      onClick={onNext}
      aria-label={t('home.heroNextSlide')}
      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-mountain bg-surface text-ink-secondary shadow-[var(--shadow-sheet-sm)] transition-colors hover:border-strong hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt"
    >
      <CaretRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
    </button>
  </div>
);

const resolveSwipeDelta = (deltaX, deltaY, isRtl) => {
  if (Math.abs(deltaX) < HERO_SWIPE_THRESHOLD_PX) return 0;
  if (Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
  const forward = deltaX < 0;
  if (isRtl) return forward ? -1 : 1;
  return forward ? 1 : -1;
};

export const HeroShowcaseCarousel = ({ userToken, courseCount, isRtl, formatCount, t }) => {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const touchStartRef = useRef(null);
  const paused = hovered || focused;
  const slides = buildHeroSlides({ courseCount, formatCount, t });
  const { activeIndex, setActiveIndex, goPrev, goNext } = useHeroAutoplay(slides.length, paused);
  const trackShift = isRtl ? activeIndex * 100 : -activeIndex * 100;

  const handleTouchStart = (event) => {
    const touch = event.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    const endTouch = event.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !endTouch) return;
    const step = resolveSwipeDelta(endTouch.clientX - start.x, endTouch.clientY - start.y, isRtl);
    if (step === 1) goNext();
    if (step === -1) goPrev();
  };

  const handleBlurCapture = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setFocused(false);
    }
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={t('home.heroCarouselAria')}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={handleBlurCapture}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="overflow-hidden py-2">
        <div
          className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${trackShift}%)` }}
        >
          {slides.map((slide, idx) => (
            <div
              key={slide.id}
              aria-hidden={activeIndex !== idx}
              inert={activeIndex !== idx}
              className="grid w-full shrink-0 items-center gap-8 overflow-hidden px-1 py-1 lg:grid-cols-12 lg:gap-10"
            >
              <HeroSlideCopy slide={slide} index={idx} userToken={userToken} t={t} />
              <div className="lg:col-span-7">
                <HeroSlidePhotoCard slide={slide} index={idx} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <HeroCarouselControls
        slides={slides}
        activeIndex={activeIndex}
        onPrev={goPrev}
        onNext={goNext}
        onSelect={setActiveIndex}
        t={t}
      />
    </div>
  );
};
