/**
 * @file Reusable form subcomponents for instructor grading decisions, score/feedback inputs,
 * and the selected student submission header.
 */

import React from 'react';
import { User } from '@phosphor-icons/react';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import {
  formatAssignmentDate,
  getGraderDisplayName,
  getSubmissionStatusMeta,
} from './assignmentHelpers';

const GRADING_DECISIONS = ['graded', 'resubmit_requested'];

const FORWARD_KEYS = new Set(['ArrowRight', 'ArrowDown']);
const BACKWARD_KEYS = new Set(['ArrowLeft', 'ArrowUp']);

const resolveNextDecision = (key, current) => {
  if (!FORWARD_KEYS.has(key) && !BACKWARD_KEYS.has(key)) return null;
  return current === 'graded' ? 'resubmit_requested' : 'graded';
};

const getRadioButtonClass = (option, active) => {
  if (!active) {
    return 'border border-strong bg-surface text-ink-secondary hover:bg-recessed hover:text-ink';
  }
  return option === 'graded'
    ? 'border border-success-border bg-success-bg text-success ring-1 ring-success-border'
    : 'border border-warning-border bg-warning-bg text-warning ring-1 ring-warning-border';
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
            className={`min-h-11 rounded-sm px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50 ${getRadioButtonClass(option, active)}`}
          >
            {t(labelKey)}
          </button>
        );
      })}
    </div>
  );
};

const ScoreField = ({ maxPoints, saving, scoreInput, onScoreChange, t }) => (
  <div>
    <Label htmlFor="grading-score" className="mb-1.5">
      {t('grading.scoreLabel', { max: maxPoints })}
    </Label>
    <Input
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
      className="max-w-[180px] font-mono-tabular"
    />
  </div>
);

const FeedbackField = ({ isResubmit, saving, feedback, onFeedbackChange, t }) => (
  <div>
    <Label htmlFor="grading-feedback" className="mb-1.5">
      {t('grading.feedbackLabel')}{' '}
      {isResubmit ? (
        <span className="text-xs font-semibold text-danger">({t('grading.requiredTag')})</span>
      ) : (
        <span className="text-xs font-normal text-ink-muted">{t('modal.optional')}</span>
      )}
    </Label>
    <Textarea
      id="grading-feedback"
      rows={3}
      dir={feedback ? 'auto' : undefined}
      maxLength={5000}
      required={isResubmit}
      disabled={saving}
      value={feedback}
      onChange={(e) => onFeedbackChange(e.target.value)}
      placeholder={
        isResubmit ? t('grading.feedbackResubmitPlaceholder') : t('grading.feedbackPlaceholder')
      }
    />
  </div>
);

/**
 * Renders the grading decision radio group, conditional score field, and feedback textarea.
 * When `resubmit_requested` is active, the score input is hidden because resubmission clears the score.
 * @param {object} props - Component props.
 * @param {'graded'|'resubmit_requested'} props.decision - Active grading decision.
 * @param {string} props.scoreInput - Controlled numeric score input value.
 * @param {string} props.feedback - Controlled feedback text.
 * @param {number} props.maxPoints - Upper bound for the score input.
 * @param {boolean} props.saving - Disables controls while saving.
 * @param {Function} props.onDecisionChange - Callback for decision changes.
 * @param {Function} props.onScoreChange - Callback for score edits.
 * @param {Function} props.onFeedbackChange - Callback for feedback edits.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Grading decision form fields.
 */
export const GradingDecisionFields = ({
  decision,
  scoreInput,
  feedback,
  maxPoints,
  saving,
  onDecisionChange,
  onScoreChange,
  onFeedbackChange,
  t,
}) => {
  const isResubmit = decision === 'resubmit_requested';
  return (
    <div className="space-y-4">
      <DecisionRadioGroup
        decision={decision}
        saving={saving}
        onDecisionChange={onDecisionChange}
        t={t}
      />

      {isResubmit ? (
        <p className="rounded-sm border border-warning-border bg-warning-bg px-3 py-2 text-xs text-warning">
          {t('grading.resubmitClearsScoreHint')}
        </p>
      ) : (
        <ScoreField
          maxPoints={maxPoints}
          saving={saving}
          scoreInput={scoreInput}
          onScoreChange={onScoreChange}
          t={t}
        />
      )}

      <FeedbackField
        isResubmit={isResubmit}
        saving={saving}
        feedback={feedback}
        onFeedbackChange={onFeedbackChange}
        t={t}
      />
    </div>
  );
};

const GradedByLine = ({ submission, lang, t }) => {
  if (submission.status !== 'graded') return null;
  const gradedByName = getGraderDisplayName(submission.gradedBy, t);
  const gradedAtText = submission.gradedAt ? formatAssignmentDate(submission.gradedAt, lang) : '';
  return (
    <p className="mt-1 text-xs tabular-nums text-success">
      {t('grading.gradedByLabel', { name: gradedByName })}
      {gradedAtText ? ` · ${gradedAtText}` : ''}
    </p>
  );
};

const StudentHeaderBadges = ({ submission, statusMeta, t }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className={`inline-flex items-center rounded-xs px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
      {t(statusMeta.key)}
    </span>
    {submission.isLate && (
      <Badge variant="destructive">{t('submission.lateBadge')}</Badge>
    )}
    {submission.isEnrolled === false && (
      <Badge variant="default">{t('grading.unenrolledBadge')}</Badge>
    )}
    {submission.student?.isActive === false && (
      <Badge variant="destructive">{t('grading.suspendedBadge')}</Badge>
    )}
  </div>
);

/**
 * Displays the selected student's identity, grading audit line (when graded), and status badges.
 * @param {object} props - Component props.
 * @param {object} props.submission - Submission record being reviewed.
 * @param {string} props.lang - Active UI locale code.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Selected student header summary.
 */
export const SelectedStudentHeader = ({ submission, lang, t }) => {
  const statusMeta = getSubmissionStatusMeta(submission.status);
  const studentName = submission.student?.name || t('grading.unknownStudent');

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-mountain pb-4">
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
          <User size={18} aria-hidden="true" />
        </div>
        <div className="text-start">
          <h4 dir="auto" className="font-display text-base font-semibold text-ink ltr:text-left rtl:text-right">
            {studentName}
          </h4>
          {submission.student?.email && (
            <p dir="ltr" className="text-xs text-ink-muted">
              {submission.student.email}
            </p>
          )}
          <GradedByLine submission={submission} lang={lang} t={t} />
        </div>
      </div>

      <StudentHeaderBadges submission={submission} statusMeta={statusMeta} t={t} />
    </div>
  );
};
