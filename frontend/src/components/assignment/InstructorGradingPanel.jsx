/**
 * @file Master-detail instructor grading panel with status filters, refresh control,
 * submission list, and keyed grading editor.
 */

import React from 'react';
import { ArrowsClockwise } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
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
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onSelectFilter(key)}
            className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              active
                ? 'bg-[#0F766E] text-white'
                : 'border border-[#99F6E4] bg-white text-[#335C5D] hover:bg-[#F0FDFA]'
            }`}
          >
            {t(FILTER_LABEL_KEY[key])}
          </button>
        );
      })}
    </div>

    <button
      type="button"
      disabled={loading}
      onClick={onRefresh}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-50"
    >
      <ArrowsClockwise size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
      {t('grading.refreshBtn')}
    </button>
  </div>
);

const SubmissionRowScore = ({ sub, maxPoints }) => {
  if (sub.status !== 'graded') return null;
  if (sub.score === null || sub.score === undefined) return null;
  return (
    <span dir="ltr" className="font-mono-tabular font-semibold text-[#065F46]">
      {sub.score}/{maxPoints}
    </span>
  );
};

const SubmissionRowBadges = ({ sub, t }) => (
  <>
    {sub.isLate && (
      <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 font-semibold text-[#DC2626]">
        {t('submission.lateBadge')}
      </span>
    )}
    {sub.isEnrolled === false && (
      <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-semibold text-[#334155] ring-1 ring-[#CBD5E1]">
        {t('grading.unenrolledBadge')}
      </span>
    )}
    {sub.student?.isActive === false && (
      <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 font-semibold text-[#991B1B] ring-1 ring-[#FECACA]">
        {t('grading.suspendedBadge')}
      </span>
    )}
  </>
);

const SubmissionRowMeta = ({ sub, maxPoints, lang, t }) => (
  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#4A6F70]">
    <SubmissionRowBadges sub={sub} t={t} />
    <SubmissionRowScore sub={sub} maxPoints={maxPoints} />
    <span dir="ltr" className="font-mono-tabular">
      #{sub.submissionCount ?? 1}
    </span>
    {sub.submittedAt && (
      <span dir="ltr" className="font-mono-tabular">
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
        className={`w-full rounded-xl border p-3 text-start transition-colors ${
          isSelected
            ? 'border-[#0D9488] bg-[#CCFBF1]/50'
            : 'border-[#CCFBF1] bg-white hover:bg-[#F0FDFA]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#0D2E2F]">
              <bdi>{studentName}</bdi>
            </p>
            {sub.student?.email && (
              <p dir="ltr" className="truncate text-xs text-[#4A6F70]">
                {sub.student.email}
              </p>
            )}
          </div>
          <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}>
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
    <div className="h-16 animate-pulse rounded-xl bg-white" />
    <div className="h-16 animate-pulse rounded-xl bg-white" />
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
      <p className="rounded-xl border border-dashed border-[#99F6E4] bg-white p-6 text-center text-sm text-[#4A6F70]">
        {t('grading.noSubmissions')}
      </p>
    );
  }
  const selected = state.selectedSubmission;
  const listClass = state.loading
    ? 'space-y-2 opacity-60 transition-opacity lg:col-span-5'
    : 'space-y-2 lg:col-span-5';

  return (
    <div className="grid gap-4 lg:grid-cols-12">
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
    <div className="space-y-4 rounded-2xl border border-[#99F6E4] bg-[#F0FDFA]/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-[#0D2E2F]">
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
