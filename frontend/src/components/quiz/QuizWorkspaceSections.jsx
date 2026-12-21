/**
 * @file Presentational sections for the quiz workspace overview: header badges,
 * metadata strip, instructor answer-key preview, student intro card, and footer navigation.
 */

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  PencilSimple,
  Play,
  Trash,
} from '@phosphor-icons/react';

const formatTimeBadge = (quiz, formatCount, t) => {
  if (!quiz.timeLimitMinutes) return t('quiz.untimedShort');
  return formatCount(quiz.timeLimitMinutes, 'minute');
};

const formatAttemptsBadge = (quiz, formatCount, t) => {
  const maxAttempts = quiz.maxAttempts ?? 0;
  if (maxAttempts <= 0) return t('quiz.unlimitedAttempts');
  return formatCount(maxAttempts, 'attempt');
};

const resolveQuestionCount = (quiz) => {
  if (quiz.questionCount != null) return quiz.questionCount;
  if (Array.isArray(quiz.questions)) return quiz.questions.length;
  return 0;
};

/**
 * Displays compact quiz summary badges (question count, points, time limit, passing score, attempt cap).
 * @param {object} props - Component props.
 * @param {object} props.quiz - Quiz record.
 * @param {Function} props.formatCount - Pluralized counter formatter.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Metadata pill strip.
 */
export const QuizMetadataStrip = ({ quiz, formatCount, t }) => (
  <div className="flex flex-wrap gap-2 text-xs">
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {formatCount(resolveQuestionCount(quiz), 'question')}
    </span>
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {formatCount(quiz.totalPoints ?? 0, 'point')}
    </span>
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {formatTimeBadge(quiz, formatCount, t)}
    </span>
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {t('quiz.passingThresholdLabel')}{' '}
      <span dir="ltr" className="font-mono-tabular font-semibold">
        {quiz.passingScore ?? 70}%
      </span>
    </span>
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {formatAttemptsBadge(quiz, formatCount, t)}
    </span>
  </div>
);

