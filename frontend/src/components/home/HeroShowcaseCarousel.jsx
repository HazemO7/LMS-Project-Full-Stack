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
import { SmoothImage } from '@/components/ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { prefersReducedMotion, subscribeReducedMotion } from '@/utils/motion';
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

const usePrefersReducedMotion = () => {
  const [prefersReduced, setPrefersReduced] = useState(prefersReducedMotion);

  useEffect(() => subscribeReducedMotion((event) => setPrefersReduced(event.matches)), []);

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
    className="pointer-events-none absolute -top-6 -start-6 hidden h-[112%] w-[112%] text-cobalt/15 sm:block dark:text-cobalt-ink/15"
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

const PILL_VARIANTS = {
  floating: {
    container: 'absolute z-10 hidden max-w-[17.5rem] gap-2.5 rounded-xl border-mountain/85 bg-surface/95 px-3 py-2 shadow-[var(--shadow-sheet-md)] backdrop-blur-sm sm:flex',
    iconBox: 'h-8 w-8 rounded-lg',
    iconSize: 16,
    valueText: 'text-xs',
  },
  mobile: {
    container: 'flex min-w-0 gap-2 rounded-lg border-mountain bg-surface px-2.5 py-2 shadow-[var(--shadow-sheet-sm)]',
    iconBox: 'h-7 w-7 rounded-md',
    iconSize: 14,
    valueText: 'text-[11px]',
  },
};

const HeroStatPill = ({ pill, variant = 'floating', positionClass = '' }) => {
  const Icon = PILL_ICONS[pill.iconName] || Sparkle;
  const toneClass = PILL_TONE_CLASSES[pill.tone || 'cobalt'] || PILL_TONE_CLASSES.cobalt;
  const styles = PILL_VARIANTS[variant] || PILL_VARIANTS.floating;

  return (
    <div className={`items-center border ${styles.container} ${positionClass}`}>
      <span
        className={`flex shrink-0 items-center justify-center border ${styles.iconBox} ${toneClass}`}
      >
        <Icon size={styles.iconSize} weight="duotone" aria-hidden="true" />
      </span>
      <div className="min-w-0 leading-tight">
        <p className="text-[10px] leading-tight font-medium text-ink-muted">{pill.label}</p>
        <p className={`leading-snug font-bold text-ink ${styles.valueText}`}>{pill.value}</p>
      </div>
    </div>
  );
};

const HeroMobileStatStrip = ({ slide }) => (
  <div className="mt-2.5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:hidden">
    <HeroStatPill pill={slide.topPill} variant="mobile" />
    <HeroStatPill pill={slide.bottomPill} variant="mobile" />
  </div>
);

const HeroSlidePhotoCard = ({ slide, index }) => (
  <div className="relative mx-auto w-full max-w-[40rem]">
    <HeroWaveBackdrop />
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-mountain bg-surface shadow-[var(--shadow-sheet-md)]">
      <SmoothImage
        src={slide.image}
        alt={slide.alt}
        loading={index === 0 ? 'eager' : 'lazy'}
        decoding="async"
        wrapperClassName="h-full w-full"
        className="h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1120]/35 via-transparent to-transparent"
      />
      <HeroStatPill pill={slide.topPill} positionClass="top-3 end-3" />
      <HeroStatPill pill={slide.bottomPill} positionClass="bottom-3 start-3" />
    </div>
    <HeroMobileStatStrip slide={slide} />
  </div>
);

const HeroSlideCopy = ({ slide, isActive, userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');
  const HeadingTag = isActive ? 'h1' : 'h2';

  return (
    <div className="min-w-0 lg:col-span-5">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-valley-line bg-cobalt-soft px-3.5 py-1 text-xs font-semibold text-cobalt-ink shadow-[0_1px_4px_rgba(29,78,216,0.12)]">
        <Sparkle size={13} weight="fill" aria-hidden="true" />
        {slide.badge}
      </span>

      <HeadingTag className="mt-3 font-display text-[26px] font-bold text-ink text-balance sm:mt-4 sm:text-4xl lg:text-[44px] ltr:tracking-[-0.025em] ltr:leading-[1.18] sm:ltr:leading-[1.1] rtl:leading-[1.35]">
        {slide.titleLead}{' '}
        <span className="bg-gradient-to-r from-cobalt via-[#2563EB] to-[#0EA5E9] bg-clip-text text-transparent dark:from-[#60A5FA] dark:via-[#38BDF8] dark:to-[#34D399]">
          {slide.titleAccent}
        </span>
      </HeadingTag>

      <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-ink-secondary text-pretty sm:mt-4 sm:text-base">
        {slide.body}
      </p>

      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:mt-7 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        <Button asChild variant="default" size="lg" className="group/cta w-full justify-center sm:w-auto">
          <Link to="/courses">
            {t('home.browseCourses')}
            <ArrowRight size={16} weight="bold" aria-hidden="true" className="cta-arrow-glide rtl:rotate-180" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="w-full justify-center sm:w-auto">
          <Link to={secondaryTo} {...getPrefetchProps(secondaryTo)}>{secondaryLabel}</Link>
        </Button>
      </div>
    </div>
  );
};

const HeroPaginationDot = ({ index, active, onSelect, t }) => {
  const pillClass = active
    ? 'w-7 bg-cobalt dark:bg-cobalt-ink'
    : 'w-2 bg-strong/55 group-hover/dot:bg-strong';

  return (
    <button
      type="button"
      onClick={() => onSelect(index)}
      aria-label={t('home.heroGoToSlide', { num: index + 1 })}
      aria-current={active ? 'true' : undefined}
      className="group/dot inline-flex h-11 min-w-7 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:h-9 sm:min-w-6"
    >
      <span
        aria-hidden="true"
        className={`block h-2 rounded-full transition-all duration-300 ${pillClass}`}
      />
    </button>
  );
};

const HeroNavButton = ({ onClick, label, icon }) => {
  const NavIcon = icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-strong bg-surface text-ink-secondary shadow-[var(--shadow-sheet-sm)] transition-colors hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:h-9 sm:w-9"
    >
      <NavIcon size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
    </button>
  );
};

const HeroCarouselControls = ({ slides, activeIndex, onPrev, onNext, onSelect, t }) => (
  <div className="mt-5 flex items-center justify-center gap-2 sm:mt-8 sm:gap-2.5">
    <HeroNavButton onClick={onPrev} label={t('home.heroPrevSlide')} icon={CaretLeft} />

    <div className="flex items-center px-0.5 sm:gap-0.5">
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

    <HeroNavButton onClick={onNext} label={t('home.heroNextSlide')} icon={CaretRight} />
  </div>
);

const resolveSwipeDelta = (deltaX, deltaY, isRtl) => {
  if (Math.abs(deltaX) < HERO_SWIPE_THRESHOLD_PX) return 0;
  if (Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
  const forward = deltaX < 0;
  if (isRtl) return forward ? -1 : 1;
  return forward ? 1 : -1;
};

const useCarouselFocusPause = () => {
  const [focused, setFocused] = useState(false);

  const onFocusCapture = (event) => {
    setFocused(Boolean(event.target?.matches?.(':focus-visible')));
  };

  const onBlurCapture = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setFocused(false);
    }
  };

  return { focused, onFocusCapture, onBlurCapture };
};

