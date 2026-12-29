/**
 * @file Header banner, student view tabs, summary pill, and active search filter chip for the courses page.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { resolveTabFromKey } from './catalogHelpers';

const CoursesSearchForm = ({ searchInput, searchQuery, onInputChange, onSubmit, onClear, t }) => (
  <form onSubmit={onSubmit} className="flex w-full items-center gap-2 sm:w-auto">
    <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none lg:w-80">
      <MagnifyingGlass
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-muted"
      />
      <Input
        id="courses-search-input"
        name="search"
        type="text"
        aria-label={t('courses.searchAria')}
        placeholder={t('courses.searchPlaceholder')}
        value={searchInput}
        onChange={(e) => onInputChange(e.target.value)}
        className="ps-9 pe-11"
      />
      {(searchInput || searchQuery) && (
        <button
          type="button"
          onClick={onClear}
          aria-label={t('courses.clearSearch')}
          className="absolute top-1/2 end-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xs text-ink-muted transition-colors hover:bg-recessed hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
    <Button type="submit" variant="default" className="shrink-0">
      {t('courses.searchBtn')}
    </Button>
  </form>
);

/**
 * Renders the courses catalog header with tab-specific title, search form, and optional create-course button.
 *
 * @param {object} props Component props.
 * @param {'all'|'enrolled'} props.activeTab Active catalog tab.
 * @param {string} props.searchInput Controlled search input value.
 * @param {string} props.searchQuery Committed trimmed search query.
 * @param {boolean} props.canCreate Whether the user can create a new course.
 * @param {Function} props.onInputChange Handler for search input text changes.
 * @param {Function} props.onSearch Form submit handler that commits the search immediately.
 * @param {Function} props.onClearSearch Handler to clear both input and committed search query.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Courses header section.
 */
