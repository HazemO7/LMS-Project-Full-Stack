/**
 * @file Master-detail instructor grading panel with status filters, refresh control,
 * submission list, and keyed grading editor.
 */

import React from 'react';
import { ArrowsClockwise } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { GradingSubmissionEditor } from './GradingSubmissionEditor';
import { useInstructorGrading } from './useInstructorGrading';
import {
  formatAssignmentDate,
  getEntityId,
  getSubmissionStatusMeta,
  SUBMISSION_FILTER_KEYS,
} from './assignmentHelpers';

const FILTER_LABEL_KEY = {
  all: 'grading.filterAll',
  submitted: 'grading.filterSubmitted',
  resubmit_requested: 'grading.filterResubmit',
  graded: 'grading.filterGraded',
  late: 'grading.filterLate',
};

const FilterToolbar = ({ activeFilter, onSelectFilter, onRefresh, loading, t }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('grading.filterGroupAria')}>
      {SUBMISSION_FILTER_KEYS.map((key) => {
        const active = activeFilter === key;
        return (
          <Button
            key={key}
            type="button"
            variant={active ? 'default' : 'outline'}
            aria-pressed={active}
            onClick={() => onSelectFilter(key)}
            className="text-xs font-semibold"
          >
            {t(FILTER_LABEL_KEY[key])}
          </Button>
        );
      })}
    </div>

    <Button
      type="button"
      variant="outline"
      disabled={loading}
      onClick={onRefresh}
      className="text-xs font-semibold"
    >
      <ArrowsClockwise size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
      {t('grading.refreshBtn')}
    </Button>
  </div>
);

const SubmissionRowScore = ({ sub, maxPoints }) => {
  if (sub.status !== 'graded') return null;
  if (sub.score === null || sub.score === undefined) return null;
  return (
    <span dir="ltr" className="font-mono-tabular font-semibold text-success">
      {sub.score}/{maxPoints}
    </span>
  );
};

const SubmissionRowBadges = ({ sub, t }) => (
  <>
    {sub.isLate && (
      <Badge variant="destructive">{t('submission.lateBadge')}</Badge>
    )}
    {sub.isEnrolled === false && (
      <Badge variant="default">{t('grading.unenrolledBadge')}</Badge>
    )}
    {sub.student?.isActive === false && (
      <Badge variant="destructive">{t('grading.suspendedBadge')}</Badge>
    )}
  </>
);

const SubmissionRowMeta = ({ sub, maxPoints, lang, t }) => (
  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
    <SubmissionRowBadges sub={sub} t={t} />
    <SubmissionRowScore sub={sub} maxPoints={maxPoints} />
    <span dir="ltr" className="font-mono-tabular">
      #{sub.submissionCount ?? 1}
    </span>
    {sub.submittedAt && (
      <span className="tabular-nums">
        {formatAssignmentDate(sub.submittedAt, lang)}
      </span>
    )}
  </div>
);

const SubmissionRowButton = ({ sub, isSelected, maxPoints, onSelect, lang, t }) => {
  const subId = getEntityId(sub);
  const statusMeta = getSubmissionStatusMeta(sub.status);
  const studentName = sub.student?.name || t('grading.unknownStudent');

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(subId)}
        aria-current={isSelected ? 'true' : undefined}
        className={`w-full p-3.5 text-start transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cobalt ${
          isSelected
            ? 'bg-cobalt-soft/55 ring-1 ring-inset ring-valley-line dark:bg-cobalt-soft'
            : 'bg-surface hover:bg-elevated/70'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm font-semibold text-ink ltr:text-left rtl:text-right">
              {studentName}
            </p>
            {sub.student?.email && (
              <p dir="ltr" className="truncate text-xs text-ink-muted">
                {sub.student.email}
              </p>
            )}
          </div>
          <span className={`shrink-0 rounded-xs px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
            {t(statusMeta.key)}
          </span>
        </div>

        <SubmissionRowMeta sub={sub} maxPoints={maxPoints} lang={lang} t={t} />
      </button>
    </li>
  );
};

