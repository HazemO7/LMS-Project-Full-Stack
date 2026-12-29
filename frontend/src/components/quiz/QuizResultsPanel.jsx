/**
 * @file Post-attempt quiz results view showing score summary, attempt history switcher,
 * and gated answer-key review.
 */

import React from 'react';
import { ArrowClockwise, CheckCircle, Clock, Lock, XCircle } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';

const getAttemptStatusMeta = (attempt, t) => {
  if (attempt.status === 'expired') {
    return {
      label: t('quiz.statusExpired'),
      badgeVariant: 'warning',
      Icon: Clock,
    };
  }
  if (attempt.passed) {
    return {
      label: t('quiz.statusPassed'),
      badgeVariant: 'success',
      Icon: CheckCircle,
    };
  }
  return {
    label: t('quiz.statusNotPassed'),
    badgeVariant: 'destructive',
    Icon: XCircle,
  };
};

const AttemptSummaryCard = ({
  quiz,
  attempt,
  canRetake,
  startingAttempt,
  onStartAttempt,
  t,
}) => {
  const statusMeta = getAttemptStatusMeta(attempt, t);
  const { Icon } = statusMeta;
  // Prefer the passingScoreSnapshot captured when the attempt ran so later edits do not alter history.
  const passingTarget = attempt.passingScoreSnapshot ?? quiz.passingScore ?? 70;
  const scorePercent = Math.max(0, Math.min(100, Number(attempt.percentage ?? 0)));
  const scoreBarClass =
    attempt.status === 'expired'
      ? 'bg-warning'
      : attempt.passed
        ? 'bg-success'
        : 'bg-danger';

  return (
    <div className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2 text-start">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="cobalt" className="tabular-nums">
              {t('quiz.attemptBadge', { num: attempt.attemptNumber })}
            </Badge>
            <Badge variant={statusMeta.badgeVariant}>
              <Icon size={14} weight="fill" aria-hidden="true" />
              {statusMeta.label}
            </Badge>
          </div>

          <div className="flex flex-wrap items-baseline gap-3 pt-1">
            <span dir="ltr" className="font-mono-tabular text-3xl font-bold text-ink">
              {attempt.percentage ?? 0}%
            </span>
            <span className="text-sm font-semibold text-ink-secondary">
              <span dir="ltr" className="font-mono-tabular">
                {attempt.earnedPoints ?? 0}/{attempt.totalPoints ?? quiz.totalPoints ?? 0}
              </span>{' '}
              {t('quiz.pointsUnit')}
            </span>
            <span className="text-xs text-ink-muted">
              {t('quiz.passingThresholdLabel')}{' '}
              <span dir="ltr" className="font-mono-tabular font-semibold text-ink-secondary">
                {passingTarget}%
              </span>
            </span>
          </div>

          <Progress
            value={scorePercent}
            className="h-2 max-w-xs"
            indicatorClassName={scoreBarClass}
          />

          {attempt.status === 'expired' && (
            <p className="text-xs text-warning">{t('quiz.expiredScoreNote')}</p>
          )}
        </div>

        {canRetake && (
          <Button
            type="button"
            variant="default"
            disabled={startingAttempt}
            onClick={onStartAttempt}
            className="w-full justify-center sm:w-auto"
          >
            <ArrowClockwise size={16} weight="bold" aria-hidden="true" />
            {startingAttempt ? t('quiz.startingAttempt') : t('quiz.retakeBtn')}
          </Button>
        )}
      </div>
    </div>
  );
};

