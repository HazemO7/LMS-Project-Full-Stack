/**
 * @file Modal dialog for creating and editing course quizzes with attempt-lock
 * warnings and keyed form remounting per quiz/module scope.
 */

import React, { useState } from 'react';
import { Plus } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { useLanguage } from '../../context/LanguageContext';
import { QuestionEditorCard, QuizSettingsFields } from './QuizBuilderFields';
import { computeFormTotalPoints, createEmptyQuestion } from './quizBuilderHelpers';
import { useQuizBuilderForm } from './useQuizBuilderForm';

const QuizBuilderLoading = ({ t }) => (
  <div className="flex items-center justify-center py-12" role="status">
    <span className="h-7 w-7 animate-spin rounded-full border-2 border-valley-ink border-t-transparent" />
    <span className="sr-only">{t('common.loading')}</span>
  </div>
);

const QuizBuilderLoadError = ({ error, onHide, onRetry, t, tServer }) => (
  <div className="space-y-4">
    <AlertBanner variant="error">{tServer(error || 'Failed to load quiz')}</AlertBanner>
    <div className="flex justify-end gap-3 border-t border-mountain pt-4">
      <Button type="button" variant="outline" onClick={onHide}>
        {t('common.cancel')}
      </Button>
      <Button type="button" variant="default" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </div>
  </div>
);

const QuizQuestionsSection = ({
  questions,
  isQuestionLocked,
  onAddQuestion,
  questionHandlers,
  formatCount,
  t,
}) => {
  const totalPoints = computeFormTotalPoints(questions);
  const canAdd = !isQuestionLocked && questions.length < 100;

  return (
    <div className="space-y-3 border-t border-mountain pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink">
            {t('quiz.questionsHeading')}
          </h3>
          <p className="text-xs tabular-nums text-ink-muted">
            {formatCount(questions.length, 'question')} · {formatCount(totalPoints, 'point')}
          </p>
        </div>
        {canAdd && (
          <Button type="button" variant="secondary" onClick={onAddQuestion}>
            <Plus size={14} weight="bold" aria-hidden="true" />
            {t('quiz.addQuestionBtn')}
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {questions.map((question, qIndex) => (
          <QuestionEditorCard
            key={question.localId}
            question={question}
            qIndex={qIndex}
            totalQuestions={questions.length}
            isLocked={isQuestionLocked}
            handlers={questionHandlers}
            t={t}
          />
        ))}
      </div>
    </div>
  );
};

const QuizBuilderFooter = ({ onHide, saving, isEdit, t }) => {
  let submitLabel = isEdit ? t('modal.saveChanges') : t('quiz.createSubmit');
  if (saving) submitLabel = t('common.saving');

  return (
    <div className="flex justify-end gap-3 border-t border-mountain pt-4">
      <Button type="button" variant="outline" onClick={onHide} disabled={saving}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" variant="default" disabled={saving}>
        {submitLabel}
      </Button>
    </div>
  );
};

const QuizBuilderForm = ({
  courseId,
  modules,
  defaultModuleId,
  initialQuiz,
  onSaved,
  onHide,
  saving,
  setSaving,
}) => {
  const { t, formatCount, tServer } = useLanguage();
  const builder = useQuizBuilderForm({
    courseId,
    defaultModuleId,
    initialQuiz,
    onSaved,
    onHide,
    setSaving,
  });

  if (builder.loadingQuiz) return <QuizBuilderLoading t={t} />;
  if (builder.loadFailed) {
    return (
      <QuizBuilderLoadError
        error={builder.error}
        onHide={onHide}
        onRetry={builder.retryLoad}
        t={t}
        tServer={tServer}
      />
    );
  }

  return (
    <form onSubmit={builder.handleSubmit} className="space-y-5">
      {builder.error && <AlertBanner variant="error">{tServer(builder.error)}</AlertBanner>}
      {builder.isLocked && <AlertBanner variant="warning">{t('quiz.structuralLockBanner')}</AlertBanner>}

      <QuizSettingsFields
        formState={builder.formState}
        setField={builder.setField}
        modules={modules}
        isLocked={builder.isLocked}
        saving={saving}
        t={t}
      />

      <QuizQuestionsSection
        questions={builder.formState.questions}
        isQuestionLocked={builder.isLocked || saving}
        onAddQuestion={() =>
          builder.setField('questions', [
            ...builder.formState.questions,
            createEmptyQuestion('single_choice', builder.labels),
          ])
        }
        questionHandlers={builder.questionHandlers}
        formatCount={formatCount}
        t={t}
      />

      <QuizBuilderFooter onHide={onHide} saving={saving} isEdit={builder.isEdit} t={t} />
    </form>
  );
};

/**
 * Renders the create/edit quiz builder modal, preventing dismissal while saving.
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {Function} props.onHide - Callback invoked to close the modal.
 * @param {string} props.courseId - Owning course ID.
 * @param {Array<object>} [props.modules=[]] - Course modules available for quiz placement.
 * @param {string|null} [props.defaultModuleId=null] - Default module ID when creating a quiz.
 * @param {object|null} [props.initialQuiz=null] - Existing quiz summary or full record when editing.
 * @param {Function} props.onSaved - Callback invoked with `(savedQuiz, isEdit)` on success.
 * @returns {React.ReactElement} Quiz builder modal.
 */
export const QuizBuilderModal = ({
  show,
  onHide,
  courseId,
  modules = [],
  defaultModuleId = null,
  initialQuiz = null,
  onSaved,
}) => {
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const quizId = initialQuiz?._id || initialQuiz?.id || 'new';
  const modalKey = `${quizId}-${defaultModuleId || 'final'}`;

  return (
    <Modal
      open={show}
      onClose={() => {
        if (!saving) onHide();
      }}
      title={initialQuiz ? t('quiz.editTitle') : t('quiz.createTitle')}
      description={initialQuiz ? t('quiz.editDesc') : t('quiz.createDesc')}
      maxWidthClass="max-w-3xl"
    >
      {show && (
        <QuizBuilderForm
          key={modalKey}
          courseId={courseId}
          modules={modules}
          defaultModuleId={defaultModuleId}
          initialQuiz={initialQuiz}
          onSaved={onSaved}
          onHide={onHide}
          saving={saving}
          setSaving={setSaving}
        />
      )}
    </Modal>
  );
};
