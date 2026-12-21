/**
 * @file Home landing page for route `/` (public access).
 * Showcases the hero preview, up to three featured courses, and platform workflow steps.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckSquareOffset, ShieldCheck } from '@phosphor-icons/react';
import { coursesAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { HeroWorkspacePreview } from '../components/HeroWorkspacePreview';
import heroStudioImg from '../assets/hero-studio.jpg';

const CARD_ACCENTS = [
  { topBar: 'bg-[#0D9488]', pill: 'bg-[#CCFBF1] text-[#0F766E]' },
  { topBar: 'bg-[#D97706]', pill: 'bg-[#FEF3C7] text-[#92400E]' },
  { topBar: 'bg-[#0284C7]', pill: 'bg-[#E0F2FE] text-[#0369A1]' },
];

/**
 * Normalizes API course list shapes and caps featured cards to three items.
 * @param {Array|Object} res - Raw response from `coursesAPI.getAll`.
 * @returns {Array<Object>} Up to three featured course records.
 */
const normalizeFeaturedCourses = (res) => {
  const list = Array.isArray(res) ? res : res.courses ?? res.data ?? [];
  return list.slice(0, 3);
};

/**
 * Builds localized workflow step descriptors for the onboarding section.
 * @param {Function} t - Translation function.
 * @returns {Array<Object>} Ordered workflow step card configs.
 */
const buildWorkflowSteps = (t) => [
  {
    step: '01',
    badgeClass: 'bg-[#CCFBF1] text-[#0F766E] ring-[#99F6E4]',
    borderAccent: 'border-t-[#0D9488]',
    title: t('home.step1Title'),
    description: t('home.step1Body'),
  },
  {
    step: '02',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E] ring-[#FDE68A]',
    borderAccent: 'border-t-[#D97706]',
    title: t('home.step2Title'),
    description: t('home.step2Body'),
  },
  {
    step: '03',
    badgeClass: 'bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]',
    borderAccent: 'border-t-[#059669]',
    title: t('home.step3Title'),
    description: t('home.step3Body'),
  },
];

/**
 * Displays key platform highlights below the hero actions.
 * @param {Object} props
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Hero specification list.
 */
