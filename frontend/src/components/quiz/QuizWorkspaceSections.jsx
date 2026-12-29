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
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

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
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
      {formatCount(resolveQuestionCount(quiz), 'question')}
    </span>
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
      {formatCount(quiz.totalPoints ?? 0, 'point')}
    </span>
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
      {formatTimeBadge(quiz, formatCount, t)}
    </span>
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium text-ink-secondary">
      {t('quiz.passingThresholdLabel')}{' '}
      <span dir="ltr" className="font-mono-tabular font-semibold text-ink">
        {quiz.passingScore ?? 70}%
      </span>
    </span>
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
      {formatAttemptsBadge(quiz, formatCount, t)}
    </span>
  </div>
);

const QuizHeaderBadges = ({ quiz, moduleTitle, canManage, t }) => (
  <div className="flex flex-wrap items-center gap-2">
    <Badge variant="cobalt" dir="auto">
      {moduleTitle || t('quiz.courseFinalTitle')}
    </Badge>
    {canManage && (
      <Badge variant={quiz.isPublished ? 'success' : 'warning'}>
        {quiz.isPublished ? t('courseStatus.published') : t('courseStatus.draft')}
      </Badge>
    )}
    {canManage && quiz.hasAttempts && (
      <Badge variant="warning">
        <Lock size={12} aria-hidden="true" />
        {t('quiz.hasAttemptsBadge')}
      </Badge>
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
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-mountain pb-5">
    <div className="min-w-0 flex-1 text-start">
      <QuizHeaderBadges quiz={quiz} moduleTitle={moduleTitle} canManage={canManage} t={t} />
      <h2
        dir="auto"
        className="mt-2 font-display text-2xl font-bold tracking-tight text-ink ltr:text-left rtl:text-right"
      >
        {quiz.title}
      </h2>
      {quiz.description && (
        <p dir="auto" className="mt-1.5 text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right">
          {quiz.description}
        </p>
      )}
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={() => onEdit(quiz)}>
          <PencilSimple size={15} aria-hidden="true" />
          {t('quiz.editBtn')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => onDelete(quiz)}
          className="border-danger-border bg-danger-bg text-danger hover:bg-danger-bg/80"
        >
          <Trash size={15} aria-hidden="true" />
          {t('common.delete')}
        </Button>
      </div>
    )}
  </div>
);

const InstructorQuestionPreviewCard = ({ question, qIdx, formatCount, t }) => {
  const options = question.options || [];
  return (
    <div className="rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p dir="auto" className="text-sm font-semibold text-ink ltr:text-left rtl:text-right">
          <span className="me-2 tabular-nums text-cobalt-ink">
            {t('quiz.questionNum', { num: qIdx + 1 })}
          </span>
          {question.prompt}
        </p>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-secondary">
          {formatCount(question.points ?? 1, 'point')}
        </span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {options.map((opt, oIdx) => (
          <li
            key={opt._id || oIdx}
            dir="auto"
            className={`rounded-xs border px-3 py-2 text-xs ltr:text-left rtl:text-right ${
              opt.isCorrect
                ? 'border-success-border bg-success-bg font-semibold text-success'
                : 'border-mountain bg-recessed text-ink-secondary'
            }`}
          >
            {opt.text}
            {opt.isCorrect && (
              <span className="ms-2 font-semibold">({t('quiz.correctAnswerTag')})</span>
            )}
          </li>
        ))}
      </ul>
      {question.explanation && (
        <p
          dir="auto"
          className="mt-3 border-t border-mountain pt-2.5 text-xs leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
        >
          <span className="font-semibold text-cobalt-ink">{t('quiz.explanationLabel')}: </span>
          {question.explanation}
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
    <h3 className="font-display text-sm font-semibold text-ink">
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
  <div className="mt-8 flex flex-col-reverse gap-3 border-t border-mountain pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="flex-1 justify-center sm:flex-initial"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="flex-1 justify-center sm:flex-initial"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </Button>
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
  <div className="rounded-md border border-mountain bg-recessed/55 p-6 text-center sm:p-8">
    <p className="text-sm text-ink-secondary">
      {quiz.timeLimitMinutes
        ? t('quiz.readyTimedHint', { duration: formatCount(quiz.timeLimitMinutes, 'minute') })
        : t('quiz.readyUntimedHint')}
    </p>
    <Button
      type="button"
      variant="default"
      disabled={startingAttempt}
      onClick={onStartAttempt}
      className="mt-4 w-full justify-center px-5 sm:w-auto"
    >
      <Play size={16} weight="fill" aria-hidden="true" />
      {startingAttempt ? t('quiz.startingAttempt') : t('quiz.startBtn')}
    </Button>
  </div>
);
