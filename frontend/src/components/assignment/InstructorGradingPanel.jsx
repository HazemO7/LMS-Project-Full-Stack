import React, { useState } from 'react';
import { ArrowsClockwise, User } from '@phosphor-icons/react';
import { assignmentsAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { AlertBanner } from '../ui/AlertBanner';
import { SubmissionFilesPreview } from './SubmissionFilesPreview';
import { useInstructorGrading } from './useInstructorGrading';
import {
  buildGradePayload,
  formatAssignmentDate,
  getEntityId,
  getGraderDisplayName,
  getSubmissionStatusMeta,
  SUBMISSION_FILTER_KEYS,
  validateGradeForm,
} from './assignmentHelpers';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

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

const SubmissionRowMeta = ({ sub, maxPoints, lang, t }) => (
  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#4A6F70]">
    {sub.isLate && (
      <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 font-semibold text-[#DC2626]">
        {t('submission.lateBadge')}
      </span>
    )}
    <SubmissionRowScore sub={sub} maxPoints={maxPoints} />
    <span dir="ltr" className="font-mono-tabular">
      #{sub.submissionCount ?? 1}
    </span>
    {sub.submittedAt && <span>{formatAssignmentDate(sub.submittedAt, lang)}</span>}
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

const GRADING_DECISIONS = ['graded', 'resubmit_requested'];

const FORWARD_KEYS = new Set(['ArrowRight', 'ArrowDown']);
const BACKWARD_KEYS = new Set(['ArrowLeft', 'ArrowUp']);

const resolveNextDecision = (key, current) => {
  if (!FORWARD_KEYS.has(key) && !BACKWARD_KEYS.has(key)) return null;
  return current === 'graded' ? 'resubmit_requested' : 'graded';
};

const getRadioButtonClass = (option, active) => {
  if (!active) return 'border border-[#99F6E4] bg-white text-[#335C5D] hover:bg-[#F0FDFA]';
  return option === 'graded' ? 'bg-[#0F766E] text-white' : 'bg-[#D97706] text-white';
};

const DecisionRadioGroup = ({ decision, saving, onDecisionChange, t }) => {
  const handleKeyDown = (e) => {
    const next = resolveNextDecision(e.key, decision);
    if (!next || saving) return;
    e.preventDefault();
    onDecisionChange(next);
    document.getElementById(`grading-decision-${next}`)?.focus();
  };

  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={t('grading.decisionLabel')}
      onKeyDown={handleKeyDown}
    >
      {GRADING_DECISIONS.map((option) => {
        const active = decision === option;
        const labelKey = option === 'graded' ? 'grading.decisionGrade' : 'grading.decisionResubmit';
        return (
          <button
            key={option}
            id={`grading-decision-${option}`}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={saving}
            onClick={() => onDecisionChange(option)}
            className={`min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${getRadioButtonClass(option, active)}`}
          >
            {t(labelKey)}
          </button>
        );
      })}
    </div>
  );
};

const GradingDecisionFields = ({
  decision,
  scoreInput,
  feedback,
  maxPoints,
  saving,
  onDecisionChange,
  onScoreChange,
  onFeedbackChange,
  t,
}) => (
  <div className="space-y-4">
    <DecisionRadioGroup
      decision={decision}
      saving={saving}
      onDecisionChange={onDecisionChange}
      t={t}
    />

    {decision === 'graded' ? (
      <div>
        <label htmlFor="grading-score" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('grading.scoreLabel', { max: maxPoints })}
        </label>
        <input
          id="grading-score"
          type="number"
          min="0"
          max={maxPoints}
          step="any"
          required
          dir="ltr"
          disabled={saving}
          value={scoreInput}
          onChange={(e) => onScoreChange(e.target.value)}
          className={`min-h-[44px] max-w-[180px] bg-white font-mono-tabular ${INPUT_CLASS}`}
        />
      </div>
    ) : (
      <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
        {t('grading.resubmitClearsScoreHint')}
      </p>
    )}

    <div>
      <label htmlFor="grading-feedback" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('grading.feedbackLabel')}{' '}
        {decision === 'resubmit_requested' ? (
          <span className="text-xs font-semibold text-[#DC2626]">({t('grading.requiredTag')})</span>
        ) : (
          <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
        )}
      </label>
      <textarea
        id="grading-feedback"
        rows={3}
        dir="auto"
        maxLength={5000}
        required={decision === 'resubmit_requested'}
        disabled={saving}
        value={feedback}
        onChange={(e) => onFeedbackChange(e.target.value)}
        placeholder={
          decision === 'resubmit_requested'
            ? t('grading.feedbackResubmitPlaceholder')
            : t('grading.feedbackPlaceholder')
        }
        className={`bg-white ${INPUT_CLASS}`}
      />
    </div>
  </div>
);

