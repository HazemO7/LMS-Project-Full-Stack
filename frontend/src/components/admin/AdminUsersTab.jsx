/**
 * @file Admin users tab combining search/role/status filters, active filter chips, and responsive listings.
 */
import React from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminUserCard, AdminUserRow } from './AdminUserRow';
import { AdminPaginationBar } from './AdminPaginationBar';

const STATUS_LABEL_KEY = {
  active: 'admin.statusActive',
  suspended: 'admin.statusSuspended',
  locked: 'admin.statusLocked',
};

const SELECT_CLASS =
  'min-h-11 w-full rounded-sm border border-strong bg-surface px-3 py-2 text-sm text-ink transition-colors focus-visible:border-cobalt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/20 sm:w-auto';

const ActiveUserFilterChips = ({ filters, t }) => {
  const chips = [];
  if (filters.activeSearch) {
    chips.push({ key: 'search', label: t('common.activeSearch', { query: filters.activeSearch }), onClear: filters.onClearSearch });
  }
  if (filters.roleFilter !== 'all') {
    chips.push({ key: 'role', label: t(`role.${filters.roleFilter}`), onClear: () => filters.onRoleFilterChange('all') });
  }
  if (filters.statusFilter !== 'all') {
    const statusKey = STATUS_LABEL_KEY[filters.statusFilter] || 'admin.statusActive';
    chips.push({ key: 'status', label: t(statusKey), onClear: () => filters.onStatusFilterChange('all') });
  }
  if (chips.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-mountain pt-3">
      <span className="text-xs font-medium text-ink-muted">{t('admin.activeFiltersLabel')}</span>
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.onClear}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xs border border-valley-line bg-valley px-2.5 py-1 text-xs font-semibold text-valley-ink transition-colors hover:brightness-95 dark:hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink"
        >
          <span dir="auto">{chip.label}</span>
          <X size={12} weight="bold" aria-hidden="true" />
        </button>
      ))}
      {chips.length > 1 && (
        <button
          type="button"
          onClick={filters.onClearAll}
          className="min-h-9 px-2 text-xs font-semibold text-ink-secondary underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink"
        >
          {t('common.clearFilters')}
        </button>
      )}
    </div>
  );
};

const UsersFilterBar = ({ filters, t }) => (
  <div className="rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)]">
    <form onSubmit={filters.onSearchSubmit} className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
        <MagnifyingGlass
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-muted"
        />
        <Input
          id="admin-users-search"
          name="search"
          type="text"
          aria-label={t('admin.searchUsersAria')}
          value={filters.searchInput}
          onChange={(e) => filters.onSearchInputChange(e.target.value)}
          placeholder={t('admin.searchUsersPh')}
          className="ps-9"
        />
      </div>
      <select
        id="admin-users-role-filter"
        name="role"
        aria-label={t('admin.filterByRole')}
        value={filters.roleFilter}
        onChange={(e) => filters.onRoleFilterChange(e.target.value)}
        className={SELECT_CLASS}
      >
        <option value="all">{t('admin.allRoles')}</option>
        <option value="super_admin">{t('role.super_admin')}</option>
        <option value="admin">{t('role.admin')}</option>
        <option value="instructor">{t('role.instructor')}</option>
        <option value="student">{t('role.student')}</option>
      </select>
      <select
        id="admin-users-status-filter"
        name="status"
        aria-label={t('admin.filterByStatus')}
        value={filters.statusFilter}
        onChange={(e) => filters.onStatusFilterChange(e.target.value)}
        className={SELECT_CLASS}
      >
        <option value="all">{t('admin.allStatuses')}</option>
        <option value="active">{t('admin.statusActive')}</option>
        <option value="suspended">{t('admin.statusSuspended')}</option>
        <option value="locked">{t('admin.statusLocked')}</option>
      </select>
      <Button type="submit" variant="secondary">
        {t('courses.searchBtn')}
      </Button>
    </form>
    <ActiveUserFilterChips filters={filters} t={t} />
  </div>
);

