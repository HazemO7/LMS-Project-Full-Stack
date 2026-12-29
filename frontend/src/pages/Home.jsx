/**
 * @file Home landing page for route `/` (public access).
 * Refined Academic Cobalt visual system:
 *  1. Airy architectural hero + auto-sliding HeroShowcaseCarousel + 3 spec cards
 *  2. Published courses elevated 3-column card grid + instant public Syllabus Overview drawer
 *  3. Role Architecture band (Radix Tabs: Learner Flow / Instructor Studio)
 *  4. Grounded capabilities FAQ (separated elevated details/summary cards)
 *  5. Framed Academic Cobalt closing stage card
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
import { HeroShowcaseCarousel } from '@/components/home/HeroShowcaseCarousel';
import { CourseIndexRows } from '@/components/home/CourseIndexRows';
import { ContinueLearningSection } from '@/components/home/ContinueLearningCard';
import { SyllabusOverviewDrawer } from '@/components/home/SyllabusOverviewDrawer';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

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

const HeroSpecStrip = ({ t }) => {
  const specs = [
    {
      icon: BookOpen,
      barClass: 'bg-cobalt',
      toneClass: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
      label: t('home.specStructureLabel'),
      value: t('home.specStructureValue'),
    },
    {
      icon: CheckSquareOffset,
      barClass: 'bg-success-fill',
      toneClass: 'border-success-border bg-success-bg text-success',
      label: t('home.specProgressLabel'),
      value: t('home.specProgressValue'),
    },
    {
      icon: ShieldCheck,
      barClass: 'bg-indigo',
      toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
      label: t('home.specPermissionsLabel'),
      value: t('home.specPermissionsValue'),
    },
  ];

  return (
    <dl className="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-3 sm:gap-4 lg:mt-10">
      {specs.map((spec) => {
        const Icon = spec.icon;
        return (
          <div
            key={spec.label}
            className="relative flex items-center gap-3.5 overflow-hidden rounded-md border border-mountain bg-surface px-4 py-3.5 shadow-[var(--shadow-sheet-sm)] sm:px-5 sm:py-4"
          >
            <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${spec.barClass}`} />
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${spec.toneClass}`}
            >
              <Icon size={18} weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-muted">{spec.label}</dt>
              <dd className="text-sm font-semibold text-ink">{spec.value}</dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
};

const HeroSection = ({ userToken, courseCount, isRtl, formatCount, t }) => (
  <section className="border-b border-mountain bg-gradient-to-b from-[#EBF2FF]/90 via-[#F4F7FC] to-canvas dark:from-[#0E1B36] dark:via-[#0D162B] dark:to-canvas">
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
      <HeroShowcaseCarousel
        userToken={userToken}
        courseCount={courseCount}
        isRtl={isRtl}
        formatCount={formatCount}
        t={t}
      />
      <HeroSpecStrip t={t} />
    </div>
  </section>
);

const WORKFLOW_ICON_TONES = [
  'border-valley-line bg-cobalt-soft text-cobalt-ink',
  'border-gold/40 bg-gold-soft text-gold-ink',
  'border-success-border bg-success-bg text-success',
];

const RoleWorkflowCards = ({ rows, ctaTo, ctaLabel }) => (
  <div className="space-y-4">
    {rows.map((item, idx) => {
      const Icon = item.icon;
      const iconTone = WORKFLOW_ICON_TONES[idx % WORKFLOW_ICON_TONES.length];
      return (
        <article
          key={item.title}
          className="flex items-start gap-4 rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] sm:p-6"
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${iconTone}`}
          >
            <Icon size={20} weight="duotone" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-ink">{item.title}</h3>
            <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-ink-secondary text-pretty">
              {item.body}
            </p>
          </div>
        </article>
      );
    })}
    <div className="pt-1 lg:hidden">
      <Button asChild variant="default" className="w-full justify-center sm:w-auto">
        <Link to={ctaTo}>{ctaLabel}</Link>
      </Button>
    </div>
  </div>
);

const RoleArchitectureSection = ({ userToken, currentUser, t }) => {
  const isStaff = Boolean(userToken && canAuthorCourses(currentUser));
  const [roleTab, setRoleTab] = useState('learner');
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
  const activeCtaTo = roleTab === 'instructor' ? (isStaff ? '/instructor' : '/login') : '/courses';
  const activeCtaLabel =
    roleTab === 'instructor'
      ? isStaff
        ? t('home.instructorCtaAuthed')
        : t('home.instructorCtaGuest')
      : t('home.learnerCta');

  return (
    <section className="border-y border-mountain bg-recessed/55">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <Tabs
          value={roleTab}
          onValueChange={setRoleTab}
          className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10"
        >
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
              {t('home.rolesHeading')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {t('home.rolesSubtitle')}
            </p>
            <TabsList className="mt-6 grid w-full grid-cols-2 border border-mountain bg-surface p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <TabsTrigger value="learner" className="cursor-pointer gap-1.5 px-2 text-xs sm:px-3 sm:text-sm">
                <ClipboardText size={16} weight="duotone" aria-hidden="true" />
                {t('home.roleLearnerTab')}
              </TabsTrigger>
              <TabsTrigger value="instructor" className="cursor-pointer gap-1.5 px-2 text-xs sm:px-3 sm:text-sm">
                <ChalkboardTeacher size={16} weight="duotone" aria-hidden="true" />
                {t('home.roleInstructorTab')}
              </TabsTrigger>
            </TabsList>
            <div className="mt-6 hidden lg:block">
              <Button asChild variant="default">
                <Link to={activeCtaTo}>{activeCtaLabel}</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-8">
            <TabsContent value="learner" className="mt-0">
              <RoleWorkflowCards rows={learnerRows} ctaTo="/courses" ctaLabel={t('home.learnerCta')} />
            </TabsContent>
            <TabsContent value="instructor" className="mt-0">
              <RoleWorkflowCards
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
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-4">
          <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
            {t('home.faqHeading')}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            {t('home.faqSubtitle')}
          </p>
        </div>

        <div className="space-y-3 lg:col-span-8">
          {items.map((item) => (
            <details
              key={item.q}
              className="group rounded-md border border-mountain bg-surface px-4 shadow-[var(--shadow-sheet-sm)] sm:px-6"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:text-base dark:focus-visible:outline-cobalt-ink [&::-webkit-details-marker]:hidden">
                <span>{item.q}</span>
                <CaretDown
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-ink-muted transition-transform duration-150 group-open:rotate-180 group-open:text-cobalt dark:group-open:text-cobalt-ink"
                />
              </summary>
              <p className="max-w-[65ch] border-t border-mountain/70 pt-3 pb-4 text-sm leading-relaxed text-ink-secondary">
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
    <section className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 sm:pb-14 lg:px-8 lg:pb-16">
      <div className="cobalt-stage flex flex-col items-start justify-between gap-6 rounded-lg px-5 py-8 shadow-[var(--shadow-sheet-md)] sm:px-10 sm:py-12 md:flex-row md:items-center">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold text-white text-balance sm:text-3xl">
            {t('home.closingTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-blue-100 sm:text-base">
            {t('home.closingBody')}
          </p>
        </div>

        <div className="grid w-full shrink-0 grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 md:w-auto">
          <Button asChild variant="accent" size="lg" className="w-full justify-center focus-visible:outline-white sm:w-auto">
            <Link to="/courses">
              {t('home.browseCourses')}
              <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full justify-center border-white/30 bg-white/15 text-white shadow-none hover:bg-white/25 hover:text-white focus-visible:outline-white sm:w-auto"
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
  <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">
          {t('home.publishedTitle')}
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary text-pretty">
          {t('home.publishedSubtitle')}
        </p>
      </div>
      <Button asChild variant="outline" className="w-full justify-center sm:w-auto">
        <Link to="/courses">
          {t('home.viewFullCatalog')}
          <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        </Link>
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
  const [totalCourses, setTotalCourses] = useState(0);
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
        const featured = selectFeaturedCourses(res);
        setFeaturedCourses(featured);
        setTotalCourses(res?.totalCourses ?? featured.length);
        setLoadError(false);
      })
      .catch(() => {
        if (!active) return;
        setFeaturedCourses([]);
        setTotalCourses(0);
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
      <HeroSection
        userToken={userToken}
        courseCount={totalCourses}
        isRtl={isRtl}
        formatCount={formatCount}
        t={t}
      />

      <ContinueLearningSection
        userToken={userToken}
        currentUser={currentUser}
        formatCount={formatCount}
        t={t}
      />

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
