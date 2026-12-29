/**
 * @file Admin governance dashboard for route `/admin`.
 * Protected for `super_admin` and `admin`; `settings` and `audit` tabs are gated to `super_admin`.
 */

import React, { useCallback, useState } from 'react';
import { ShieldCheck, UserPlus } from '@phosphor-icons/react';
import { adminAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { getRoleBadgeClass } from '../utils/roleUtils';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertBanner } from '../components/ui/AlertBanner';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CreateStaffModal } from '../components/admin/CreateStaffModal';
import { TransferCourseModal } from '../components/admin/TransferCourseModal';
import { CourseEnrollmentsModal } from '../components/admin/CourseEnrollmentsModal';
import { AdminOverviewTab } from '../components/admin/AdminOverviewTab';
import { AdminUsersTab } from '../components/admin/AdminUsersTab';
import { AdminCoursesTab } from '../components/admin/AdminCoursesTab';
import { AdminSettingsTab } from '../components/admin/AdminSettingsTab';
import { AdminAuditLogsTab } from '../components/admin/AdminAuditLogsTab';
import { getAdminTabs } from '../components/admin/adminConstants';
import {
  useAdminAuditLogs,
  useAdminCourses,
  useAdminSettings,
  useAdminStaffPool,
  useAdminStats,
  useAdminUsers,
} from '../components/admin/useAdminResources';

/**
 * Renders the admin console architectural header with role badge and staff provisioning trigger.
 * @param {Object} props
 * @param {string} [props.callerRole] - Authenticated admin's role key.
 * @param {boolean} props.isSuperAdmin - Whether the caller holds `super_admin` privileges.
 * @param {Function} props.onAddStaff - Opens the staff creation modal.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Admin console header section.
 */
const AdminHeroHeader = ({ callerRole, isSuperAdmin, onAddStaff, tabs, activeTab, onSelectTab, t }) => {
  const roleKey = callerRole || 'admin';
  return (
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto max-w-7xl px-4 pt-7 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5 sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
              <ShieldCheck size={24} weight="duotone" aria-hidden="true" />
            </div>
            <div className="min-w-0 text-start">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                  {t('admin.title')}
                </h1>
                <Badge className={cn('border-0 ring-1', getRoleBadgeClass(roleKey))}>
                  {t(`role.${roleKey}`)}
                </Badge>
              </div>
              <p className="mt-1 max-w-3xl text-sm text-ink-secondary">
                {isSuperAdmin ? t('admin.superSubtitle') : t('admin.adminSubtitle')}
              </p>
            </div>
          </div>
          <Button type="button" variant="default" onClick={onAddStaff} className="w-full shrink-0 sm:w-auto">
            <UserPlus size={17} weight="bold" aria-hidden="true" />
            {t('admin.addInstructorCta')}
          </Button>
        </div>

        <AdminTabBar tabs={tabs} activeTab={activeTab} onSelectTab={onSelectTab} t={t} />
      </div>
    </section>
  );
};

/**
 * Computes the next tab index for roving-tabindex keyboard navigation.
 * Mirrors ArrowLeft/ArrowRight when the document direction is RTL.
 * @param {string} key - Keyboard event key name.
 * @param {number} idx - Currently focused tab index.
 * @param {number} count - Total visible tabs.
 * @param {boolean} isRtl - Whether active UI direction is RTL.
 * @returns {number} Target tab index, or `-1` for unhandled keys.
 */
const getNextTabIndex = (key, idx, count, isRtl) => {
  const forwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
  const backwardKey = isRtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === forwardKey) return (idx + 1) % count;
  if (key === backwardKey) return (idx - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return -1;
};

/**
 * Renders the accessible admin tablist with roving-tabindex arrow navigation.
 * @param {Object} props
 * @param {Array<Object>} props.tabs - Visible tab definitions filtered by caller role.
 * @param {string} props.activeTab - Currently selected tab id.
 * @param {Function} props.onSelectTab - Updates the active tab id.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Admin tab bar.
 */