const AttemptHistoryList = ({ attempts, activeAttemptId, onSelectAttempt, t }) => {
  if (attempts.length <= 1) return null;

  return (
    <div className="space-y-2">
      <h3 className="font-display text-sm font-semibold text-ink">
        {t('quiz.attemptHistoryHeading')}
      </h3>
      <ul className="divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface">
        {attempts.map((item) => {
          const itemId = item._id || item.id;
          const isSelected = itemId === activeAttemptId;
          const statusMeta = getAttemptStatusMeta(item, t);
          return (
            <li
              key={itemId}
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                isSelected ? 'bg-cobalt-soft/55 dark:bg-cobalt-soft' : 'bg-surface hover:bg-elevated/60'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span dir="ltr" className="font-mono-tabular font-bold text-ink">
                  #{item.attemptNumber}
                </span>
                <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
                <span dir="ltr" className="font-mono-tabular text-ink-secondary">
                  {item.earnedPoints ?? 0}/{item.totalPoints ?? 0} ({item.percentage ?? 0}%)
                </span>
              </div>

              <Button
                type="button"
                variant={isSelected ? 'secondary' : 'outline'}
                onClick={() => onSelectAttempt(itemId)}
                disabled={isSelected}
              >
                {isSelected ? t('quiz.viewingAttempt') : t('quiz.viewAttemptBtn')}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const getOptionReviewClass = (isSelected, isCorrect) => {
  if (isCorrect) return 'border-success-border bg-success-bg text-success';
  if (isSelected) return 'border-danger-border bg-danger-bg text-danger';
  return 'border-mountain bg-recessed text-ink-secondary';
};

const GradedQuestionItem = ({ item, index, t }) => {
  const selectedSet = new Set((item.selectedOptionIds || []).map(String));
  const correctSet = new Set((item.correctOptionIds || []).map(String));

  return (
    <div className="rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-mountain pb-2.5">
        <p dir="auto" className="text-sm font-semibold text-ink ltr:text-left rtl:text-right">
          <span className="me-2 tabular-nums text-cobalt-ink">
            {t('quiz.questionNum', { num: index + 1 })}
          </span>
          {item.prompt}
        </p>
        <div className="flex items-center gap-2 text-xs">
          <Badge variant={item.isCorrect ? 'success' : 'destructive'}>
            {item.isCorrect ? t('quiz.correctLabel') : t('quiz.incorrectLabel')}
          </Badge>
          <span className="font-semibold text-ink-secondary">
            <span dir="ltr" className="font-mono-tabular text-ink">
              {item.earnedPoints}/{item.points}
            </span>{' '}
            {t('quiz.pointsUnit')}
          </span>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5">
        {(item.options || []).map((opt) => {
          const optId = String(opt._id || opt.id);
          const isSelected = selectedSet.has(optId);
          const isCorrect = correctSet.has(optId);
          return (
            <li
              key={optId}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xs border px-3 py-2 text-xs ${getOptionReviewClass(
                isSelected,
                isCorrect
              )}`}
            >
              <span dir="auto" className="ltr:text-left rtl:text-right">
                {opt.text}
              </span>
              <div className="flex items-center gap-1.5 font-semibold">
                {isSelected && <span>{t('quiz.yourAnswerTag')}</span>}
                {isCorrect && <span>{t('quiz.correctAnswerTag')}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      {item.explanation && (
        <div
          dir="auto"
          className="mt-3 rounded-sm border border-valley-line/60 bg-cobalt-soft/40 p-3 text-xs leading-relaxed text-ink-secondary dark:bg-cobalt-soft/30 ltr:text-left rtl:text-right"
        >
          <span className="font-semibold text-cobalt-ink">{t('quiz.explanationLabel')}: </span>
          {item.explanation}
        </div>
      )}
    </div>
  );
};

const LockedAnswersNotice = ({ maxAttempts, t }) => {
  const lockMsg =
    (maxAttempts ?? 0) > 0
      ? t('quiz.answersLockedUntilPassOrCap')
      : t('quiz.answersLockedUntilPass');

  return (
    <AlertBanner variant="info">
      <span className="inline-flex items-center gap-1.5">
        <Lock size={15} aria-hidden="true" />
        {lockMsg}
      </span>
    </AlertBanner>
  );
};

const ReviewLoadingSpinner = ({ t }) => (
  <div className="flex items-center justify-center py-8" role="status">
    <span className="h-6 w-6 animate-spin rounded-full border-2 border-cobalt-ink border-t-transparent" />
    <span className="sr-only">{t('common.loading')}</span>
  </div>
);

const GradedItemsList = ({ gradedItems, t }) => (
  <div className="space-y-3">
    <h3 className="font-display text-sm font-semibold text-ink">
      {t('quiz.answerKeyHeading')}
    </h3>
    {gradedItems.map((item, idx) => (
      <GradedQuestionItem key={item.questionId || idx} item={item} index={idx} t={t} />
    ))}
  </div>
);

const AnswerKeyReviewSection = ({
  quiz,
  activeAttempt,
  canRevealAnswers,
  loadingAttempt,
  t,
}) => {
  if (!canRevealAnswers) return <LockedAnswersNotice maxAttempts={quiz.maxAttempts} t={t} />;
  if (loadingAttempt) return <ReviewLoadingSpinner t={t} />;

  const gradedItems = Array.isArray(activeAttempt?.gradedItems) ? activeAttempt.gradedItems : [];
  if (gradedItems.length > 0) return <GradedItemsList gradedItems={gradedItems} t={t} />;
  if (activeAttempt?.status === 'expired') {
    return <AlertBanner variant="warning">{t('quiz.noGradedItemsExpired')}</AlertBanner>;
  }
  return null;
};

/**
 * Displays the active attempt's score card, multi-attempt history list, and answer key review when unlocked.
 * @param {object} props - Component props.
 * @param {object} props.quiz - Quiz metadata (`passingScore`, `totalPoints`, `maxAttempts`).
 * @param {object|null} props.activeAttempt - Attempt currently selected for display.
 * @param {Array<object>} [props.attempts=[]] - All finalized attempts for history switching.
 * @param {boolean} [props.canRevealAnswers=false] - Server flag gating answer-key visibility until pass/cap.
 * @param {boolean} [props.canRetake=false] - Whether the student may start another attempt.
 * @param {boolean} [props.loadingAttempt=false] - Shows spinner while fetching another attempt's breakdown.
 * @param {boolean} [props.startingAttempt=false] - Disables retake button while starting an attempt.
 * @param {Function} props.onSelectAttempt - Handler to load a past attempt by ID.
 * @param {Function} props.onStartAttempt - Handler to launch a retake attempt.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement|null} Results panel, or `null` when no attempt is selected.
 */
export const QuizResultsPanel = ({
  quiz,
  activeAttempt,
  attempts = [],
  canRevealAnswers = false,
  canRetake = false,
  loadingAttempt = false,
  startingAttempt = false,
  onSelectAttempt,
  onStartAttempt,
  t,
}) => {
  if (!activeAttempt) return null;
  const activeAttemptId = activeAttempt._id || activeAttempt.id;

  return (
    <div className="space-y-6">
      <AttemptSummaryCard
        quiz={quiz}
        attempt={activeAttempt}
        canRetake={canRetake}
        startingAttempt={startingAttempt}
        onStartAttempt={onStartAttempt}
        t={t}
      />

      <AttemptHistoryList
        attempts={attempts}
        activeAttemptId={activeAttemptId}
        onSelectAttempt={onSelectAttempt}
        t={t}
      />

      <AnswerKeyReviewSection
        quiz={quiz}
        activeAttempt={activeAttempt}
        canRevealAnswers={canRevealAnswers}
        loadingAttempt={loadingAttempt}
        t={t}
      />
    </div>
  );
};
