/**
 * @file Active quiz attempt player with accessible timer announcements,
 * session draft restoration notice, question cards, and submit confirmation dialog.
 */

import React from 'react';
import { Clock, PaperPlaneTilt } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatCountdown } from './quizHelpers';
import { useQuizPlayer } from './useQuizPlayer';

const getOptionCardClass = (checked) =>
  checked
    ? 'border-[#0F766E] bg-[#CCFBF1]/60 font-medium text-[#0B3B3C]'
    : 'border-[#CCFBF1] bg-[#F0FDFA] text-[#335C5D] hover:bg-[#E6F7F5]';

const OptionChoiceRow = ({ opt, qId, inputType, checked, disabled, onSelect, questionType }) => {
  const optId = String(opt._id || opt.id);
  return (
    <label
      className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${getOptionCardClass(
        checked
      )}`}
    >
      <input
        type={inputType}
        name={`attempt-question-${qId}`}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(qId, optId, questionType)}
        className="h-4 w-4 shrink-0 accent-[#0F766E]"
      />
      <span className="flex-1 text-start">
        <bdi>{opt.text}</bdi>
      </span>
    </label>
  );
};

const QuestionPromptCard = ({
  question,
  qIndex,
  selectedIds,
  disabled,
  onSelectOption,
  formatCount,
  t,
}) => {
  const qId = String(question._id || question.id);
  const inputType = question.type === 'multiple_choice' ? 'checkbox' : 'radio';
  const selectedSet = new Set((selectedIds || []).map(String));
  const hintKey =
    question.type === 'multiple_choice' ? 'quiz.selectMultipleHint' : 'quiz.selectOneHint';

  return (
    <fieldset className="rounded-xl border border-[#99F6E4] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCFBF1] pb-3">
        <legend className="font-display text-sm font-semibold text-[#0D2E2F]">
          <span className="me-2 font-mono-tabular text-[#0F766E]">
            {t('quiz.questionNum', { num: qIndex + 1 })}
          </span>
          <bdi>{question.prompt}</bdi>
        </legend>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded bg-[#E6F7F5] px-2 py-0.5 font-medium text-[#0F766E]">
            {t(hintKey)}
          </span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
            {formatCount(question.points ?? 1, 'point')}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {(question.options || []).map((opt) => (
          <OptionChoiceRow
            key={String(opt._id || opt.id)}
            opt={opt}
            qId={qId}
            inputType={inputType}
            checked={selectedSet.has(String(opt._id || opt.id))}
            disabled={disabled}
            onSelect={onSelectOption}
            questionType={question.type}
          />
        ))}
      </div>
    </fieldset>
  );
};

const isLowCountdown = (remainingSeconds) =>
  typeof remainingSeconds === 'number' && remainingSeconds <= 60;

const TimerBadge = ({ expiresAt, remainingSeconds, t }) => {
  if (!expiresAt) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-[#335C5D]">
        <Clock size={15} aria-hidden="true" />
        {t('quiz.untimedShort')}
      </div>
    );
  }
  const colorClass = isLowCountdown(remainingSeconds)
    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
    : 'border-[#99F6E4] bg-[#E6F7F5] text-[#0D2E2F]';

  return (
    <div className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold ${colorClass}`}>
      <Clock size={16} weight="bold" aria-hidden="true" />
      <span dir="ltr" className="font-mono-tabular">
        {formatCountdown(remainingSeconds)}
      </span>
    </div>
  );
};

