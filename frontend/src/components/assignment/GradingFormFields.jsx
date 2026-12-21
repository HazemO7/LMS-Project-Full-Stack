/**
 * @file Reusable form subcomponents for instructor grading decisions, score/feedback inputs,
 * and the selected student submission header.
 */

import React from 'react';
import { User } from '@phosphor-icons/react';
import {
  formatAssignmentDate,
  getGraderDisplayName,
  getSubmissionStatusMeta,
} from './assignmentHelpers';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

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

const ScoreField = ({ maxPoints, saving, scoreInput, onScoreChange, t }) => (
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
);

const FeedbackField = ({ isResubmit, saving, feedback, onFeedbackChange, t }) => (
  <div>
    <label htmlFor="grading-feedback" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
      {t('grading.feedbackLabel')}{' '}
      {isResubmit ? (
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
      required={isResubmit}
      disabled={saving}
      value={feedback}
      onChange={(e) => onFeedbackChange(e.target.value)}
      placeholder={
        isResubmit ? t('grading.feedbackResubmitPlaceholder') : t('grading.feedbackPlaceholder')
      }
      className={`bg-white ${INPUT_CLASS}`}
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
        <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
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
    <p className="mt-1 text-xs text-[#047857]">
      {t('grading.gradedByLabel', { name: gradedByName })}
      {gradedAtText ? ` · ${gradedAtText}` : ''}
    </p>
  );
};

const StudentHeaderBadges = ({ submission, statusMeta, t }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
      {t(statusMeta.key)}
    </span>
    {submission.isLate && (
      <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#DC2626]">
        {t('submission.lateBadge')}
      </span>
    )}
    {submission.isEnrolled === false && (
      <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-semibold text-[#334155] ring-1 ring-[#CBD5E1]">
        {t('grading.unenrolledBadge')}
      </span>
    )}
    {submission.student?.isActive === false && (
      <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#991B1B] ring-1 ring-[#FECACA]">
        {t('grading.suspendedBadge')}
      </span>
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

      <StudentHeaderBadges submission={submission} statusMeta={statusMeta} t={t} />
    </div>
  );
};
