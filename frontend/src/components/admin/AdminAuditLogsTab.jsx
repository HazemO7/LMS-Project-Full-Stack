/**
 * @file Super-admin audit log viewer with action filtering, responsive table/cards, and JSON metadata toggle.
 */
import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminPaginationBar } from './AdminPaginationBar';
import { AUDIT_ACTIONS } from './adminConstants';

const MetadataChips = ({ metadata }) => {
  // Show a compact preview of up to 3 fields; full payload is available in the expandable <pre>.
  const entries = Object.entries(metadata || {}).slice(0, 3);
  if (entries.length === 0) return <span className="text-xs text-ink-muted">—</span>;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {entries.map(([key, val]) => (
        <span
          key={key}
          className="inline-flex max-w-full break-all rounded-xs border border-mountain bg-recessed px-2 py-0.5 font-mono-tabular text-xs text-ink-secondary"
        >
          <bdi dir="ltr">{`${key}: ${typeof val === 'object' ? JSON.stringify(val) : String(val)}`}</bdi>
        </span>
      ))}
    </div>
  );
};

const AdminAuditRow = ({ log, isExpanded, onToggleDetails, t }) => {
  const panelId = `audit-details-${log._id}`;
  return (
    <tr className="transition-colors hover:bg-elevated/65">
      <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-ink-secondary tabular-nums">
        <bdi dir="auto">{new Date(log.createdAt).toLocaleString()}</bdi>
      </td>
      <td className="px-4 py-3 align-top text-start">
        <span dir="auto" className="block font-semibold text-ink ltr:text-left rtl:text-right">
          {log.actor?.name || t('admin.deletedActor')}
        </span>
        {log.actor?.email && (
          <span className="block text-xs text-ink-muted">
            <bdi dir="ltr" className="font-mono-tabular">{log.actor.email}</bdi>
          </span>
        )}
      </td>
      <td className="px-4 py-3 align-top">
        <Badge variant="default" className="font-mono-tabular text-ink">
          {log.action}
        </Badge>
      </td>
      <td className="px-4 py-3 align-top text-ink-secondary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MetadataChips metadata={log.metadata} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={isExpanded}
            aria-controls={panelId}
            aria-label={t('admin.toggleDetailsAria', { action: log.action })}
            onClick={() => onToggleDetails(log._id)}
          >
            {isExpanded ? t('admin.hideDetails') : t('admin.viewDetails')}
          </Button>
        </div>
        {isExpanded && (
          <pre
            id={panelId}
            dir="ltr"
            className="mt-2 max-w-md overflow-x-auto whitespace-pre-wrap break-all rounded-sm border border-mountain bg-recessed p-3 font-mono-tabular text-xs text-ink"
          >
            {JSON.stringify(log.metadata || {}, null, 2)}
          </pre>
        )}
      </td>
    </tr>
  );
};

const AdminAuditCard = ({ log, isExpanded, onToggleDetails, t }) => {
  // Distinct ID prefix from desktop rows keeps aria-controls targets unique in the DOM.
  const panelId = `audit-mobile-details-${log._id}`;
  return (
    <li className="space-y-2.5 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="default" className="font-mono-tabular text-ink">
          {log.action}
        </Badge>
        <span className="text-xs text-ink-muted tabular-nums">
          <bdi dir="auto">{new Date(log.createdAt).toLocaleString()}</bdi>
        </span>
      </div>
      <div className="text-start">
        <p dir="auto" className="font-semibold text-ink ltr:text-left rtl:text-right">
          {log.actor?.name || t('admin.deletedActor')}
        </p>
        {log.actor?.email && (
          <p className="text-xs text-ink-muted">
            <bdi dir="ltr" className="font-mono-tabular">{log.actor.email}</bdi>
          </p>
        )}
      </div>
      <MetadataChips metadata={log.metadata} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        aria-label={t('admin.toggleDetailsAria', { action: log.action })}
        onClick={() => onToggleDetails(log._id)}
        className="min-h-11"
      >
        {isExpanded ? t('admin.hideDetails') : t('admin.viewDetails')}
      </Button>
      {isExpanded && (
        <pre
          id={panelId}
          dir="ltr"
          className="overflow-x-auto whitespace-pre-wrap break-all rounded-sm border border-mountain bg-recessed p-3 font-mono-tabular text-xs text-ink"
        >
          {JSON.stringify(log.metadata || {}, null, 2)}
        </pre>
      )}
    </li>
  );
};

