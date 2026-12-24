/**
 * @file Home landing page for route `/` (public access).
 * Academic Cobalt & Gold visual system:
 *  1. Deep cobalt panoramic hero + interactive Course Player preview
 *  2. Published courses elevated 3-column card grid + instant public Syllabus Overview drawer
 *  3. Role Architecture band (Radix Tabs: Learner Flow / Instructor Studio)
 *  4. Grounded capabilities FAQ (native details/summary)
 *  5. Deep cobalt closing band
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CaretDown,
  ChalkboardTeacher,
  CheckSquareOffset,
  ClipboardText,
  FileCsv,
  ListChecks,
  ShieldCheck,
  Stack,
  Timer,
} from '@phosphor-icons/react';
import { coursesAPI } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { canAuthorCourses } from '@/utils/roleUtils';
import { HeroWorkspacePreview } from '@/components/HeroWorkspacePreview';
import { CourseIndexRows } from '@/components/home/CourseIndexRows';
import { SyllabusOverviewDrawer } from '@/components/home/SyllabusOverviewDrawer';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import heroCobaltBg from '@/assets/hero-cobalt-bg.webp';

/**
 * Normalizes API responses, prioritizes courses with populated modules, and caps to 3 items.
 */
const selectFeaturedCourses = (res) => {
  const list = Array.isArray(res) ? res : res?.courses ?? res?.data ?? [];
  const withModules = [];
  const withoutModules = [];
  list.forEach((course) => {
    const modCount = Array.isArray(course?.modules) ? course.modules.length : 0;
    if (modCount > 0) withModules.push(course);
    else withoutModules.push(course);
  });
  return [...withModules, ...withoutModules].slice(0, 3);
};

const HeroBackdrop = () => (
  <>
    <img
      src={heroCobaltBg}
      alt=""
      aria-hidden="true"
      decoding="async"
      fetchPriority="high"
      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center rtl:-scale-x-100"
    />
    <div aria-hidden="true" className="hero-image-scrim pointer-events-none absolute inset-0" />
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-cobalt-deep/65 via-cobalt-deep/25 to-transparent"
    />
  </>
);

