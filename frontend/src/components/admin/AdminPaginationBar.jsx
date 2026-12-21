/**
 * @file Admin table pagination bar wrapper with localized labels.
 */
import React from 'react';
import { Pagination } from '../ui/Pagination';

/**
 * Renders the shared {@link Pagination} component styled inside an admin card footer.
 *
 * @param {object} props - Component props.
 * @param {number} props.page - Current 1-based page number.
 * @param {number} props.totalPages - Total number of pages; hidden when <= 1.
 * @param {(page: number) => void} props.onPageChange - Page selection handler.
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement|null} Bordered pagination footer, or null when only one page exists.
 */
export const AdminPaginationBar = ({ page, totalPages, onPageChange, t }) => {
  if (totalPages <= 1) return null;
  return (
    <div className="border-t border-[#CCFBF1] px-4 py-3">
      <Pagination
        page={page}
        totalPages={totalPages}
        onPageChange={onPageChange}
        ariaLabel={t('admin.paginationAria')}
        prevLabel={t('courses.prev')}
        nextLabel={t('courses.next')}
        pageOfLabel={t('courses.pageOf', { page, total: totalPages })}
      />
    </div>
  );
};