const useCarouselSwipe = ({ isRtl, onPrev, onNext }) => {
  const touchStartRef = useRef(null);

  const onTouchStart = (event) => {
    const touch = event.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const onTouchEnd = (event) => {
    const start = touchStartRef.current;
    const endTouch = event.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !endTouch) return;
    const step = resolveSwipeDelta(endTouch.clientX - start.x, endTouch.clientY - start.y, isRtl);
    if (step === 1) onNext();
    if (step === -1) onPrev();
  };

  return { onTouchStart, onTouchEnd };
};

const HeroSlideTrack = ({ slides, activeIndex, isRtl, userToken, t }) => {
  const trackShift = isRtl ? activeIndex * 100 : -activeIndex * 100;

  return (
    <div className="overflow-hidden py-2">
      <div
        className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ transform: `translateX(${trackShift}%)` }}
      >
        {slides.map((slide, idx) => {
          const isActive = activeIndex === idx;
          return (
            <div
              key={slide.id}
              aria-hidden={!isActive}
              inert={!isActive}
              className="grid w-full shrink-0 items-center gap-5 overflow-hidden px-1 py-1 sm:gap-8 lg:grid-cols-12 lg:gap-10"
            >
              <HeroSlideCopy slide={slide} isActive={isActive} userToken={userToken} t={t} />
              <div className="lg:col-span-7">
                <HeroSlidePhotoCard slide={slide} index={idx} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const HeroShowcaseCarousel = ({ userToken, courseCount, isRtl, formatCount, t }) => {
  const slides = buildHeroSlides({ courseCount, formatCount, t });
  const focusPause = useCarouselFocusPause();
  const { activeIndex, setActiveIndex, goPrev, goNext } = useHeroAutoplay(
    slides.length,
    focusPause.focused
  );
  const swipeHandlers = useCarouselSwipe({ isRtl, onPrev: goPrev, onNext: goNext });

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={t('home.heroCarouselAria')}
      onFocusCapture={focusPause.onFocusCapture}
      onBlurCapture={focusPause.onBlurCapture}
      onTouchStart={swipeHandlers.onTouchStart}
      onTouchEnd={swipeHandlers.onTouchEnd}
    >
      <HeroSlideTrack
        slides={slides}
        activeIndex={activeIndex}
        isRtl={isRtl}
        userToken={userToken}
        t={t}
      />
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
