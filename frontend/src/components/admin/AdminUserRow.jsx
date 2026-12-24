/**
 * @file Responsive table row and mobile card renderers for admin user management.
 */
import React from 'react';
import { LockOpen, PauseCircle, PlayCircle, Trash } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getRoleBadgeClass } from '../../utils/roleUtils';

const RoleCell = ({ user, editable, isSuperAdmin, onRoleChange, mobile = false, t }) => {
  if (!editable) {
    return (
      <Badge className={cn('border-0 ring-1', getRoleBadgeClass(user.role))}>
        {t(`role.${user.role}`)}
      </Badge>
    );
  }
  return (
    <select
      id={`${mobile ? 'mobile-' : ''}admin-user-role-${user._id || user.id}`}
      name="role"
      aria-label={t('admin.changeRoleAria', { name: user.name })}
      value={user.role}
      onChange={(e) => onRoleChange(user, e.target.value)}
      className={`rounded-sm border border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors focus-visible:border-valley-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valley-ink/25 ${
        mobile ? 'min-h-11 w-full' : 'min-h-9'
      }`}
    >
      <option value="student">{t('role.student')}</option>
      <option value="instructor">{t('role.instructor')}</option>
      {isSuperAdmin && <option value="admin">{t('role.admin')}</option>}
      {isSuperAdmin && <option value="super_admin">{t('role.super_admin')}</option>}
    </select>
  );
};

const StatusCell = ({ suspended, isLocked, mustChangePassword, t }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    <Badge variant={suspended ? 'destructive' : 'success'}>
      {suspended ? t('admin.statusSuspended') : t('admin.statusActive')}
    </Badge>
    {isLocked && (
      <Badge variant="warning">{t('admin.statusLocked')}</Badge>
    )}
    {mustChangePassword && (
      <Badge variant="valley">{t('admin.tempPwBadge')}</Badge>
    )}
  </div>
);

