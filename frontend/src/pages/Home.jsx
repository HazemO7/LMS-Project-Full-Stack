/**
 * @file Home landing page for route `/` (public access).
 * Folded Sheet — Architectural Ribbon Overdrive:
 *  1. Panoramic hero + interactive 4-facet Miura-fold ribbon
 *  2. Published courses architectural index rows + instant public Syllabus Overview drawer
 *  3. Asymmetric Role Architecture band (Radix Tabs: Learner Flow / Instructor Studio)
 *  4. Grounded capabilities FAQ (native details/summary)
 *  5. Obsidian closing band
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowClockwise,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import miuraSheetTile from '@/assets/miura-sheet-tile.webp';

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

const getInstructorName = (course) => {
  if (!course?.instructor) return '';
  if (typeof course.instructor === 'string') return course.instructor;
  return course.instructor.name || course.instructor.fullName || '';
};

const HeroBackdrop = () => (
  <>
    <div
      aria-hidden="true"
      className="hero-miura-bg pointer-events-none absolute inset-0 dark:hidden"
      style={{ backgroundImage: `url(${miuraSheetTile})` }}
    />
    <div
      aria-hidden="true"
      className="hero-ambient-glow pointer-events-none absolute inset-0"
    />
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 720"
      preserveAspectRatio="xMidYMin slice"
      fill="none"
      className="hero-fold-fade pointer-events-none absolute inset-0 h-full w-full dark:hidden rtl:-scale-x-100"
    >
      <polygon points="880,0 1440,0 1440,540 1080,310" fill="#EFEFEC" fillOpacity="0.45" />
      <polygon points="0,460 540,720 0,720" fill="#E5EFF9" fillOpacity="0.28" />
      <path d="M880 0L1080 310L1440 540" stroke="#C6C6BE" strokeOpacity="0.7" strokeWidth="1" />
      <path d="M1080 310L1440 120" stroke="#C9A131" strokeOpacity="0.38" strokeWidth="1.1" />
      <path d="M0 460L540 720" stroke="#1E4D7B" strokeOpacity="0.18" strokeWidth="1" />
    </svg>
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 720"
      preserveAspectRatio="xMidYMin slice"
      fill="none"
      className="hero-fold-fade pointer-events-none absolute inset-0 hidden h-full w-full dark:block rtl:-scale-x-100"
    >
      <polygon points="840,0 1440,0 1440,460 1050,290" fill="#131823" />
      <polygon points="1050,290 1440,460 1440,720 760,720" fill="#10141D" />
      <polygon points="0,440 520,720 0,720" fill="#111620" />
      <path d="M840 0L1050 290L1440 460" stroke="#2D3648" strokeOpacity="0.85" strokeWidth="1" />
      <path d="M1050 290L1440 110" stroke="#DFB94C" strokeOpacity="0.34" strokeWidth="1.1" />
      <path d="M0 440L520 720" stroke="#8BC0F5" strokeOpacity="0.18" strokeWidth="1" />
    </svg>
  </>
);

const HeroSpecStrip = ({ t }) => (
  <dl className="mt-9 grid grid-cols-1 gap-4 border-t border-mountain pt-5 sm:grid-cols-3 lg:mt-11">
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-ink-muted">
        <BookOpen size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-gold-ink dark:text-gold" />
        {t('home.specStructureLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-ink">{t('home.specStructureValue')}</dd>
    </div>
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-ink-muted">
        <CheckSquareOffset size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-valley-ink" />
        {t('home.specProgressLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-ink">{t('home.specProgressValue')}</dd>
    </div>
    <div>
      <dt className="flex items-center gap-2 text-xs font-medium text-ink-muted">
        <ShieldCheck size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-gold-ink dark:text-gold" />
        {t('home.specPermissionsLabel')}
      </dt>
      <dd className="mt-1 ps-6 text-sm font-semibold text-ink">{t('home.specPermissionsValue')}</dd>
    </div>
  </dl>
);

const HeroSection = ({ userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');

  return (
    <section className="relative overflow-hidden border-b border-mountain bg-canvas">
      <HeroBackdrop />
      <div className="relative z-10 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <h1 className="font-display text-3xl font-bold text-ink text-balance sm:text-4xl lg:text-5xl ltr:tracking-[-0.025em] ltr:leading-[1.08] rtl:leading-[1.28]">
              {t('home.heroTitle')}
            </h1>
            <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-ink-secondary text-pretty sm:text-base">
              {t('home.heroBody')}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="border-0 chamfer-cta">
                <Link to="/courses">
                  {t('home.browseCourses')}
                  <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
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

const SyllabusModulesBody = ({ modules, populatedModules, formatCount, t }) => {
  if (modules.length === 0) {
    return (
      <div className="mt-2.5 rounded-sm border border-mountain bg-recessed p-4">
        <p className="text-sm font-semibold text-ink">{t('home.upcomingSyllabus')}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          {t('home.upcomingSyllabusNote')}
        </p>
      </div>
    );
  }
  if (populatedModules.length === 0) {
    return (
      <div className="mt-2.5 rounded-sm border border-mountain bg-recessed p-4">
        <p className="tabular-nums text-sm font-semibold text-ink">
          {formatCount(modules.length, 'module')}
        </p>
      </div>
    );
  }
  return (
    <ol className="mt-2.5 divide-y divide-mountain rounded-sm border border-mountain bg-surface">
      {populatedModules.map((mod, index) => {
        const lessonCount = Array.isArray(mod.lessons) ? mod.lessons.length : null;
        return (
          <li
            key={mod._id || mod.id || index}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="font-mono-tabular text-xs font-semibold text-ink-muted">
                {index + 1}.
              </span>
              <span dir="auto" className="truncate text-sm font-medium text-ink ltr:text-left rtl:text-right">
                {mod.title}
              </span>
            </span>
            {lessonCount !== null && (
              <span className="shrink-0 tabular-nums text-xs text-ink-muted">
                {formatCount(lessonCount, 'lesson')}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
};

const getSyllabusOverviewMeta = (course, userToken, t) => {
  const id = course._id || course.id;
  const modules = Array.isArray(course.modules) ? course.modules : [];
  const populatedModules = modules.filter(
    (mod) => typeof mod === 'object' && mod !== null && Boolean(mod.title)
  );
  return {
    title: course.title || t('home.untitledCourse'),
    modules,
    populatedModules,
    instructorName: getInstructorName(course),
    ctaTo: userToken ? `/course/${id}` : '/login',
    ctaState: userToken ? undefined : { from: { pathname: `/course/${id}` } },
    ctaLabel: userToken ? t('home.openCourse') : t('home.signInToEnroll'),
  };
};

const SyllabusDrawerHeader = ({ meta, formatCount, t }) => (
  <SheetHeader className="border-b border-mountain pb-4">
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={meta.modules.length > 0 ? 'gold' : 'default'}>
        <span className="tabular-nums">{formatCount(meta.modules.length, 'module')}</span>
      </Badge>
      {meta.instructorName && (
        <span className="text-xs text-ink-muted">
          {t('home.instructorLabel')}:{' '}
          <span dir="auto" className="font-medium text-ink">
            {meta.instructorName}
          </span>
        </span>
      )}
    </div>
    <SheetTitle dir="auto" className="break-words pt-2 text-lg leading-snug ltr:text-left rtl:text-right">
      {meta.title}
    </SheetTitle>
    <SheetDescription className="sr-only">{t('home.syllabusOverview')}</SheetDescription>
  </SheetHeader>
);

const SyllabusOverviewDrawer = ({ course, open, onOpenChange, userToken, isRtl, formatCount, t }) => {
  if (!course) return null;
  const meta = getSyllabusOverviewMeta(course, userToken, t);
  const closeDrawer = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isRtl ? 'start' : 'end'}
        closeLabel={t('home.closeOverview')}
        className="w-[min(30rem,94vw)] justify-between overflow-y-auto p-6"
      >
        <div className="space-y-5">
          <SyllabusDrawerHeader meta={meta} formatCount={formatCount} t={t} />
          {course.description && (
            <p dir="auto" className="break-words text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right">
              {course.description}
            </p>
          )}
          <div>
            <h3 className="text-xs font-semibold text-ink">{t('home.modulesIncluded')}</h3>
            <SyllabusModulesBody
              modules={meta.modules}
              populatedModules={meta.populatedModules}
              formatCount={formatCount}
              t={t}
            />
          </div>
        </div>

        <div className="border-t border-mountain pt-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button asChild className="flex-1">
              <Link to={meta.ctaTo} state={meta.ctaState} onClick={closeDrawer}>
                {meta.ctaLabel}
                <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
              </Link>
            </Button>
            <Button type="button" variant="outline" onClick={closeDrawer}>
              {t('home.closeOverview')}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

const CourseIndexRows = ({
  loading,
  loadError,
  onRetry,
  courses,
  userToken,
  formatCount,
  onPreviewCourse,
  t,
}) => {
  if (loading) {
    return (
      <div
        aria-busy="true"
        className="mt-6 divide-y divide-mountain border-y border-mountain bg-surface"
      >
        {[1, 2, 3].map((row) => (
          <div
            key={row}
            className="grid min-h-[124px] items-center gap-4 px-5 py-6 sm:px-6 lg:grid-cols-12"
          >
            <div className="space-y-2.5 lg:col-span-7">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <div className="flex flex-wrap gap-2.5 lg:col-span-5 lg:justify-end">
              <Skeleton className="h-11 w-36" />
              <Skeleton className="h-11 w-36" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="mt-6 rounded-sm border border-danger-border bg-danger-bg p-6 sm:flex sm:items-center sm:justify-between sm:gap-6"
      >
        <div>
          <h3 className="font-display text-base font-bold text-danger">
            {t('home.loadErrorTitle')}
          </h3>
          <p className="mt-1 text-sm text-ink-secondary">{t('home.loadErrorBody')}</p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-0 sm:shrink-0">
          <Button type="button" variant="outline" onClick={onRetry}>
            <ArrowClockwise size={15} aria-hidden="true" />
            {t('home.retryBtn')}
          </Button>
          <Button asChild variant="secondary">
            <Link to="/courses">{t('home.openCatalog')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="mt-6 rounded-sm border border-mountain bg-surface p-8 text-center">
        <p className="text-sm text-ink-secondary">{t('home.offlineNote')}</p>
        <Button asChild className="mt-4">
          <Link to="/courses">{t('home.openCatalog')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6 divide-y divide-mountain border-y border-mountain bg-surface">
      {courses.map((course) => {
        const id = course._id || course.id;
        const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
        const title = course.title || t('home.untitledCourse');
        const actionTo = userToken ? `/course/${id}` : '/login';
        const actionState = userToken ? undefined : { from: { pathname: `/course/${id}` } };
        const actionLabel = userToken ? t('home.openCourse') : t('home.signInToView');

        return (
          <article
            key={id}
            className="grid items-center gap-5 px-5 py-6 transition-colors hover:bg-recessed/55 sm:px-6 lg:grid-cols-12"
          >
            <div className="min-w-0 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant={moduleCount > 0 ? 'gold' : 'default'}>
                  <span className="tabular-nums">{formatCount(moduleCount, 'module')}</span>
                </Badge>
                {moduleCount === 0 && (
                  <span className="text-xs text-ink-muted">{t('home.upcomingSyllabus')}</span>
                )}
              </div>
              <h3
                dir="auto"
                className="mt-2.5 break-words font-display text-xl font-bold leading-snug text-ink ltr:text-left rtl:text-right"
              >
                {title}
              </h3>
              {course.description && (
                <p
                  dir="auto"
                  className="mt-1.5 line-clamp-2 max-w-[65ch] break-words text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
                >
                  {course.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 lg:col-span-5 lg:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => onPreviewCourse(course)}
              >
                {t('home.previewSyllabus')}
              </Button>
              <Button asChild variant="secondary">
                <Link to={actionTo} state={actionState}>
                  {actionLabel}
                </Link>
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
};

const RoleWorkflowCard = ({ rows, ctaTo, ctaLabel }) => (
  <div className="rounded-sm border border-mountain bg-surface p-6 sm:p-8">
    <div className="divide-y divide-mountain">
      {rows.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.title} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
            <Icon
              size={20}
              weight="duotone"
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-valley-ink"
            />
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
    <section className="border-y border-mountain bg-recessed">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <Tabs defaultValue="learner" className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
              {t('home.rolesHeading')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {t('home.rolesSubtitle')}
            </p>
            <TabsList className="mt-6 grid w-full grid-cols-2 border-strong bg-recessed">
              <TabsTrigger
                value="learner"
                className="cursor-pointer gap-1.5 data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:ring-1 data-[state=active]:ring-strong dark:data-[state=active]:bg-elevated"
              >
                <ClipboardText size={16} weight="duotone" aria-hidden="true" />
                {t('home.roleLearnerTab')}
              </TabsTrigger>
              <TabsTrigger
                value="instructor"
                className="cursor-pointer gap-1.5 data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:ring-1 data-[state=active]:ring-strong dark:data-[state=active]:bg-elevated"
              >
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

        <div className="divide-y divide-mountain border-y border-mountain bg-surface lg:col-span-8">
          {items.map((item) => (
            <details key={item.q} className="group px-5 py-1 sm:px-6">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-valley-ink sm:text-base [&::-webkit-details-marker]:hidden">
                <span>{item.q}</span>
                <CaretDown
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-ink-muted transition-transform duration-150 group-open:rotate-180"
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
    <section className="border-t border-[#2D3340] bg-[#13161C] text-[#F3F3EE] dark:border-t-gold/40 dark:bg-[#0B0D11]">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center lg:px-8">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold text-[#F3F3EE] text-balance sm:text-3xl">
            {t('home.closingTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#C2C7D1] sm:text-base">
            {t('home.closingBody')}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Button asChild size="lg" className="border-0 chamfer-cta">
            <Link to="/courses">
              {t('home.browseCourses')}
              <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="border-[#636B7A] bg-[#181C24] text-[#F3F3EE] hover:bg-[#212632] hover:text-[#F3F3EE]"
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
      <div aria-hidden="true" className="miura-seam" />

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