const QuizHeaderBadges = ({ quiz, moduleTitle, canManage, t }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
      <bdi>{moduleTitle || t('quiz.courseFinalTitle')}</bdi>
    </span>
    {canManage && (
      <span
        className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
          quiz.isPublished ? 'bg-[#D1FAE5] text-[#065F46]' : 'bg-[#FEF3C7] text-[#92400E]'
        }`}
      >
        {quiz.isPublished ? t('courseStatus.published') : t('courseStatus.draft')}
      </span>
    )}
    {canManage && quiz.hasAttempts && (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-semibold text-[#92400E]">
        <Lock size={12} aria-hidden="true" />
        {t('quiz.hasAttemptsBadge')}
      </span>
    )}
  </div>
);

/**
 * Renders the quiz title, description, staff status badges (published/draft, `hasAttempts` lock), and edit/delete actions.
 * @param {object} props - Component props.
 * @param {object} props.quiz - Quiz record.
 * @param {string} [props.moduleTitle] - Owning module title; defaults to course-final label.
 * @param {boolean} props.canManage - Shows publication/lock badges and management buttons when true.
 * @param {Function} props.onEdit - Handler to open the quiz builder modal.
 * @param {Function} props.onDelete - Handler to open delete confirmation.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Quiz workspace header.
 */
export const QuizHeaderSection = ({ quiz, moduleTitle, canManage, onEdit, onDelete, t }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CCFBF1] pb-5">
    <div className="min-w-0 flex-1 text-start">
      <QuizHeaderBadges quiz={quiz} moduleTitle={moduleTitle} canManage={canManage} t={t} />
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        <bdi>{quiz.title}</bdi>
      </h2>
      {quiz.description && (
        <p className="mt-1.5 text-sm text-[#335C5D]">
          <bdi>{quiz.description}</bdi>
        </p>
      )}
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onEdit(quiz)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs font-medium text-[#0D2E2F] hover:bg-[#CCFBF1]"
        >
          <PencilSimple size={14} aria-hidden="true" />
          {t('quiz.editBtn')}
        </button>
        <button
          type="button"
          onClick={() => onDelete(quiz)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
        >
          <Trash size={14} aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
    )}
  </div>
);

const InstructorQuestionPreviewCard = ({ question, qIdx, formatCount, t }) => {
  const options = question.options || [];
  return (
    <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[#0D2E2F]">
          <span className="me-2 font-mono-tabular text-[#0F766E]">
            {t('quiz.questionNum', { num: qIdx + 1 })}
          </span>
          <bdi>{question.prompt}</bdi>
        </p>
        <span dir="ltr" className="font-mono-tabular text-xs font-semibold text-[#0F766E]">
          {formatCount(question.points ?? 1, 'point')}
        </span>
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {options.map((opt, oIdx) => (
          <li
            key={opt._id || oIdx}
            className={`rounded-lg border px-3 py-1.5 text-xs ${
              opt.isCorrect
                ? 'border-[#6EE7B7] bg-[#ECFDF5] font-semibold text-[#065F46]'
                : 'border-[#CCFBF1] bg-white text-[#335C5D]'
            }`}
          >
            <bdi>{opt.text}</bdi>
            {opt.isCorrect && (
              <span className="ms-2 font-semibold">({t('quiz.correctAnswerTag')})</span>
            )}
          </li>
        ))}
      </ul>
      {question.explanation && (
        <p className="mt-2 text-xs text-[#4A6F70]">
          <span className="font-semibold text-[#0F766E]">{t('quiz.explanationLabel')}: </span>
          <bdi>{question.explanation}</bdi>
        </p>
      )}
    </div>
  );
};

/**
 * Renders the staff-only list of quiz questions with highlighted correct answers and explanations.
 * @param {object} props - Component props.
 * @param {Array<object>} [props.questions=[]] - Full quiz questions including `isCorrect` flags.
 * @param {Function} props.formatCount - Pluralized counter formatter.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Instructor question preview list.
 */
export const InstructorQuestionPreviewList = ({ questions = [], formatCount, t }) => (
  <div className="space-y-3">
    <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
      {t('quiz.questionsPreviewHeading')}
    </h3>
    {questions.map((question, qIdx) => (
      <InstructorQuestionPreviewCard
        key={question._id || qIdx}
        question={question}
        qIdx={qIdx}
        formatCount={formatCount}
        t={t}
      />
    ))}
  </div>
);

/**
 * Renders previous/next curriculum item navigation controls at the bottom of the quiz workspace.
 * @param {object} props - Component props.
 * @param {object|null} props.prevItem - Preceding curriculum item (`{ type, id }`) or null.
 * @param {object|null} props.nextItem - Following curriculum item (`{ type, id }`) or null.
 * @param {Function} props.onSelectItem - Navigation callback `(type, id, scrollTop) => void`.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Footer navigation buttons.
 */
export const QuizNavigationFooter = ({ prevItem, nextItem, onSelectItem, t }) => (
  <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-6">
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </button>
      <button
        type="button"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    </div>
  </div>
);

/**
 * Renders the pre-attempt student call-to-action showing timed/untimed guidance and the Start button.
 * @param {object} props - Component props.
 * @param {object} props.quiz - Quiz metadata (`timeLimitMinutes`).
 * @param {boolean} props.startingAttempt - Disables the start button while creating an attempt.
 * @param {Function} props.onStartAttempt - Handler to start a new quiz attempt.
 * @param {Function} props.formatCount - Pluralized counter formatter.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Student start-quiz card.
 */
export const StudentIntroCard = ({ quiz, startingAttempt, onStartAttempt, formatCount, t }) => (
  <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-6 text-center">
    <p className="text-sm text-[#335C5D]">
      {quiz.timeLimitMinutes
        ? t('quiz.readyTimedHint', { duration: formatCount(quiz.timeLimitMinutes, 'minute') })
        : t('quiz.readyUntimedHint')}
    </p>
    <button
      type="button"
      disabled={startingAttempt}
      onClick={onStartAttempt}
      className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
    >
      <Play size={16} weight="fill" aria-hidden="true" />
      {startingAttempt ? t('quiz.startingAttempt') : t('quiz.startBtn')}
    </button>
  </div>
);