const ActionIconButton = ({ visible, onClick, title, mobile = false, className, children }) => {
  if (!visible) return null;
  const sizeClass = mobile ? 'h-11 w-11' : 'h-9 w-9';
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center rounded-xs border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink ${sizeClass} ${className}`}
    >
      {children}
    </button>
  );
};

const getToggleButtonProps = (suspended, t) => ({
  title: suspended ? t('admin.activateAccount') : t('admin.suspendAccount'),
  className: suspended
    ? 'border-success-border bg-success-bg text-success hover:brightness-95 dark:hover:brightness-110'
    : 'border-danger-border bg-danger-bg text-danger hover:brightness-95 dark:hover:brightness-110',
  icon: suspended ? <PlayCircle size={16} aria-hidden="true" /> : <PauseCircle size={16} aria-hidden="true" />,
});

const UserActionButtons = ({ user, flags, actions, mobile = false, t }) => {
  const { editable, isSelf, isSuperAdmin, isLocked, suspended } = flags;
  const toggleProps = getToggleButtonProps(suspended, t);
  return (
    <div className="inline-flex items-center gap-2">
      <ActionIconButton
        visible={editable && isLocked}
        onClick={() => actions.onUnlockUser(user)}
        title={t('admin.unlockAccount')}
        mobile={mobile}
        className="border-warning-border bg-warning-bg text-warning hover:brightness-95 dark:hover:brightness-110"
      >
        <LockOpen size={16} aria-hidden="true" />
      </ActionIconButton>
      <ActionIconButton
        visible={editable && !isSelf}
        onClick={() => actions.onToggleStatus(user)}
        title={toggleProps.title}
        mobile={mobile}
        className={toggleProps.className}
      >
        {toggleProps.icon}
      </ActionIconButton>
      <ActionIconButton
        visible={isSuperAdmin && !isSelf}
        onClick={() => actions.onDeleteUser(user)}
        title={t('admin.deleteUserTitle')}
        mobile={mobile}
        className="border-danger-border bg-surface text-danger hover:bg-danger-bg"
      >
        <Trash size={16} aria-hidden="true" />
      </ActionIconButton>
    </div>
  );
};

/**
 * Derives RBAC editability and live account status flags for a user row or card.
 * Non-super admins cannot modify admin/super_admin accounts, and callers cannot suspend or delete themselves.
 *
 * @param {object} user - User record from the admin listing API.
 * @param {number} nowMs - Reference epoch timestamp used to evaluate whether `lockUntil` is still active.
 * @param {string|undefined} currentUserId - Authenticated caller's user ID.
 * @param {boolean} isSuperAdmin - Whether the caller holds `super_admin`.
 * @returns {{ editable: boolean, isSelf: boolean, isSuperAdmin: boolean, isLocked: boolean, suspended: boolean }} Derived UI flags.
 */
const deriveUserRowFlags = (user, nowMs, currentUserId, isSuperAdmin) => {
  const isPrivilegedTarget = user.role === 'admin' || user.role === 'super_admin';
  return {
    editable: isSuperAdmin || !isPrivilegedTarget,
    isSelf: user._id === currentUserId,
    isSuperAdmin,
    // Compare against the hook's snapshot timestamp so expired lock badges clear on schedule.
    isLocked: Boolean(user.lockUntil && new Date(user.lockUntil).getTime() > nowMs),
    suspended: user.isActive === false,
  };
};

/**
 * Desktop `<tr>` representation of a user account with role selector and governance actions.
 *
 * @param {object} props - Component props.
 * @param {object} props.user - User record to render.
 * @param {number} props.nowMs - Current timestamp snapshot for lock expiry checks.
 * @param {string|undefined} props.currentUserId - Caller user ID used to guard self-actions.
 * @param {boolean} props.isSuperAdmin - Unlocks privileged role options and delete button.
 * @param {object} props.actions - Action callbacks (`onRoleChange`, `onUnlockUser`, `onToggleStatus`, `onDeleteUser`).
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement} Table row element.
 */
export const AdminUserRow = ({ user, nowMs, currentUserId, isSuperAdmin, actions, t }) => {
  const flags = deriveUserRowFlags(user, nowMs, currentUserId, isSuperAdmin);

  return (
    <tr className="transition-colors hover:bg-elevated/65">
      <td className="px-4 py-3 text-start">
        <p dir="auto" className="font-semibold text-ink ltr:text-left rtl:text-right">{user.name}</p>
        <p className="text-xs text-ink-muted">
          <bdi dir="ltr" className="font-mono-tabular">{user.email}</bdi>
        </p>
        {user.specialty && (
          <p dir="auto" className="mt-0.5 text-xs text-valley-ink ltr:text-left rtl:text-right">
            {user.specialty}
          </p>
        )}
      </td>
      <td className="px-4 py-3">
        <RoleCell
          user={user}
          editable={flags.editable}
          isSuperAdmin={isSuperAdmin}
          onRoleChange={actions.onRoleChange}
          t={t}
        />
      </td>
      <td className="px-4 py-3">
        <StatusCell
          suspended={flags.suspended}
          isLocked={flags.isLocked}
          mustChangePassword={user.mustChangePassword}
          t={t}
        />
      </td>
      <td className="px-4 py-3 text-end">
        <UserActionButtons user={user} flags={flags} actions={actions} t={t} />
      </td>
    </tr>
  );
};

/**
 * Mobile card `<li>` representation of a user account with 44px touch targets.
 *
 * @param {object} props - Component props (same contract as {@link AdminUserRow}).
 * @param {object} props.user - User record to render.
 * @param {number} props.nowMs - Current timestamp snapshot for lock expiry checks.
 * @param {string|undefined} props.currentUserId - Caller user ID used to guard self-actions.
 * @param {boolean} props.isSuperAdmin - Unlocks privileged role options and delete button.
 * @param {object} props.actions - Action callbacks (`onRoleChange`, `onUnlockUser`, `onToggleStatus`, `onDeleteUser`).
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement} Mobile list item card.
 */
export const AdminUserCard = ({ user, nowMs, currentUserId, isSuperAdmin, actions, t }) => {
  const flags = deriveUserRowFlags(user, nowMs, currentUserId, isSuperAdmin);

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-start">
          <p dir="auto" className="font-semibold text-ink ltr:text-left rtl:text-right">{user.name}</p>
          <p className="truncate text-xs text-ink-muted">
            <bdi dir="ltr" className="font-mono-tabular">{user.email}</bdi>
          </p>
          {user.specialty && (
            <p dir="auto" className="mt-0.5 text-xs text-valley-ink ltr:text-left rtl:text-right">
              {user.specialty}
            </p>
          )}
        </div>
        <StatusCell
          suspended={flags.suspended}
          isLocked={flags.isLocked}
          mustChangePassword={user.mustChangePassword}
          t={t}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="min-w-[140px] flex-1">
          <RoleCell
            user={user}
            editable={flags.editable}
            isSuperAdmin={isSuperAdmin}
            onRoleChange={actions.onRoleChange}
            mobile
            t={t}
          />
        </div>
        <UserActionButtons user={user} flags={flags} actions={actions} mobile t={t} />
      </div>
    </li>
  );
};