const HeroSpecStrip = ({ t }) => (
  <dl className="mt-9 grid grid-cols-1 gap-4 border-t border-white/15 pt-5 sm:grid-cols-3 lg:mt-11">
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-blue-200">
        <BookOpen size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-gold-bright" />
        {t('home.specStructureLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-white">{t('home.specStructureValue')}</dd>
    </div>
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-blue-200">
        <CheckSquareOffset size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-blue-200" />
        {t('home.specProgressLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-white">{t('home.specProgressValue')}</dd>
    </div>
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-blue-200">
        <ShieldCheck size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-gold-bright" />
        {t('home.specPermissionsLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-white">{t('home.specPermissionsValue')}</dd>
    </div>
  </dl>
);

const HeroSection = ({ userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');

  return (
    <section className="cobalt-band relative overflow-hidden border-b border-cobalt-deep/30 text-white">
      <HeroBackdrop />
      <div className="relative z-10 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5 lg:pt-10">
            <h1 className="font-display text-3xl font-bold text-white text-balance sm:text-4xl lg:text-5xl ltr:tracking-[-0.025em] ltr:leading-[1.08] rtl:leading-[1.28]">
              {t('home.heroTitle')}
            </h1>
            <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-blue-100 text-pretty sm:text-base">
              {t('home.heroBody')}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button asChild variant="accent" size="lg" className="focus-visible:outline-white">
                <Link to="/courses">
                  {t('home.browseCourses')}
                  <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:outline-white"
              >
                <Link to={secondaryTo}>{secondaryLabel}</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <HeroWorkspacePreview />
          </div>
        </div>

        <HeroSpecStrip t={t} />
      </div>
    </section>
  );
};

const WORKFLOW_ICON_TONES = [
  'bg-cobalt-soft text-cobalt-ink',
  'bg-indigo-soft text-indigo-ink',
  'bg-gold-soft text-gold-ink',
];

const RoleWorkflowCard = ({ rows, ctaTo, ctaLabel }) => (
  <div className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-8">
    <div className="divide-y divide-mountain">
      {rows.map((item, idx) => {
        const Icon = item.icon;
        const iconTone = WORKFLOW_ICON_TONES[idx % WORKFLOW_ICON_TONES.length];
        return (
          <div key={item.title} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${iconTone}`}
            >
              <Icon size={20} weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-ink">{item.title}</h3>
              <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-ink-secondary text-pretty">
                {item.body}
              </p>
            </div>
          </div>
        );
      })}
    </div>
    <div className="mt-6 border-t border-mountain pt-5">
      <Button asChild variant="outline">
        <Link to={ctaTo}>{ctaLabel}</Link>
      </Button>
    </div>
  </div>
);

const RoleArchitectureSection = ({ userToken, currentUser, t }) => {
  const isStaff = Boolean(userToken && canAuthorCourses(currentUser));
  const learnerRows = [
    { icon: Stack, title: t('home.learner1Title'), body: t('home.learner1Body') },
    { icon: Timer, title: t('home.learner2Title'), body: t('home.learner2Body') },
    { icon: CheckSquareOffset, title: t('home.learner3Title'), body: t('home.learner3Body') },
  ];
  const instructorRows = [
    { icon: BookOpen, title: t('home.instructor1Title'), body: t('home.instructor1Body') },
    { icon: ListChecks, title: t('home.instructor2Title'), body: t('home.instructor2Body') },
    { icon: FileCsv, title: t('home.instructor3Title'), body: t('home.instructor3Body') },
  ];

  return (
    <section className="border-y border-mountain bg-recessed/70">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <Tabs defaultValue="learner" className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
              {t('home.rolesHeading')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {t('home.rolesSubtitle')}
            </p>
            <TabsList className="mt-6 grid w-full grid-cols-2 border-strong/50">
              <TabsTrigger value="learner" className="cursor-pointer gap-1.5">
                <ClipboardText size={16} weight="duotone" aria-hidden="true" />
                {t('home.roleLearnerTab')}
              </TabsTrigger>
              <TabsTrigger value="instructor" className="cursor-pointer gap-1.5">
                <ChalkboardTeacher size={16} weight="duotone" aria-hidden="true" />
                {t('home.roleInstructorTab')}
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="lg:col-span-8">
            <TabsContent value="learner" className="mt-0">
              <RoleWorkflowCard rows={learnerRows} ctaTo="/courses" ctaLabel={t('home.learnerCta')} />
            </TabsContent>
            <TabsContent value="instructor" className="mt-0">
              <RoleWorkflowCard
                rows={instructorRows}
                ctaTo={isStaff ? '/instructor' : '/login'}
                ctaLabel={isStaff ? t('home.instructorCtaAuthed') : t('home.instructorCtaGuest')}
              />
            </TabsContent>
          </div>
        </Tabs>
      </div>
    </section>
  );
};

const FaqSection = ({ t }) => {
  const items = [
    { q: t('home.faq1Q'), a: t('home.faq1A') },
    { q: t('home.faq2Q'), a: t('home.faq2A') },
    { q: t('home.faq3Q'), a: t('home.faq3A') },
    { q: t('home.faq4Q'), a: t('home.faq4A') },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-4">
          <h2 className="font-display text-2xl font-bold text-ink text-balance">
            {t('home.faqHeading')}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            {t('home.faqSubtitle')}
          </p>
        </div>

        <div className="divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] lg:col-span-8">
          {items.map((item) => (
            <details key={item.q} className="group px-5 py-1 sm:px-6">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:text-base dark:focus-visible:outline-cobalt-ink [&::-webkit-details-marker]:hidden">
                <span>{item.q}</span>
                <CaretDown
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-ink-muted transition-transform duration-150 group-open:rotate-180 group-open:text-cobalt"
                />
              </summary>
              <p className="max-w-[65ch] pb-4 text-sm leading-relaxed text-ink-secondary">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
};

const ClosingBand = ({ userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');

  return (
    <section className="cobalt-band border-t border-cobalt-deep/40 text-white">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center lg:px-8">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold text-white text-balance sm:text-3xl">
            {t('home.closingTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-blue-100 sm:text-base">
            {t('home.closingBody')}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Button asChild variant="accent" size="lg" className="focus-visible:outline-white">
            <Link to="/courses">
              {t('home.browseCourses')}
              <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:outline-white"
          >
            <Link to={secondaryTo}>{secondaryLabel}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

const PublishedCoursesSection = ({
  loading,
  loadError,
  onRetry,
  courses,
  userToken,
  formatCount,
  onPreviewCourse,
  t,
}) => (
  <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">
          {t('home.publishedTitle')}
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary text-pretty">
          {t('home.publishedSubtitle')}
        </p>
      </div>
      <Button asChild variant="outline">
        <Link to="/courses">{t('home.viewFullCatalog')}</Link>
      </Button>
    </div>

    <CourseIndexRows
      loading={loading}
      loadError={loadError}
      onRetry={onRetry}
      courses={courses}
      userToken={userToken}
      formatCount={formatCount}
      onPreviewCourse={onPreviewCourse}
      t={t}
    />
  </section>
);

export const Home = () => {
  const { userToken, currentUser } = useAuth();
  const { t, isRtl, formatCount } = useLanguage();
  const [featuredCourses, setFeaturedCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [previewCourse, setPreviewCourse] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const handleRetryCourses = useCallback(() => {
    setLoadingCourses(true);
    setLoadError(false);
    setRetryCount((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    coursesAPI
      .getAll(1, 6, '')
      .then((res) => {
        if (!active) return;
        setFeaturedCourses(selectFeaturedCourses(res));
        setLoadError(false);
      })
      .catch(() => {
        if (!active) return;
        setFeaturedCourses([]);
        setLoadError(true);
      })
      .finally(() => {
        if (active) setLoadingCourses(false);
      });

    return () => {
      active = false;
    };
  }, [retryCount]);

  return (
    <div>
      <HeroSection userToken={userToken} t={t} />

      <PublishedCoursesSection
        loading={loadingCourses}
        loadError={loadError}
        onRetry={handleRetryCourses}
        courses={featuredCourses}
        userToken={userToken}
        formatCount={formatCount}
        onPreviewCourse={setPreviewCourse}
        t={t}
      />

      <RoleArchitectureSection userToken={userToken} currentUser={currentUser} t={t} />
      <FaqSection t={t} />
      <ClosingBand userToken={userToken} t={t} />

      <SyllabusOverviewDrawer
        course={previewCourse}
        open={Boolean(previewCourse)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPreviewCourse(null);
        }}
        userToken={userToken}
        isRtl={isRtl}
        formatCount={formatCount}
        t={t}
      />
    </div>
  );
};