const GradedByLine = ({ submission, lang, t }) => {
  if (submission.status !== 'graded') return null;
  const gradedByName = getGraderDisplayName(submission.gradedBy, t);
  const gradedAtText = submission.gradedAt ? formatAssignmentDate(submission.gradedAt, lang) : '';
  return (
    <p className="mt-1 text-xs text-[#047857]">
      {t('grading.gradedByLabel', { name: gradedByName })}
      {gradedAtText ? ` · ${gradedAtText}` : ''}
    </p>
  );
};

const SelectedStudentHeader = ({ submission, lang, t }) => {
  const statusMeta = getSubmissionStatusMeta(submission.status);
  const studentName = submission.student?.name || t('grading.unknownStudent');

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#CCFBF1] pb-4">
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
          <User size={18} aria-hidden="true" />
        </div>
        <div className="text-start">
          <h4 className="font-display text-base font-semibold text-[#0D2E2F]">
            <bdi>{studentName}</bdi>
          </h4>
          {submission.student?.email && (
            <p dir="ltr" className="text-xs text-[#4A6F70]">
              {submission.student.email}
            </p>
          )}
          <GradedByLine submission={submission} lang={lang} t={t} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
          {t(statusMeta.key)}
        </span>
        {submission.isLate && (
          <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#DC2626]">
            {t('submission.lateBadge')}
          </span>
        )}
      </div>
    </div>
  );
};

const GradingSubmissionEditor = ({
  submission,
  maxPoints,
  mediaSession,
  onReloadSubmissions,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  const { addToast } = useToast();
  const [decision, setDecision] = useState(() =>
    submission.status === 'resubmit_requested' ? 'resubmit_requested' : 'graded'
  );
  const [scoreInput, setScoreInput] = useState(() =>
    submission.score !== null && submission.score !== undefined ? String(submission.score) : ''
  );
  const [feedback, setFeedback] = useState(() => submission.feedback || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [hasConflict, setHasConflict] = useState(false);

  const handleSubmitGrade = async (e) => {
    e.preventDefault();
    const validationErr = validateGradeForm({ decision, scoreInput, feedback, maxPoints, t });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSaving(true);
    setError('');
    setHasConflict(false);
    try {
      const payload = buildGradePayload({
        decision,
        scoreInput,
        feedback,
        expectedSubmissionCount: submission.submissionCount,
      });
      await assignmentsAPI.gradeSubmission(getEntityId(submission), payload);
      addToast(
        decision === 'graded' ? t('grading.toastGraded') : t('grading.toastResubmitRequested'),
        'success'
      );
      onReloadSubmissions();
      onGraded();
    } catch (err) {
      if (err.status === 409) setHasConflict(true);
      setError(err.message || 'Failed to save grade');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 rounded-2xl border border-[#99F6E4] bg-white p-5">
      <SelectedStudentHeader submission={submission} lang={lang} t={t} />

      <SubmissionFilesPreview
        text={submission.text}
        externalUrl={submission.externalUrl}
        files={submission.files}
        mediaSession={mediaSession}
        t={t}
      />

      <form onSubmit={handleSubmitGrade} className="space-y-4 border-t border-[#CCFBF1] pt-4">
        <h4 className="font-display text-sm font-semibold text-[#0D2E2F]">
          {t('grading.evaluateHeading')}
        </h4>

        {error && (
          <AlertBanner variant="error" onDismiss={() => setError('')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{tServer(error)}</span>
              {hasConflict && (
                <button
                  type="button"
                  onClick={onReloadSubmissions}
                  className="rounded border border-[#DC2626] bg-white px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  {t('grading.reloadLatestBtn')}
                </button>
              )}
            </div>
          </AlertBanner>
        )}

        <GradingDecisionFields
          decision={decision}
          scoreInput={scoreInput}
          feedback={feedback}
          maxPoints={maxPoints}
          saving={saving}
          onDecisionChange={setDecision}
          onScoreChange={setScoreInput}
          onFeedbackChange={setFeedback}
          t={t}
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            {saving ? t('common.saving') : t('grading.saveBtn')}
          </button>
        </div>
      </form>
    </div>
  );
};

const buildEditorKey = (selected) => {
  if (!selected) return 'none';
  const subId = getEntityId(selected);
  const count = selected.submissionCount || 1;
  const updated = selected.updatedAt || '';
  return `${subId}-${count}-${selected.status}-${updated}`;
};

const GradingPanelBody = ({
  state,
  assignment,
  mediaSession,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  if (state.loading) {
    return (
      <div className="space-y-3 py-4" role="status" aria-busy="true">
        <span className="sr-only">{t('common.loading')}</span>
        <div className="h-16 animate-pulse rounded-xl bg-white" />
        <div className="h-16 animate-pulse rounded-xl bg-white" />
      </div>
    );
  }
  if (state.submissions.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[#99F6E4] bg-white p-6 text-center text-sm text-[#4A6F70]">
        {t('grading.noSubmissions')}
      </p>
    );
  }
  const selected = state.selectedSubmission;
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <ul className="space-y-2 lg:col-span-5">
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

export const InstructorGradingPanel = ({
  assignment,
  mediaSession,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  const assignmentId = getEntityId(assignment);
  const state = useInstructorGrading(assignmentId);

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