const UsersTableSkeleton = ({ t }) =>
  [1, 2, 3, 4, 5].map((i) => (
    <tr key={i} aria-label={i === 1 ? t('common.loading') : undefined}>
      <td className="px-4 py-3.5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-1.5 h-3 w-44" />
      </td>
      <td className="px-4 py-3.5"><Skeleton className="h-8 w-24" /></td>
      <td className="px-4 py-3.5"><Skeleton className="h-6 w-16" /></td>
      <td className="px-4 py-3.5 text-end"><Skeleton className="ms-auto h-8 w-20" /></td>
    </tr>
  ));

const UsersTableBody = ({ users, nowMs, loading, currentUserId, isSuperAdmin, actions, t }) => {
  if (loading) return <UsersTableSkeleton t={t} />;
  if (users.length === 0) {
    return (
      <tr>
        <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">{t('admin.noUsersFound')}</td>
      </tr>
    );
  }
  return users.map((u) => (
    <AdminUserRow
      key={u._id}
      user={u}
      nowMs={nowMs}
      currentUserId={currentUserId}
      isSuperAdmin={isSuperAdmin}
      actions={actions}
      t={t}
    />
  ));
};

const UsersMobileList = ({ users, nowMs, loading, currentUserId, isSuperAdmin, actions, t }) => {
  if (loading) {
    return (
      <ul role="status" aria-busy="true" aria-label={t('common.loading')} className="divide-y divide-mountain md:hidden">
        {[1, 2, 3].map((i) => (
          <li key={i} className="space-y-3 p-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-11 w-full" />
          </li>
        ))}
      </ul>
    );
  }
  if (users.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-ink-muted md:hidden">{t('admin.noUsersFound')}</p>;
  }
  return (
    <ul className="divide-y divide-mountain md:hidden">
      {users.map((u) => (
        <AdminUserCard
          key={u._id}
          user={u}
          nowMs={nowMs}
          currentUserId={currentUserId}
          isSuperAdmin={isSuperAdmin}
          actions={actions}
          t={t}
        />
      ))}
    </ul>
  );
};

/**
 * Renders the filterable, paginated user directory for desktop tables and mobile cards.
 *
 * @param {object} props - Component props.
 * @param {object[]} props.users - User records for the active page.
 * @param {number} props.nowMs - Timestamp snapshot forwarded to rows for live lock expiry evaluation.
 * @param {boolean} props.loading - Displays skeletons while fetching.
 * @param {number} props.page - Current 1-based page number.
 * @param {number} props.totalPages - Total number of pages.
 * @param {string|undefined} props.currentUserId - Authenticated caller's user ID.
 * @param {boolean} props.isSuperAdmin - Grants privileged role editing and delete controls.
 * @param {(page: number) => void} props.onPageChange - Page change callback.
 * @param {object} props.filters - Filter values and handlers for search, role, and status.
 * @param {object} props.actions - Row mutation handlers (`onRoleChange`, `onUnlockUser`, `onToggleStatus`, `onDeleteUser`).
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement} Users tab panel.
 */
export const AdminUsersTab = ({
  users,
  nowMs,
  loading,
  page,
  totalPages,
  currentUserId,
  isSuperAdmin,
  onPageChange,
  filters,
  actions,
  t,
}) => (
  <div className="space-y-4">
    <UsersFilterBar filters={filters} t={t} />

    <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div className="hidden overflow-x-auto md:block" aria-busy={loading}>
        <table className="w-full border-collapse text-start text-sm">
          <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3 text-start">{t('admin.colUser')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colRole')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colStatus')}</th>
              <th className="px-4 py-3 text-end">{t('admin.colActions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mountain">
            <UsersTableBody
              users={users}
              nowMs={nowMs}
              loading={loading}
              currentUserId={currentUserId}
              isSuperAdmin={isSuperAdmin}
              actions={actions}
              t={t}
            />
          </tbody>
        </table>
      </div>

      <UsersMobileList
        users={users}
        nowMs={nowMs}
        loading={loading}
        currentUserId={currentUserId}
        isSuperAdmin={isSuperAdmin}
        actions={actions}
        t={t}
      />

      <AdminPaginationBar page={page} totalPages={totalPages} onPageChange={onPageChange} t={t} />
    </div>
  </div>
);
