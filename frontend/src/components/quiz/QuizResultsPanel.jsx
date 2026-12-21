/**
 * @file Post-attempt quiz results view showing score summary, attempt history switcher,
 * and gated answer-key review.
 */

import React from 'react';
import { ArrowClockwise, CheckCircle, Clock, Lock, XCircle } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';

const getAttemptStatusMeta = (attempt, t) => {
  if (attempt.status === 'expired') {
    return {
      label: t('quiz.statusExpired'),
      badgeClass: 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#FDE68A]',
      Icon: Clock,
    };
  }
  if (attempt.passed) {
    return {
      label: t('quiz.statusPassed'),
      badgeClass: 'bg-[#D1FAE5] text-[#065F46] ring-1 ring-[#A7F3D0]',
      Icon: CheckCircle,
    };
  }
  return {
    label: t('quiz.statusNotPassed'),
    badgeClass: 'bg-[#FEE2E2] text-[#991B1B] ring-1 ring-[#FECACA]',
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

  return (
    <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 text-start">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#0F766E]">
              {t('quiz.attemptBadge', { num: attempt.attemptNumber })}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
              <Icon size={14} weight="fill" aria-hidden="true" />
              {statusMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3 pt-1">
            <span dir="ltr" className="font-mono-tabular text-3xl font-bold text-[#0D2E2F]">
              {attempt.percentage ?? 0}%
            </span>
            <span dir="ltr" className="font-mono-tabular text-sm font-semibold text-[#335C5D]">
              {attempt.earnedPoints ?? 0}/{attempt.totalPoints ?? quiz.totalPoints ?? 0} {t('quiz.pointsUnit')}
            </span>
            <span className="text-xs text-[#4A6F70]">
              {t('quiz.passingThresholdLabel')}{' '}
              <span dir="ltr" className="font-mono-tabular font-semibold">
                {passingTarget}%
              </span>
            </span>
          </div>

          {attempt.status === 'expired' && (
            <p className="text-xs text-[#92400E]">{t('quiz.expiredScoreNote')}</p>
          )}
        </div>

        {canRetake && (
          <button
            type="button"
            disabled={startingAttempt}
            onClick={onStartAttempt}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
          >
            <ArrowClockwise size={16} weight="bold" aria-hidden="true" />
            {startingAttempt ? t('quiz.startingAttempt') : t('quiz.retakeBtn')}
          </button>
        )}
      </div>
    </div>
  );
};

const AttemptHistoryList = ({ attempts, activeAttemptId, onSelectAttempt, t }) => {
  if (attempts.length <= 1) return null;

  return (
    <div className="space-y-2">
      <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
        {t('quiz.attemptHistoryHeading')}
      </h3>
      <ul className="divide-y divide-[#CCFBF1] overflow-hidden rounded-xl border border-[#99F6E4] bg-white">
        {attempts.map((item) => {
          const itemId = item._id || item.id;
          const isSelected = itemId === activeAttemptId;
          const statusMeta = getAttemptStatusMeta(item, t);
          return (
            <li
              key={itemId}
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                isSelected ? 'bg-[#E6F7F5]' : 'bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span dir="ltr" className="font-mono-tabular font-bold text-[#0D2E2F]">
                  #{item.attemptNumber}
                </span>
                <span className={`rounded px-2 py-0.5 font-semibold ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
                <span dir="ltr" className="font-mono-tabular text-[#335C5D]">
                  {item.earnedPoints ?? 0}/{item.totalPoints ?? 0} ({item.percentage ?? 0}%)
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSelectAttempt(itemId)}
                disabled={isSelected}
                className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1] disabled:cursor-default disabled:opacity-60"
              >
                {isSelected ? t('quiz.viewingAttempt') : t('quiz.viewAttemptBtn')}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const getOptionReviewClass = (isSelected, isCorrect) => {
  if (isCorrect) return 'border-[#6EE7B7] bg-[#ECFDF5] text-[#065F46]';
  if (isSelected) return 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]';
  return 'border-[#CCFBF1] bg-[#F0FDFA] text-[#335C5D]';
};

const GradedQuestionItem = ({ item, index, t }) => {
  const selectedSet = new Set((item.selectedOptionIds || []).map(String));
  const correctSet = new Set((item.correctOptionIds || []).map(String));

  return (
    <div className="rounded-xl border border-[#99F6E4] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#CCFBF1] pb-2.5">
        <p className="text-sm font-semibold text-[#0D2E2F]">
          <span className="me-2 font-mono-tabular text-[#0F766E]">
            {t('quiz.questionNum', { num: index + 1 })}
          </span>
          <bdi>{item.prompt}</bdi>
        </p>
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`rounded px-2 py-0.5 font-semibold ${
              item.isCorrect ? 'bg-[#D1FAE5] text-[#065F46]' : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {item.isCorrect ? t('quiz.correctLabel') : t('quiz.incorrectLabel')}
          </span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#335C5D]">
            {item.earnedPoints}/{item.points} {t('quiz.pointsUnit')}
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
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${getOptionReviewClass(
                isSelected,
                isCorrect
              )}`}
            >
              <span>
                <bdi>{opt.text}</bdi>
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
        <div className="mt-3 rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] p-3 text-xs text-[#335C5D]">
          <span className="font-semibold text-[#0F766E]">{t('quiz.explanationLabel')}: </span>
          <bdi>{item.explanation}</bdi>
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
    <span className="h-6 w-6 animate-spin rounded-full border-2 border-[#0D9488] border-t-transparent" />
    <span className="sr-only">{t('common.loading')}</span>
  </div>
);

const GradedItemsList = ({ gradedItems, t }) => (
  <div className="space-y-3">
    <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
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