const HeroSpecs = ({ t }) => (
  <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-[#1E6466] pt-6">
    <div>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-[#99F6E4]">
        <BookOpen size={14} aria-hidden="true" className="text-[#F59E0B]" />
        {t('home.specStructureLabel')}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-white">
        {t('home.specStructureValue')}
      </dd>
    </div>
    <div>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-[#99F6E4]">
        <CheckSquareOffset size={14} aria-hidden="true" className="text-[#2DD4BF]" />
        {t('home.specProgressLabel')}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-white">
        {t('home.specProgressValue')}
      </dd>
    </div>
    <div>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-[#99F6E4]">
        <ShieldCheck size={14} aria-hidden="true" className="text-[#F59E0B]" />
        {t('home.specPermissionsLabel')}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-white">
        {t('home.specPermissionsValue')}
      </dd>
    </div>
  </dl>
);

/**
 * Renders the top hero banner and interactive workspace preview.
 * @param {Object} props
 * @param {string|null} props.userToken - Auth token controlling secondary CTA destination.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Hero section.
 */
const HeroSection = ({ userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken ? t('home.viewAccount') : t('home.createStudent');

  return (
    <section className="relative overflow-hidden border-b border-[#1E6466] bg-[#0B3B3C] text-white">
      <img
        src={heroStudioImg}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#071E1F]/78 via-[#0B3B3C]/68 to-[#071E1F]/88"
      />
      <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20 lg:px-8">
        <div className="lg:col-span-6">
          <h1 className="font-display text-4xl font-bold tracking-[-0.025em] text-white sm:text-5xl ltr:lg:leading-[1.12] rtl:leading-[1.38]">
            {t('home.heroTitle')}
          </h1>
          <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-[#CCFBF1]/90 sm:text-lg">
            {t('home.heroBody')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/courses"
              className="inline-flex items-center gap-2 rounded-lg bg-[#F59E0B] px-5 py-3 text-sm font-bold text-[#0B3B3C] transition-colors hover:bg-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B3B3C]"
            >
              {t('home.browseCourses')}
              <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
            </Link>
            <Link
              to={secondaryTo}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2DD4BF]/50 bg-[#114B4D] px-5 py-3 text-sm font-semibold text-[#CCFBF1] transition-colors hover:border-[#2DD4BF] hover:bg-[#155E61] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
            >
              {secondaryLabel}
            </Link>
          </div>

          <HeroSpecs t={t} />
        </div>

        <div className="lg:col-span-6">
          <HeroWorkspacePreview />
        </div>
      </div>
    </section>
  );
};

/**
 * Renders a single featured course summary card.
 * @param {Object} props
 * @param {Object} props.course - Course record to preview.
 * @param {number} props.idx - Card position used to cycle accent palettes.
 * @param {string|null} props.userToken - Auth token controlling CTA wording.
 * @param {Function} props.formatCount - Pluralized count formatter.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Featured course card.
 */
const FeaturedCourseCard = ({ course, idx, userToken, formatCount, t }) => {
  const id = course._id || course.id;
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const accent = CARD_ACCENTS[idx % CARD_ACCENTS.length];
  const ctaLabel = userToken ? t('home.openCourse') : t('home.signInToView');

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md">
      <div>
        <div className={`h-1.5 w-full ${accent.topBar}`} />
        <div className="p-6">
          <span className={`inline-block rounded-md px-2.5 py-1 font-mono-tabular text-xs font-semibold ${accent.pill}`}>
            {formatCount(moduleCount, 'module')}
          </span>
          <h3 className="mt-3 text-start font-display text-lg font-semibold leading-snug text-[#0D2E2F]">
            <bdi>{course.title}</bdi>
          </h3>
          <p className="mt-2 line-clamp-3 text-start text-sm leading-relaxed text-[#335C5D]">
            <bdi>{course.description}</bdi>
          </p>
        </div>
      </div>

      <div className="border-t border-[#CCFBF1] bg-[#F0FDFA]/50 px-6 py-3">
        <Link
          to={`/course/${id}`}
          className="inline-flex min-h-[40px] items-center gap-1.5 py-1.5 text-sm font-semibold text-[#0F766E] hover:text-[#0B3B3C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          {ctaLabel}
          <ArrowRight size={14} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        </Link>
      </div>
    </article>
  );
};

/**
 * Renders loading skeletons, offline fallback, or featured course cards.
 * @param {Object} props
 * @param {boolean} props.loading - Whether featured courses are loading.
 * @param {Array<Object>} props.courses - Featured course records.
 * @param {string|null} props.userToken - Auth token forwarded to cards.
 * @param {Function} props.formatCount - Pluralized count formatter.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Featured courses grid or fallback state.
 */
const FeaturedCoursesGrid = ({ loading, courses, userToken, formatCount, t }) => {
  if (loading) {
    return (
      <div className="mt-6 grid gap-5 md:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <div key={item} className="h-44 animate-pulse rounded-xl border border-[#99F6E4] bg-white p-6" />
        ))}
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-[#99F6E4] bg-white p-8 text-center">
        <p className="text-sm text-[#335C5D]">{t('home.offlineNote')}</p>
        <Link
          to="/courses"
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
        >
          {t('home.openCatalog')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6 grid gap-5 md:grid-cols-3">
      {courses.map((course, idx) => (
        <FeaturedCourseCard
          key={course._id || course.id}
          course={course}
          idx={idx}
          userToken={userToken}
          formatCount={formatCount}
          t={t}
        />
      ))}
    </div>
  );
};

/**
 * Renders the published courses preview section with catalog link.
 * @param {Object} props
 * @param {boolean} props.loading - Whether featured courses are loading.
 * @param {Array<Object>} props.courses - Featured course records.
 * @param {string|null} props.userToken - Auth token forwarded to cards.
 * @param {Function} props.formatCount - Pluralized count formatter.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Featured catalog section.
 */
const FeaturedCatalogSection = ({ loading, courses, userToken, formatCount, t }) => (
  <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#99F6E4] pb-5">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
          {t('home.publishedTitle')}
        </h2>
        <p className="mt-1 text-sm text-[#335C5D]">{t('home.publishedSubtitle')}</p>
      </div>
      <Link
        to="/courses"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#CCFBF1] px-4 py-2 text-sm font-semibold text-[#0F766E] transition-colors hover:bg-[#99F6E4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        {t('home.viewFullCatalog')}
        <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
      </Link>
    </div>

    <FeaturedCoursesGrid
      loading={loading}
      courses={courses}
      userToken={userToken}
      formatCount={formatCount}
      t={t}
    />
  </section>
);

/**
 * Renders the three-step platform workflow overview.
 * @param {Object} props
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Workflow section.
 */
const WorkflowSection = ({ t }) => {
  const workflowSteps = buildWorkflowSteps(t);

  return (
    <section className="border-t border-[#99F6E4] bg-white">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
            {t('home.howTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#335C5D]">{t('home.howSubtitle')}</p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {workflowSteps.map((item) => (
            <div
              key={item.step}
              className={`rounded-xl border border-[#CCFBF1] border-t-4 ${item.borderAccent} bg-[#F0FDFA]/45 p-6 sm:p-7`}
            >
              <span
                className={`inline-flex rounded-md px-2.5 py-1 font-mono-tabular text-xs font-bold ring-1 ${item.badgeClass}`}
              >
                {item.step}
              </span>
              <h3 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#335C5D]">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

/**
 * Renders the public Home landing page and fetches up to three featured courses.
 * @returns {JSX.Element} Home page layout.
 */
export const Home = () => {
  const { userToken } = useAuth();
  const { t, formatCount } = useLanguage();
  const [featuredCourses, setFeaturedCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);

  useEffect(() => {
    // Guard async state updates if the user navigates away before the fetch settles.
    let active = true;
    coursesAPI
      .getAll(1, 3, '')
      .then((res) => {
        if (active) setFeaturedCourses(normalizeFeaturedCourses(res));
      })
      .catch(() => {
        // Degrade silently to the offline empty state instead of blocking the landing page.
        if (active) setFeaturedCourses([]);
      })
      .finally(() => {
        if (active) setLoadingCourses(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <HeroSection userToken={userToken} t={t} />
      <FeaturedCatalogSection
        loading={loadingCourses}
        courses={featuredCourses}
        userToken={userToken}
        formatCount={formatCount}
        t={t}
      />
      <WorkflowSection t={t} />
    </div>
  );
};