const AdminTabBar = ({ tabs, activeTab, onSelectTab, t }) => {
  const { isRtl } = useLanguage();
  const handleTabKeyDown = (e, idx) => {
    const nextIdx = getNextTabIndex(e.key, idx, tabs.length, isRtl);
    if (nextIdx < 0) return;
    e.preventDefault();
    const nextTab = tabs[nextIdx];
    onSelectTab(nextTab.id);
    document.getElementById(`admin-tab-${nextTab.id}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t('admin.tabsAria')}
      className="-mb-px flex flex-nowrap gap-1 overflow-x-auto sm:gap-2"
    >
      {tabs.map((tab, idx) => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        const tabStyle = active
          ? 'border-cobalt text-cobalt-ink'
          : 'border-transparent text-ink-secondary hover:border-mountain hover:text-ink';
        return (
          <button
            key={tab.id}
            id={`admin-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`admin-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelectTab(tab.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt sm:px-4 ${tabStyle}`}
          >
            <Icon size={16} weight={active ? 'fill' : 'duotone'} aria-hidden="true" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};

/**
 * Renders the panel corresponding to the active admin tab.
 * Double-gates `settings` and `audit` views behind `isSuperAdmin`.
 * @param {Object} props
 * @returns {JSX.Element|null} Active tab panel component or `null` if unauthorized.
 */
const AdminTabContent = ({
  activeTab, isSuperAdmin, currentUserId, stats, statsLoading, usersState,
  coursesState, settingsState, auditState, handlers, formatCount, t, tServer,
}) => {
  if (activeTab === 'overview') {
    return (
      <AdminOverviewTab
        stats={stats}
        statsLoading={statsLoading}
        isSuperAdmin={isSuperAdmin}
        onOpenCreateStaff={handlers.openCreateStaff}
        onSelectTab={handlers.setActiveTab}
        t={t}
      />
    );
  }
  if (activeTab === 'users') {
    return (
      <AdminUsersTab
        users={usersState.users}
        nowMs={usersState.fetchedAt}
        loading={usersState.usersLoading}
        page={usersState.usersPage}
        totalPages={usersState.usersTotalPages}
        currentUserId={currentUserId}
        isSuperAdmin={isSuperAdmin}
        onPageChange={usersState.setUsersPage}
        filters={handlers.userFilters}
        actions={handlers.userActions}
        t={t}
      />
    );
  }
  if (activeTab === 'courses') {
    return (
      <AdminCoursesTab
        courses={coursesState.courses}
        loading={coursesState.coursesLoading}
        page={coursesState.coursesPage}
        totalPages={coursesState.coursesTotalPages}
        searchInput={coursesState.courseSearchInput}
        activeSearch={coursesState.courseSearch}
        isSuperAdmin={isSuperAdmin}
        onSearchInputChange={coursesState.setCourseSearchInput}
        onSearchSubmit={handlers.onCourseSearchSubmit}
        onClearSearch={handlers.onClearCourseSearch}
        onPageChange={coursesState.setCoursesPage}
        onOpenEnrollments={handlers.setEnrollmentsTarget}
        onOpenTransfer={handlers.setTransferTarget}
        formatCount={formatCount}
        t={t}
      />
    );
  }
  if (activeTab === 'settings' && isSuperAdmin) {
    return (
      <AdminSettingsTab
        form={settingsState.settingsForm}
        loaded={settingsState.settingsLoaded}
        loading={settingsState.settingsLoading}
        saving={settingsState.settingsSaving}
        loadError={settingsState.settingsLoadError}
        onRetry={settingsState.fetchSettings}
        onFieldChange={handlers.onSettingsFieldChange}
        onSubmit={settingsState.handleSaveSettings}
        t={t}
        tServer={tServer}
      />
    );
  }
  if (activeTab === 'audit' && isSuperAdmin) {
    return (
      <AdminAuditLogsTab
        logs={auditState.auditLogs}
        loading={auditState.auditLoading}
        page={auditState.auditPage}
        totalPages={auditState.auditTotalPages}
        actionFilter={auditState.auditActionFilter}
        expandedIds={auditState.expandedAuditIds}
        onActionFilterChange={handlers.onAuditActionChange}
        onPageChange={auditState.setAuditPage}
        onToggleDetails={auditState.toggleAuditDetails}
        t={t}
      />
    );
  }
  return null;
};

/**
 * Groups governance modals and delete confirmation dialog outside the main panel layout.
 * @param {Object} props
 * @returns {JSX.Element} Fragment containing admin modals.
 */
const AdminDashboardModals = ({
  callerRole, showCreateStaff, closeCreateStaff, transferTarget, closeTransfer,
  enrollmentsTarget, closeEnrollments, deleteUserTarget, closeDeleteConfirm,
  deletingUser, onDeleteConfirm, staffState, coursesState, usersState, fetchStats, setSuccessMsg, t,
}) => (
  <>
    <CreateStaffModal
      open={showCreateStaff}
      onClose={closeCreateStaff}
      callerRole={callerRole}
      onCreated={() => {
        usersState.refreshUsers();
        fetchStats();
      }}
    />
    <TransferCourseModal
      open={Boolean(transferTarget)}
      onClose={closeTransfer}
      course={transferTarget}
      instructors={staffState.staffPool}
      staffLoading={staffState.staffPoolLoading}
      staffError={staffState.staffPoolError}
      onRetryStaff={staffState.fetchStaffPool}
      onTransferred={(updated) => {
        coursesState.setCourses((prev) => prev.map((c) => (c._id === updated._id ? { ...c, ...updated } : c)));
        coursesState.refreshCourses();
        setSuccessMsg(t('admin.courseTransferredMsg', { title: updated.title }));
      }}
    />
    <CourseEnrollmentsModal
      open={Boolean(enrollmentsTarget)}
      onClose={closeEnrollments}
      course={enrollmentsTarget}
      onChanged={() => {
        coursesState.refreshCourses();
        fetchStats();
      }}
    />
    <ConfirmDialog
      open={Boolean(deleteUserTarget)}
      onClose={closeDeleteConfirm}
      onConfirm={onDeleteConfirm}
      loading={deletingUser}
      title={t('admin.deleteUserTitle')}
      message={deleteUserTarget ? t('admin.deleteUserConfirm', { name: deleteUserTarget.name, email: deleteUserTarget.email }) : ''}
      confirmLabel={t('admin.deleteUserTitle')}
    />
  </>
);

/**
 * Builds memoizable event handlers for tab switching, search/filter resets, and user mutations.
 * @param {Object} deps - Dashboard resource states, state setters, mutation runner, and `t`.
 * @returns {Object} Grouped handler callbacks for tabs and child components.
 */
const createDashboardHandlers = ({
  coursesState, usersState, settingsState, auditState, successMsg, setSuccessMsg,
  setActiveTab, setShowCreateStaff, setEnrollmentsTarget, setTransferTarget,
  setDeleteUserTarget, runUserMutation, t,
}) => ({
  openCreateStaff: () => {
    setActiveTab('users');
    setShowCreateStaff(true);
  },
  setActiveTab,
  setShowCreateStaff,
  setEnrollmentsTarget,
  setTransferTarget,
  onCourseSearchSubmit: (e) => {
    e.preventDefault();
    coursesState.setCoursesPage(1);
    coursesState.setCourseSearch(coursesState.courseSearchInput.trim());
  },
  onClearCourseSearch: () => {
    coursesState.setCourseSearchInput('');
    coursesState.setCourseSearch('');
    coursesState.setCoursesPage(1);
  },
  onSettingsFieldChange: (field, value) => {
    if (successMsg) setSuccessMsg('');
    settingsState.setSettingsForm((p) => ({ ...p, [field]: value }));
  },
  onAuditActionChange: (val) => {
    auditState.setAuditPage(1);
    auditState.setAuditActionFilter(val);
  },
  userFilters: {
    searchInput: usersState.userSearchInput,
    activeSearch: usersState.userSearch,
    roleFilter: usersState.roleFilter,
    statusFilter: usersState.statusFilter,
    onSearchInputChange: usersState.setUserSearchInput,
    onSearchSubmit: (e) => {
      e.preventDefault();
      usersState.setUsersPage(1);
      usersState.setUserSearch(usersState.userSearchInput.trim());
    },
    onClearSearch: () => {
      usersState.setUserSearchInput('');
      usersState.setUserSearch('');
      usersState.setUsersPage(1);
    },
    onClearAll: () => {
      usersState.setUserSearchInput('');
      usersState.setUserSearch('');
      usersState.setRoleFilter('all');
      usersState.setStatusFilter('all');
      usersState.setUsersPage(1);
    },
    onRoleFilterChange: (val) => {
      usersState.setUsersPage(1);
      usersState.setRoleFilter(val);
    },
    onStatusFilterChange: (val) => {
      usersState.setUsersPage(1);
      usersState.setStatusFilter(val);
    },
  },
  userActions: {
    onRoleChange: (u, nextRole) => u.role !== nextRole && runUserMutation(
      () => adminAPI.updateUserRole(u._id, nextRole),
      t('admin.roleUpdatedMsg', { name: u.name, role: t(`role.${nextRole}`) }),
      'Failed to update user role'
    ),
    onToggleStatus: (u) => {
      const nextActive = u.isActive === false;
      const msgKey = nextActive ? 'admin.userActivatedMsg' : 'admin.userSuspendedMsg';
      return runUserMutation(() => adminAPI.updateUserStatus(u._id, { isActive: nextActive }), t(msgKey, { name: u.name }), 'Failed to update user status');
    },
    onUnlockUser: (u) => runUserMutation(() => adminAPI.updateUserStatus(u._id, { unlock: true }), t('admin.userUnlockedMsg', { name: u.name }), 'Failed to unlock user'),
    onDeleteUser: setDeleteUserTarget,
  },
});

/**
 * Renders the Admin Dashboard with RBAC-gated tabs, resource hooks, and governance modals.
 * @returns {JSX.Element} Admin dashboard layout.
 */
export const AdminDashboard = () => {
  const { currentUser } = useAuth();
  const { t, formatCount, tServer } = useLanguage();
  const { addToast } = useToast();
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState('overview');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Mirror success messages to both the inline banner and toast queue for visibility across scroll positions.
  const notifySuccess = useCallback(
    (msg) => {
      setSuccessMsg(msg);
      if (msg) addToast(msg, 'success');
    },
    [addToast]
  );
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [transferTarget, setTransferTarget] = useState(null);
  const [enrollmentsTarget, setEnrollmentsTarget] = useState(null);

  const { stats, statsLoading, fetchStats } = useAdminStats(setError);
  const usersState = useAdminUsers(activeTab, setError);
  const coursesState = useAdminCourses(activeTab, setError);
  const staffState = useAdminStaffPool(activeTab, isSuperAdmin);
  const settingsState = useAdminSettings(activeTab, isSuperAdmin, setError, notifySuccess, t);
  const auditState = useAdminAuditLogs(activeTab, isSuperAdmin, setError);

  // Keep the transfer-modal staff pool in sync for super_admins after user role/status mutations.
  const refreshGovernanceViews = () => {
    usersState.refreshUsers();
    fetchStats();
    if (isSuperAdmin) staffState.fetchStaffPool();
  };

  const runUserMutation = async (fn, successText, fallbackError) => {
    setError('');
    setSuccessMsg('');
    try {
      await fn();
      notifySuccess(successText);
      refreshGovernanceViews();
    } catch (err) {
      setError(err.message || fallbackError);
    }
  };

  const handleDeleteUserConfirm = async () => {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    await runUserMutation(
      () => adminAPI.deleteUser(deleteUserTarget._id),
      t('admin.userDeletedMsg', { name: deleteUserTarget.name }),
      'Failed to delete user'
    );
    setDeleteUserTarget(null);
    setDeletingUser(false);
  };

  const closeCreateStaff = useCallback(() => setShowCreateStaff(false), []);
  const closeTransfer = useCallback(() => setTransferTarget(null), []);
  const closeEnrollments = useCallback(() => setEnrollmentsTarget(null), []);
  // Block dialog dismissal while the delete request is still in flight.
  const closeDeleteConfirm = useCallback(() => {
    if (!deletingUser) setDeleteUserTarget(null);
  }, [deletingUser]);

  const handlers = createDashboardHandlers({
    coursesState, usersState, settingsState, auditState, successMsg, setSuccessMsg: notifySuccess,
    setActiveTab, setShowCreateStaff, setEnrollmentsTarget, setTransferTarget,
    setDeleteUserTarget, runUserMutation, t,
  });

  return (
    <div>
      <AdminHeroHeader
        callerRole={currentUser?.role}
        isSuperAdmin={isSuperAdmin}
        onAddStaff={handlers.openCreateStaff}
        tabs={getAdminTabs(isSuperAdmin, t)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        t={t}
      />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {error && <AlertBanner variant="error" className="mb-6" onDismiss={() => setError('')}>{tServer(error)}</AlertBanner>}
        {successMsg && <AlertBanner variant="success" className="mb-6" onDismiss={() => setSuccessMsg('')}>{successMsg}</AlertBanner>}
        <div role="tabpanel" id={`admin-panel-${activeTab}`} aria-labelledby={`admin-tab-${activeTab}`}>
          <AdminTabContent
            activeTab={activeTab}
            isSuperAdmin={isSuperAdmin}
            currentUserId={currentUser?._id}
            stats={stats}
            statsLoading={statsLoading}
            usersState={usersState}
            coursesState={coursesState}
            settingsState={settingsState}
            auditState={auditState}
            handlers={handlers}
            formatCount={formatCount}
            t={t}
            tServer={tServer}
          />
        </div>
      </div>
      <AdminDashboardModals
        callerRole={currentUser?.role}
        showCreateStaff={showCreateStaff}
        closeCreateStaff={closeCreateStaff}
        transferTarget={transferTarget}
        closeTransfer={closeTransfer}
        enrollmentsTarget={enrollmentsTarget}
        closeEnrollments={closeEnrollments}
        deleteUserTarget={deleteUserTarget}
        closeDeleteConfirm={closeDeleteConfirm}
        deletingUser={deletingUser}
        onDeleteConfirm={handleDeleteUserConfirm}
        staffState={staffState}
        coursesState={coursesState}
        usersState={usersState}
        fetchStats={fetchStats}
        setSuccessMsg={notifySuccess}
        t={t}
      />
    </div>
  );
};
