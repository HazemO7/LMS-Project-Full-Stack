/**
 * @file Instructor Studio dashboard for route `/instructor`.
 * Protected for `super_admin`, `admin`, and `instructor` roles; admins can toggle `mine`/`all` scope.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowsClockwise, ChalkboardTeacher, Plus } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { isAdminOrSuper } from '../utils/roleUtils';
import { InstructorKpiGrid } from '../components/instructor/InstructorKpiGrid';
import { PendingGradingInbox } from '../components/instructor/PendingGradingInbox';
import { InstructorCoursesPanel } from '../components/instructor/InstructorCoursesPanel';
import { useInstructorDashboard } from '../components/instructor/useInstructorDashboard';

/**
 * Toggle button group allowing admins to switch between owned and all courses.
 * @param {Object} props
 * @param {'mine'|'all'} props.scope - Active dashboard data scope.
 * @param {Function} props.onScopeChange - Callback invoked when scope changes.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Scope selector group.
 */
const ScopeToggle = ({ scope, onScopeChange, t }) => {
  const mineClass =
    scope === 'mine'
      ? 'bg-[#F59E0B] text-[#0B3B3C] font-bold'
      : 'text-[#CCFBF1] hover:bg-[#1E6466]/60 hover:text-white';
  const allClass =
    scope === 'all'
      ? 'bg-[#F59E0B] text-[#0B3B3C] font-bold'
      : 'text-[#CCFBF1] hover:bg-[#1E6466]/60 hover:text-white';

  return (
    <div
      role="group"
      aria-label={t('instructor.scopeAria')}
      className="inline-flex rounded-lg border border-[#1E6466] bg-[#114B4D] p-1"
    >
      <button
        type="button"
        aria-pressed={scope === 'mine'}
        onClick={() => onScopeChange('mine')}
        className={`inline-flex min-h-[38px] items-center rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${mineClass}`}
      >
        {t('instructor.scopeMine')}
      </button>
      <button
        type="button"
        aria-pressed={scope === 'all'}
        onClick={() => onScopeChange('all')}
        className={`inline-flex min-h-[38px] items-center rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] ${allClass}`}
      >
        {t('instructor.scopeAll')}
      </button>
    </div>
  );
};

/**
 * Renders the studio hero header with role badge, optional scope toggle, refresh, and create CTA.
 * @param {Object} props
 * @param {string} [props.callerRole] - Authenticated user's role key.
 * @param {boolean} props.canUseAllScope - Whether the caller can inspect all platform courses.
 * @param {'mine'|'all'} props.scope - Active dashboard scope.
 * @param {Function} props.onScopeChange - Callback invoked on scope switch.
 * @param {boolean} props.isRefreshing - Whether dashboard or grading inbox slices are loading.
 * @param {Function} props.onRefresh - Triggers a refresh across all studio slices.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Instructor studio header section.
 */
const StudioHeroHeader = ({ callerRole, canUseAllScope, scope, onScopeChange, isRefreshing, onRefresh, t }) => (
  <section className="ocean-grid-bg border-b border-[#1E6466] text-white">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#114B4D] text-[#F59E0B] ring-1 ring-[#F59E0B]/40">
          <ChalkboardTeacher size={28} weight="duotone" aria-hidden="true" />
        </div>
        <div className="text-start">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {t('instructor.title')}
            </h1>
            <span className="rounded-md bg-[#F59E0B] px-2 py-0.5 text-xs font-bold text-[#0B3B3C]">
              {t(`role.${callerRole || 'instructor'}`)}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#CCFBF1]/85">
            {canUseAllScope ? t('instructor.adminSubtitle') : t('instructor.subtitle')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {canUseAllScope && (
          <ScopeToggle scope={scope} onScopeChange={onScopeChange} t={t} />
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#1E6466] bg-[#114B4D] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E6466] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] disabled:cursor-not-allowed disabled:opacity-65"
        >
          <ArrowsClockwise
            size={16}
            weight="bold"
            aria-hidden="true"
            className={isRefreshing ? 'animate-spin' : ''}
          />
          {t('instructor.refreshBtn')}
        </button>
        <Link
          to="/course/new"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-sm font-bold text-[#0B3B3C] transition-colors hover:bg-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
        >
          <Plus size={16} weight="bold" aria-hidden="true" />
          {t('nav.createCourse')}
        </Link>
      </div>
    </div>
  </section>
);

/**
 * Safely extracts KPI, course, and pagination fields from the dashboard payload.
 * @param {Object|null} dashboard - Normalized dashboard response.
 * @returns {{ kpis: Object|null, courses: Array<Object>, pagination: Object|null }} Slice defaults.
 */
const getDashboardSlice = (dashboard) => ({
  kpis: dashboard ? dashboard.kpis : null,
  courses: dashboard ? dashboard.courses : [],
  pagination: dashboard ? dashboard.pagination : null,
});

/**
 * Safely extracts items and pagination fields from the pending submissions payload.
 * @param {Object|null} pendingData - Normalized pending grading response.
 * @returns {{ items: Array<Object>, pagination: Object|null }} Slice defaults.
 */
const getPendingSlice = (pendingData) => ({
  items: pendingData ? pendingData.items : [],
  pagination: pendingData ? pendingData.pagination : null,
});

/**
 * Renders the Instructor Studio with KPIs, pending grading inbox, and course management list.
 * @returns {JSX.Element} Instructor dashboard layout.
 */
export const InstructorDashboard = () => {
  const { currentUser } = useAuth();
  const { lang, t, formatCount, tServer } = useLanguage();
  // Only admin/super_admin roles may broaden the dashboard beyond their own courses.
  const canUseAllScope = isAdminOrSuper(currentUser);
  const studio = useInstructorDashboard({ canUseAllScope });
  // Combine both slice loading states so the header refresh control reflects all active requests.
  const isRefreshing = studio.dashboardLoading || studio.pendingLoading;
  const dash = getDashboardSlice(studio.dashboard);
  const pending = getPendingSlice(studio.pendingData);

  return (
    <div>
      <StudioHeroHeader
        callerRole={currentUser?.role}
        canUseAllScope={canUseAllScope}
        scope={studio.scope}
        onScopeChange={studio.setScope}
        isRefreshing={isRefreshing}
        onRefresh={studio.refreshAll}
        t={t}
      />

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <InstructorKpiGrid
          kpis={dash.kpis}
          scope={studio.scope}
          loading={studio.dashboardLoading}
          t={t}
        />

        <PendingGradingInbox
          courseFilter={studio.courseFilter}
          onCourseFilterChange={studio.setCourseFilter}
          courseOptions={studio.courseOptions}
          items={pending.items}
          pagination={pending.pagination}
          loading={studio.pendingLoading}
          error={studio.pendingError}
          onRetry={studio.retryPending}
          onPageChange={studio.setPendingPage}
          lang={lang}
          t={t}
          tServer={tServer}
        />

        <InstructorCoursesPanel
          scope={studio.scope}
          statusFilter={studio.statusFilter}
          onStatusChange={studio.setStatusFilter}
          kpis={dash.kpis}
          courses={dash.courses}
          pagination={dash.pagination}
          loading={studio.dashboardLoading}
          error={studio.dashboardError}
          onRetry={studio.retryDashboard}
          onPageChange={studio.setCoursesPage}
          lang={lang}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      </div>
    </div>
  );
};
