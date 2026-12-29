/**
 * @file Course catalog page for route `/courses` (public access).
 * Displays paginated, searchable courses with student enrollment tabs and authoring controls.
 */

import React, { useMemo, useState } from 'react';
import { coursesAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { canAuthorCourses, canManageCourse } from '../utils/roleUtils';
import { AlertBanner } from '../components/ui/AlertBanner';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Pagination } from '../components/ui/Pagination';
import {
  getCatalogSummaryText,
  getEmptyStateContent,
  sortCatalogCourses,
} from '../components/course/catalogHelpers';
import {
  useCatalogData,
  useCatalogState,
} from '../components/course/useCoursesCatalog';
import {
  ActiveSearchChip,
  CoursesHeader,
  CoursesTabsBar,
} from '../components/course/CoursesHeaderBar';
import { CoursesGrid } from '../components/course/CoursesCatalogGrid';
import { SyllabusOverviewDrawer } from '../components/home/SyllabusOverviewDrawer';

const getPanelLabelId = (isStudent, activeTab) => {
  if (!isStudent) return undefined;
  return activeTab === 'enrolled' ? 'tab-enrolled' : 'tab-all';
};

const CoursesBodyContent = ({
  catalog,
  data,
  sortedCourses,
  sortBy,
  onSortChange,
  isStudent,
  userToken,
  currentUser,
  summaryText,
  emptyContent,
  onPreviewCourse,
  onDelete,
  formatCount,
  t,
  tServer,
}) => (
  <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10 lg:px-8">
    {(isStudent || sortedCourses.length > 1) && (
      <CoursesTabsBar
        isStudent={isStudent}
        activeTab={catalog.activeTab}
        enrolledCount={data.myCourses.length}
        summaryText={isStudent ? summaryText : ''}
        onTabChange={catalog.handleTabChange}
        sortBy={sortBy}
        onSortChange={onSortChange}
        showSort={sortedCourses.length > 1}
        t={t}
      />
    )}

    {catalog.activeTab === 'all' && (
      <ActiveSearchChip searchQuery={catalog.searchQuery} onClear={catalog.clearSearch} t={t} />
    )}

    {data.error && (
      <AlertBanner variant="error" className="mt-6" onDismiss={() => data.setError('')}>
        {tServer(data.error)}
      </AlertBanner>
    )}

    <div
      id="courses-tabpanel"
      role={isStudent ? 'tabpanel' : undefined}
      aria-labelledby={getPanelLabelId(isStudent, catalog.activeTab)}
    >
      <CoursesGrid
        loading={data.loading}
        displayedCourses={sortedCourses}
        emptyContent={emptyContent}
        userToken={userToken}
        canManageFn={(course) => canManageCourse(currentUser, course)}
        enrolledIds={data.enrolledIds}
        onBrowseAll={() => catalog.handleTabChange('all')}
        onClearSearch={catalog.clearSearch}
        onPreviewCourse={onPreviewCourse}
        onDelete={onDelete}
        formatCount={formatCount}
        t={t}
      />
    </div>

    {catalog.activeTab === 'all' && (
      <Pagination
        page={catalog.page}
        totalPages={data.totalPages}
        onPageChange={catalog.handlePageChange}
        ariaLabel={t('courses.paginationAria')}
        prevLabel={t('courses.prev')}
        nextLabel={t('courses.next')}
        pageOfLabel={t('courses.pageOf', { page: catalog.page, total: data.totalPages })}
        className="mt-10"
      />
    )}
  </div>
);

const resolveHeaderSummary = (isStudent, loading, summaryText) => {
  if (isStudent || loading) return '';
  return summaryText;
};

