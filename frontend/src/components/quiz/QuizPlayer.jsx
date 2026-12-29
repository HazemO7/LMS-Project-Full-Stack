/**
 * @file Active quiz attempt player with accessible timer announcements,
 * session draft restoration notice, question cards, and submit confirmation dialog.
 */

import React from 'react';
import { Clock, PaperPlaneTilt } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Progress } from '../ui/progress';
import { formatCountdown } from './quizHelpers';
import { useQuizPlayer } from './useQuizPlayer';

const getOptionCardClass = (checked) =>
  checked
    ? 'border-cobalt/60 bg-cobalt-soft/65 font-semibold text-cobalt-ink ring-1 ring-inset ring-cobalt/30 dark:bg-cobalt-soft'
    : 'border-mountain bg-recessed text-ink-secondary hover:bg-elevated hover:text-ink';

const OptionChoiceRow = ({ opt, qId, inputType, checked, disabled, onSelect, questionType }) => {
  const optId = String(opt._id || opt.id);
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-2.5 text-sm transition-colors focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-cobalt ${getOptionCardClass(
        checked
      )}`}
    >
      <input
        type={inputType}
        name={`attempt-question-${qId}`}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(qId, optId, questionType)}
        className="h-4 w-4 shrink-0 accent-cobalt"
      />
      <span dir="auto" className="flex-1 text-start ltr:text-left rtl:text-right">
        {opt.text}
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
    <fieldset className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mountain pb-3">
        <legend
          dir="auto"
          className="font-display text-sm font-semibold text-ink ltr:text-left rtl:text-right"
        >
          <span className="me-2 tabular-nums text-cobalt-ink">
            {t('quiz.questionNum', { num: qIndex + 1 })}
          </span>
          {question.prompt}
        </legend>
        <div className="flex items-center gap-2 text-xs">
          <Badge variant="default">{t(hintKey)}</Badge>
          <span className="font-semibold tabular-nums text-ink">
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
      <div className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-mountain bg-recessed px-3 py-2 text-xs font-medium text-ink-secondary">
        <Clock size={15} aria-hidden="true" />
        {t('quiz.untimedShort')}
      </div>
    );
  }
  const low = isLowCountdown(remainingSeconds);
  const colorClass = low
    ? 'border-danger-border bg-danger-bg text-danger'
    : 'border-valley-line bg-cobalt-soft text-cobalt-ink';

  return (
    <div className={`inline-flex min-h-10 items-center gap-2 rounded-sm border px-3.5 py-2 text-sm font-semibold ${colorClass}`}>
      {low && <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />}
      <Clock size={16} weight="bold" aria-hidden="true" />
      <span dir="ltr" className="font-mono-tabular">
        {formatCountdown(remainingSeconds)}
      </span>
    </div>
  );
};

const PlayerHeaderBar = ({ quiz, attempt, remainingSeconds, answeredCount, totalQuestions, t }) => {
  const progressPct = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  return (
    <div className="border-b border-mountain pb-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 text-start">
          <Badge variant="cobalt" className="tabular-nums">
            {t('quiz.attemptBadge', { num: attempt.attemptNumber })}
          </Badge>
          <h2
            dir="auto"
            className="mt-2 font-display text-2xl font-bold tracking-tight text-ink ltr:text-left rtl:text-right"
          >
            {quiz.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-mountain bg-recessed px-3 py-2 text-xs">
            <span className="text-ink-muted">{t('quiz.answeredLabel')}:</span>
            <span dir="ltr" className="font-mono-tabular font-semibold text-ink">
              {answeredCount}/{totalQuestions}
            </span>
          </div>
          <TimerBadge expiresAt={attempt.expiresAt} remainingSeconds={remainingSeconds} t={t} />
        </div>
      </div>

      {totalQuestions > 0 && (
        <Progress
          value={progressPct}
          className="mt-4 h-1.5"
          indicatorClassName="bg-cobalt"
        />
      )}
    </div>
  );
};

const PlayerSubmitBar = ({ answeredCount, totalQuestions, submitting, onOpenConfirm, t }) => (
  <div className="flex flex-col items-stretch gap-3 border-t border-mountain pt-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
    <p className="text-xs text-ink-muted">
      <span dir="ltr" className="font-mono-tabular font-semibold text-ink">
        {answeredCount}/{totalQuestions}
      </span>{' '}
      {t('quiz.questionsAnsweredSummary')}
    </p>
    <Button
      type="button"
      variant="default"
      disabled={submitting}
      onClick={onOpenConfirm}
      className="w-full justify-center px-5 sm:w-auto"
    >
      <PaperPlaneTilt size={16} weight="bold" aria-hidden="true" />
      {submitting ? t('quiz.submittingAttempt') : t('quiz.submitAttemptBtn')}
    </Button>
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