const AuditTableSkeleton = () =>
  [1, 2, 3, 4, 5].map((i) => (
    <tr key={i}>
      <td className="px-4 py-3.5"><Skeleton className="h-3.5 w-32" /></td>
      <td className="px-4 py-3.5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-1 h-3 w-32" />
      </td>
      <td className="px-4 py-3.5"><Skeleton className="h-5 w-28" /></td>
      <td className="px-4 py-3.5"><Skeleton className="h-7 w-40" /></td>
    </tr>
  ));

const AuditTableBody = ({ loading, logs, expandedIds, onToggleDetails, t }) => {
  if (loading) return <AuditTableSkeleton />;
  if (logs.length === 0) {
    return <tr><td colSpan={4} className="px-4 py-8 text-center text-ink-muted">{t('admin.noAuditLogs')}</td></tr>;
  }
  return logs.map((log) => (
    <AdminAuditRow
      key={log._id}
      log={log}
      isExpanded={expandedIds.has(log._id)}
      onToggleDetails={onToggleDetails}
      t={t}
    />
  ));
};

/**
 * Renders the filterable, paginated audit log table (desktop) and card list (mobile).
 *
 * @param {object} props - Component props.
 * @param {object[]} props.logs - Audit log entries for the active page.
 * @param {boolean} props.loading - Displays skeleton placeholders while fetching.
 * @param {number} props.page - Current 1-based page number.
 * @param {number} props.totalPages - Total number of pages.
 * @param {string} props.actionFilter - Selected action type or `'all'`.
 * @param {Set<string>} props.expandedIds - Log IDs whose JSON metadata panel is expanded.
 * @param {(action: string) => void} props.onActionFilterChange - Action filter change handler.
 * @param {(page: number) => void} props.onPageChange - Page navigation handler.
 * @param {(logId: string) => void} props.onToggleDetails - Toggles metadata expansion for a row.
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement} Audit logs tab panel.
 */
export const AdminAuditLogsTab = ({
  logs, loading, page, totalPages, actionFilter, expandedIds, onActionFilterChange, onPageChange, onToggleDetails, t,
}) => (
  <div className="space-y-4">
    <div className="flex flex-col items-stretch justify-between gap-3 rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)] sm:flex-row sm:flex-wrap sm:items-center">
      <p className="text-sm font-semibold text-ink">{t('admin.auditDesc')}</p>
      <select
        id="admin-audit-action-filter"
        name="action"
        aria-label={t('admin.filterByAction')}
        value={actionFilter}
        onChange={(e) => onActionFilterChange(e.target.value)}
        className="min-h-11 w-full rounded-sm border border-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors focus-visible:border-cobalt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/20 sm:w-auto"
      >
        <option value="all">{t('admin.allActions')}</option>
        {AUDIT_ACTIONS.map((action) => (
          <option key={action} value={action}>{action}</option>
        ))}
      </select>
    </div>
    <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div className="hidden overflow-x-auto md:block" aria-busy={loading}>
        {loading && <p role="status" className="sr-only">{t('common.loading')}</p>}
        <table className="w-full border-collapse text-start text-xs">
          <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3 text-start">{t('admin.colTime')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colActor')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colAction')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colDetails')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mountain">
            <AuditTableBody
              loading={loading}
              logs={logs}
              expandedIds={expandedIds}
              onToggleDetails={onToggleDetails}
              t={t}
            />
          </tbody>
        </table>
      </div>

      {loading ? (
        <ul role="status" aria-busy="true" aria-label={t('common.loading')} className="divide-y divide-mountain md:hidden">
          {[1, 2, 3].map((i) => (
            <li key={i} className="space-y-2.5 p-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-9 w-24" />
            </li>
          ))}
        </ul>
      ) : logs.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-muted md:hidden">{t('admin.noAuditLogs')}</p>
      ) : (
        <ul className="divide-y divide-mountain md:hidden">
          {logs.map((log) => (
            <AdminAuditCard
              key={log._id}
              log={log}
              isExpanded={expandedIds.has(log._id)}
              onToggleDetails={onToggleDetails}
              t={t}
            />
          ))}
        </ul>
      )}

      <AdminPaginationBar page={page} totalPages={totalPages} onPageChange={onPageChange} t={t} />
    </div>
  </div>
);
