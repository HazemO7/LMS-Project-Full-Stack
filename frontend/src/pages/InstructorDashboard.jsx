/**
 * @file Instructor Studio dashboard for route `/instructor`.
 * Protected for `super_admin`, `admin`, and `instructor` roles; admins can toggle `mine`/`all` scope.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowsClockwise, ChalkboardTeacher, Plus } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getRoleBadgeClass, isAdminOrSuper } from '../utils/roleUtils';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
      ? 'bg-surface text-cobalt-ink shadow-xs ring-1 ring-mountain dark:bg-elevated'
      : 'text-ink-secondary hover:text-ink';
  const allClass =
    scope === 'all'
      ? 'bg-surface text-cobalt-ink shadow-xs ring-1 ring-mountain dark:bg-elevated'
      : 'text-ink-secondary hover:text-ink';

  return (
    <div
      role="group"
      aria-label={t('instructor.scopeAria')}
      className="grid w-full grid-cols-2 rounded-sm border border-mountain bg-recessed p-1 sm:inline-flex sm:w-auto"
    >
      <button
        type="button"
        aria-pressed={scope === 'mine'}
        onClick={() => onScopeChange('mine')}
        className={`inline-flex min-h-11 items-center justify-center rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:min-h-9 ${mineClass}`}
      >
        {t('instructor.scopeMine')}
      </button>
      <button
        type="button"
        aria-pressed={scope === 'all'}
        onClick={() => onScopeChange('all')}
        className={`inline-flex min-h-11 items-center justify-center rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:min-h-9 ${allClass}`}
      >
        {t('instructor.scopeAll')}
      </button>
    </div>
  );
};

/**
 * Renders the studio architectural header with role badge, optional scope toggle, refresh, and create CTA.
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
const StudioHeroHeader = ({ callerRole, canUseAllScope, scope, onScopeChange, isRefreshing, onRefresh, t }) => {
  const roleKey = callerRole || 'instructor';
  return (
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 py-7 sm:px-6 lg:flex-row lg:items-center lg:px-8">
        <div className="flex items-start gap-3.5 sm:items-center">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
            <ChalkboardTeacher size={24} weight="duotone" aria-hidden="true" />
          </div>
          <div className="min-w-0 text-start">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {t('instructor.title')}
              </h1>
              <Badge className={cn('border-0 ring-1', getRoleBadgeClass(roleKey))}>
                {t(`role.${roleKey}`)}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-ink-secondary">
              {canUseAllScope ? t('instructor.adminSubtitle') : t('instructor.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-2.5">
          {canUseAllScope && (
            <ScopeToggle scope={scope} onScopeChange={onScopeChange} t={t} />
          )}
          <Button
            type="button"
            variant="outline"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex-1 justify-center sm:flex-initial"
          >
            <ArrowsClockwise
              size={16}
              weight="bold"
              aria-hidden="true"
              className={isRefreshing ? 'animate-spin' : ''}
            />
            {t('instructor.refreshBtn')}
          </Button>
          <Button asChild variant="default" className="flex-1 justify-center sm:flex-initial">
            <Link to="/course/new">
              <Plus size={16} weight="bold" aria-hidden="true" />
              {t('nav.createCourse')}
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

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