// Key includes revision count, status, and updatedAt so GradingSubmissionEditor resets
// stale local score/feedback drafts whenever the selected submission updates on the server.
const buildEditorKey = (selected) => {
  if (!selected) return 'none';
  const subId = getEntityId(selected);
  const count = selected.submissionCount || 1;
  const updated = selected.updatedAt || '';
  return `${subId}-${count}-${selected.status}-${updated}`;
};

const GradingLoadingSkeleton = ({ t }) => (
  <div className="space-y-3 py-4" role="status" aria-busy="true">
    <span className="sr-only">{t('common.loading')}</span>
    <Skeleton className="h-16 w-full" />
    <Skeleton className="h-16 w-full" />
  </div>
);

const GradingPanelBody = ({
  state,
  assignment,
  mediaSession,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  if (state.loading && state.submissions.length === 0) {
    return <GradingLoadingSkeleton t={t} />;
  }
  if (state.submissions.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-strong bg-recessed p-6 text-center text-sm text-ink-muted">
        {t('grading.noSubmissions')}
      </p>
    );
  }
  const selected = state.selectedSubmission;
  const listClass = state.loading
    ? 'divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface opacity-60 transition-opacity lg:col-span-5'
    : 'divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface lg:col-span-5';

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <ul className={listClass} aria-busy={state.loading}>
        {state.submissions.map((sub) => {
          const subId = getEntityId(sub);
          return (
            <SubmissionRowButton
              key={subId}
              sub={sub}
              isSelected={subId === state.selectedId}
              maxPoints={assignment.maxPoints}
              onSelect={state.setSelectedId}
              lang={lang}
              t={t}
            />
          );
        })}
      </ul>

      <div className="lg:col-span-7">
        {selected && (
          <GradingSubmissionEditor
            key={buildEditorKey(selected)}
            submission={selected}
            maxPoints={assignment.maxPoints}
            mediaSession={mediaSession}
            onReloadSubmissions={state.refreshSubmissions}
            onGraded={onGraded}
            t={t}
            tServer={tServer}
            lang={lang}
          />
        )}
      </div>
    </div>
  );
};

/**
 * Renders the filterable submissions list and grading editor for course instructors/admins.
 * @param {object} props - Component props.
 * @param {object} props.assignment - Assignment metadata (`_id`/`id`, `maxPoints`).
 * @param {{sessionReady: boolean, mediaError: string|null}} [props.mediaSession] - Media cookie session state.
 * @param {string} [props.initialSubmissionId=''] - Deep-linked submission ID from dashboard/URL params.
 * @param {Function} [props.onInvalidSubmission] - Called once if a deep-linked submission is missing from `all`.
 * @param {Function} props.onGraded - Callback triggered after saving a grade or resubmission request.
 * @param {Function} props.t - Translation function.
 * @param {Function} props.tServer - Server error translator.
 * @param {string} props.lang - Active UI locale code.
 * @returns {React.ReactElement} Instructor grading panel.
 */
export const InstructorGradingPanel = ({
  assignment,
  mediaSession,
  initialSubmissionId = '',
  onInvalidSubmission,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  const assignmentId = getEntityId(assignment);
  const state = useInstructorGrading({ assignmentId, initialSubmissionId, onInvalidSubmission });

  return (
    <div className="space-y-4 border-t border-mountain pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-ink">
          {t('grading.panelHeading')}
        </h3>
      </div>

      <FilterToolbar
        activeFilter={state.activeFilter}
        onSelectFilter={state.setActiveFilter}
        onRefresh={state.refreshSubmissions}
        loading={state.loading}
        t={t}
      />

      {state.loadError && (
        <AlertBanner variant="error">{tServer(state.loadError)}</AlertBanner>
      )}

      <GradingPanelBody
        state={state}
        assignment={assignment}
        mediaSession={mediaSession}
        onGraded={onGraded}
        t={t}
        tServer={tServer}
        lang={lang}
      />
    </div>
  );
};