const PlayerHeaderBar = ({ quiz, attempt, remainingSeconds, answeredCount, totalQuestions, t }) => (
  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#CCFBF1] pb-5">
    <div className="min-w-0 flex-1 text-start">
      <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-[#0F766E]">
        {t('quiz.attemptBadge', { num: attempt.attemptNumber })}
      </span>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        <bdi>{quiz.title}</bdi>
      </h2>
    </div>

    <div className="flex flex-wrap items-center gap-3">
      <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2 text-xs">
        <span className="text-[#4A6F70]">{t('quiz.answeredLabel')}: </span>
        <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
          {answeredCount}/{totalQuestions}
        </span>
      </div>
      <TimerBadge expiresAt={attempt.expiresAt} remainingSeconds={remainingSeconds} t={t} />
    </div>
  </div>
);

const PlayerSubmitBar = ({ answeredCount, totalQuestions, submitting, onOpenConfirm, t }) => (
  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-5">
    <p className="text-xs text-[#4A6F70]">
      <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
        {answeredCount}/{totalQuestions}
      </span>{' '}
      {t('quiz.questionsAnsweredSummary')}
    </p>
    <button
      type="button"
      disabled={submitting}
      onClick={onOpenConfirm}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
    >
      <PaperPlaneTilt size={16} weight="bold" aria-hidden="true" />
      {submitting ? t('quiz.submittingAttempt') : t('quiz.submitAttemptBtn')}
    </button>
  </div>
);

/**
 * Renders an in-progress quiz attempt backed by calibrated countdown and draft persistence.
 * @param {object} props - Component props.
 * @param {object} props.quiz - Quiz metadata (`title`).
 * @param {object} props.attempt - Active attempt record (`_id`/`id`, `attemptNumber`, `expiresAt`).
 * @param {Array<object>} [props.questions=[]] - Server-ordered (optionally shuffled) attempt question snapshot.
 * @param {string} [props.serverNow] - Server timestamp used to calibrate countdown drift.
 * @param {Function} props.onSubmitted - Called with `(result, { wasAutoSubmit })` after submission.
 * @param {Function} props.onError - Called on fatal/409 already-finalized submission errors.
 * @param {Function} props.t - Translation function.
 * @param {Function} props.formatCount - Pluralized counter formatter.
 * @param {Function} props.tServer - Server error translator.
 * @returns {React.ReactElement} Interactive quiz player.
 */
export const QuizPlayer = ({
  quiz,
  attempt,
  questions = [],
  serverNow,
  onSubmitted,
  onError,
  t,
  formatCount,
  tServer,
}) => {
  const player = useQuizPlayer({ attempt, questions, serverNow, onSubmitted, onError, t });
  const confirmMessage =
    player.unansweredCount > 0
      ? t('quiz.confirmSubmitUnansweredMsg', { count: player.unansweredCount })
      : t('quiz.confirmSubmitMsg');

  return (
    <div className="space-y-6">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {player.liveAnnouncement}
      </div>

      <PlayerHeaderBar
        quiz={quiz}
        attempt={attempt}
        remainingSeconds={player.remainingSeconds}
        answeredCount={player.answeredCount}
        totalQuestions={questions.length}
        t={t}
      />

      {player.draftRestored && (
        <AlertBanner variant="info">{t('quiz.draftRestoredNotice')}</AlertBanner>
      )}
      {player.error && (
        <AlertBanner variant="error" onDismiss={() => player.setError('')}>
          {tServer(player.error)}
        </AlertBanner>
      )}

      <div className="space-y-4">
        {questions.map((question, qIndex) => {
          const qId = String(question._id || question.id);
          return (
            <QuestionPromptCard
              key={qId}
              question={question}
              qIndex={qIndex}
              selectedIds={player.answers[qId]}
              disabled={player.submitting}
              onSelectOption={player.selectOption}
              formatCount={formatCount}
              t={t}
            />
          );
        })}
      </div>

      <PlayerSubmitBar
        answeredCount={player.answeredCount}
        totalQuestions={questions.length}
        submitting={player.submitting}
        onOpenConfirm={() => player.setShowConfirm(true)}
        t={t}
      />

      <ConfirmDialog
        open={player.showConfirm}
        onClose={() => !player.submitting && player.setShowConfirm(false)}
        onConfirm={() => player.executeSubmit(false)}
        loading={player.submitting}
        danger={false}
        title={t('quiz.confirmSubmitTitle')}
        message={confirmMessage}
        confirmLabel={t('quiz.submitAttemptBtn')}
      />
    </div>
  );
};