const useCourseDelete = (data) => {
  const [courseToDelete, setCourseToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const closeDelete = () => {
    if (!deleting) setCourseToDelete(null);
  };

  const confirmDelete = async () => {
    if (!courseToDelete) return;
    const id = courseToDelete._id || courseToDelete.id;
    setDeleting(true);
    data.setError('');
    try {
      await coursesAPI.delete(id);
      data.removeCourseFromState(id);
      setCourseToDelete(null);
    } catch (err) {
      data.setError(err.message || 'Failed to delete course');
    } finally {
      setDeleting(false);
    }
  };

  return { courseToDelete, deleting, requestDelete: setCourseToDelete, closeDelete, confirmDelete };
};

/**
 * Renders the course catalog with search, pagination, student tabs, and delete confirmation.
 * @returns {JSX.Element} Courses catalog page layout.
 */
export const Courses = () => {
  const { userToken, currentUser, userLoading } = useAuth();
  const { isRtl, t, formatCount, tServer } = useLanguage();
  const isStudent = currentUser?.role === 'student';
  const canCreate = canAuthorCourses(currentUser);

  const catalog = useCatalogState(isStudent);
  const data = useCatalogData({
    userToken,
    isStudent,
    userLoading,
    includeManageable: canCreate,
    page: catalog.page,
    searchQuery: catalog.searchQuery,
  });

  const deleteState = useCourseDelete(data);
  const [sortBy, setSortBy] = useState('default');
  const [previewCourse, setPreviewCourse] = useState(null);

  const displayedCourses = catalog.activeTab === 'enrolled' ? data.myCourses : data.courses;
  const sortedCourses = useMemo(
    () => sortCatalogCourses(displayedCourses, sortBy),
    [displayedCourses, sortBy]
  );
  const summaryText = getCatalogSummaryText({
    loading: data.loading,
    hasDisplayed: displayedCourses.length > 0,
    activeTab: catalog.activeTab,
    enrolledCount: data.myCourses.length,
    searchQuery: catalog.searchQuery,
    catalogCountLabel: formatCount(data.totalCourses, 'course'),
    t,
  });
  const emptyContent = getEmptyStateContent({
    activeTab: catalog.activeTab,
    searchQuery: catalog.searchQuery,
    canCreate,
    t,
  });
  const handlePreviewOpenChange = (nextOpen) => {
    if (!nextOpen) setPreviewCourse(null);
  };
  const deleteMessage = deleteState.courseToDelete
    ? t('courses.deleteMsg', { title: deleteState.courseToDelete.title })
    : '';

  return (
    <div>
      <CoursesHeader
        activeTab={catalog.activeTab}
        searchInput={catalog.searchInput}
        searchQuery={catalog.searchQuery}
        summaryText={resolveHeaderSummary(isStudent, data.loading, summaryText)}
        canCreate={canCreate}
        isAuthenticated={Boolean(userToken)}
        onInputChange={catalog.setSearchInput}
        onSearch={catalog.handleSearch}
        onClearSearch={catalog.clearSearch}
        t={t}
      />

      <CoursesBodyContent
        catalog={catalog}
        data={data}
        sortedCourses={sortedCourses}
        sortBy={sortBy}
        onSortChange={setSortBy}
        isStudent={isStudent}
        userToken={userToken}
        currentUser={currentUser}
        summaryText={summaryText}
        emptyContent={emptyContent}
        onPreviewCourse={setPreviewCourse}
        onDelete={deleteState.requestDelete}
        formatCount={formatCount}
        t={t}
        tServer={tServer}
      />

      <SyllabusOverviewDrawer
        course={previewCourse}
        open={Boolean(previewCourse)}
        onOpenChange={handlePreviewOpenChange}
        userToken={userToken}
        isRtl={isRtl}
        formatCount={formatCount}
        t={t}
      />

      <ConfirmDialog
        open={Boolean(deleteState.courseToDelete)}
        onClose={deleteState.closeDelete}
        onConfirm={deleteState.confirmDelete}
        loading={deleteState.deleting}
        title={t('courses.deleteTitle')}
        message={deleteMessage}
        confirmLabel={t('courses.deleteConfirm')}
      />
    </div>
  );
};