export const CoursesHeader = ({
  activeTab,
  searchInput,
  searchQuery,
  summaryText = '',
  canCreate,
  isAuthenticated = false,
  onInputChange,
  onSearch,
  onClearSearch,
  t,
}) => {
  const titleKey = activeTab === 'enrolled' ? 'courses.enrolledTitle' : 'courses.catalogTitle';
  const subKey =
    activeTab === 'enrolled'
      ? 'courses.enrolledSubtitle'
      : isAuthenticated
        ? 'courses.catalogSubtitleAuthed'
        : 'courses.catalogSubtitle';

  const wayfindingKey =
    activeTab === 'enrolled' ? 'courses.wayfindingEnrolled' : 'courses.wayfindingCatalog';

  return (
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-9 lg:px-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 font-mono-tabular text-xs text-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-cobalt" aria-hidden="true" />
              <span dir="ltr">{t(wayfindingKey)}</span>
              {summaryText && <span dir="auto">// {summaryText}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {t(titleKey)}
              </h1>
              {summaryText && (
                <Badge variant="cobalt" className="font-mono-tabular px-2.5 py-0.5">
                  {summaryText}
                </Badge>
              )}
            </div>
            <p className="mt-1.5 max-w-xl text-sm text-ink-secondary">{t(subKey)}</p>
          </div>

          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center lg:w-auto">
            {activeTab === 'all' && (
              <CoursesSearchForm
                searchInput={searchInput}
                searchQuery={searchQuery}
                onInputChange={onInputChange}
                onSubmit={onSearch}
                onClear={onClearSearch}
                t={t}
              />
            )}

            {canCreate && (
              <Button asChild variant="default" className="shrink-0">
                <Link to="/course/new">
                  <Plus size={16} weight="bold" aria-hidden="true" />
                  {t('nav.createCourse')}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

const StudentTabButtons = ({ activeTab, enrolledCount, onTabChange, t }) => {
  const handleTabKeyDown = (e) => {
    // Match roving keyboard navigation to the rendered RTL or LTR tab order.
    const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const targetTab = resolveTabFromKey(e.key, activeTab, isRtl);
    if (!targetTab) return;
    e.preventDefault();
    onTabChange(targetTab);
    document.getElementById(targetTab === 'all' ? 'tab-all' : 'tab-enrolled')?.focus();
  };

  const tabClass = (isSelected) =>
    `min-h-11 rounded-xs px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-cobalt ${
      isSelected
        ? 'bg-surface text-cobalt-ink ring-1 ring-mountain shadow-[0_1px_3px_rgba(15,23,42,0.10)] dark:bg-elevated dark:text-cobalt-ink'
        : 'text-ink-secondary hover:text-ink'
    }`;

  return (
    <div
      role="tablist"
      aria-label={t('courses.viewsAria')}
      onKeyDown={handleTabKeyDown}
      className="inline-flex rounded-sm border border-mountain bg-recessed p-1"
    >
      <button
        id="tab-all"
        type="button"
        role="tab"
        aria-selected={activeTab === 'all'}
        aria-controls="courses-tabpanel"
        onClick={() => onTabChange('all')}
        className={tabClass(activeTab === 'all')}
      >
        {t('courses.tabAll')}
      </button>
      <button
        id="tab-enrolled"
        type="button"
        role="tab"
        aria-selected={activeTab === 'enrolled'}
        aria-controls="courses-tabpanel"
        onClick={() => onTabChange('enrolled')}
        className={`inline-flex items-center gap-1.5 ${tabClass(activeTab === 'enrolled')}`}
      >
        {t('courses.tabEnrolled')}
        <Badge
          variant={activeTab === 'enrolled' ? 'cobalt' : 'default'}
          className="px-1.5 py-0 font-mono-tabular"
        >
          {enrolledCount}
        </Badge>
      </button>
    </div>
  );
};

/**
 * Renders the student catalog tab bar ("All" / "Enrolled") alongside the localized result count pill.
 *
 * @param {object} props Component props.
 * @param {boolean} props.isStudent Whether to show the student All/Enrolled tablist.
 * @param {'all'|'enrolled'} props.activeTab Currently selected tab.
 * @param {number} props.enrolledCount Number of courses the student is enrolled in.
 * @param {string} props.summaryText Pre-formatted summary label for the right/end badge.
 * @param {Function} props.onTabChange Handler invoked with the next tab ID.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Tabs and summary bar.
 */
export const CoursesTabsBar = ({
  isStudent,
  activeTab,
  enrolledCount,
  summaryText,
  onTabChange,
  sortBy = 'default',
  onSortChange,
  showSort = false,
  t,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-4">
    {isStudent ? (
      <StudentTabButtons
        activeTab={activeTab}
        enrolledCount={enrolledCount}
        onTabChange={onTabChange}
        t={t}
      />
    ) : (
      <div />
    )}

    <div className="flex flex-wrap items-center gap-2.5">
      {showSort && onSortChange && (
        <select
          aria-label={t('courses.sortAria')}
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value)}
          className="min-h-10 cursor-pointer rounded-sm border border-mountain bg-surface px-3 py-1.5 text-xs font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-strong focus-visible:outline-2 focus-visible:outline-cobalt sm:min-h-9"
        >
          <option value="default">{t('courses.sortDefault')}</option>
          <option value="most_modules">{t('courses.sortMostModules')}</option>
          <option value="title_asc">{t('courses.sortTitleAsc')}</option>
        </select>
      )}

      {summaryText && (
        <Badge variant="default" className="px-3 py-1 font-medium tabular-nums">
          {summaryText}
        </Badge>
      )}
    </div>
  </div>
);

/**
 * Renders a dismissible chip showing the currently committed catalog search query.
 *
 * @param {object} props Component props.
 * @param {string} props.searchQuery Active trimmed search query; nothing renders when empty.
 * @param {Function} props.onClear Handler that clears the active search filter.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element|null} Active filter chip row, or `null` when no search is active.
 */
export const ActiveSearchChip = ({ searchQuery, onClear, t }) => {
  if (!searchQuery) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-ink-secondary">{t('admin.activeFiltersLabel')}</span>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xs border border-valley-line bg-cobalt-soft px-3 py-1 text-xs font-semibold text-cobalt-ink transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-cobalt sm:min-h-9 dark:hover:brightness-110"
      >
        <span>{t('common.activeSearch', { query: searchQuery })}</span>
        <X size={13} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
};
