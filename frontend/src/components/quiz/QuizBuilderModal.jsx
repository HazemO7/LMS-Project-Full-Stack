import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { quizzesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { QuestionEditorCard, QuizSettingsFields } from './QuizBuilderFields';
import {
  adaptQuestionForType,
  buildQuizPayload,
  computeFormTotalPoints,
  createEmptyOption,
  createEmptyQuestion,
  hydrateQuizForm,
  validateQuizForm,
} from './quizBuilderHelpers';

const toggleOptionCorrectState = (opt, idx, oIndex, questionType) => {
  if (questionType !== 'multiple_choice') {
    return { ...opt, isCorrect: idx === oIndex };
  }
  return idx === oIndex ? { ...opt, isCorrect: !opt.isCorrect } : opt;
};

const createQuestionHandlers = (setFormState, labels) => {
  const updateQuestion = (qIndex, mapper) => {
    setFormState((prev) => ({
      ...prev,
      questions: prev.questions.map((q, idx) => (idx === qIndex ? mapper(q) : q)),
    }));
  };

  return {
    updateField: (qIndex, field, value) =>
      updateQuestion(qIndex, (q) => ({ ...q, [field]: value })),
    changeType: (qIndex, nextType) =>
      updateQuestion(qIndex, (q) => adaptQuestionForType(q, nextType, labels)),
    toggleCorrect: (qIndex, oIndex) =>
      updateQuestion(qIndex, (q) => ({
        ...q,
        options: q.options.map((opt, idx) => toggleOptionCorrectState(opt, idx, oIndex, q.type)),
      })),
    changeOptionText: (qIndex, oIndex, value) =>
      updateQuestion(qIndex, (q) => ({
        ...q,
        options: q.options.map((opt, idx) => (idx === oIndex ? { ...opt, text: value } : opt)),
      })),
    addOption: (qIndex) =>
      updateQuestion(qIndex, (q) =>
        q.options.length >= 6 ? q : { ...q, options: [...q.options, createEmptyOption('', false)] }
      ),
    removeOption: (qIndex, oIndex) =>
      updateQuestion(qIndex, (q) => ({
        ...q,
        options: q.options.filter((_, idx) => idx !== oIndex),
      })),
    moveQuestion: (qIndex, delta) =>
      setFormState((prev) => {
        const nextIdx = qIndex + delta;
        if (nextIdx < 0 || nextIdx >= prev.questions.length) return prev;
        const copy = [...prev.questions];
        [copy[qIndex], copy[nextIdx]] = [copy[nextIdx], copy[qIndex]];
        return { ...prev, questions: copy };
      }),
    removeQuestion: (qIndex) =>
      setFormState((prev) => ({
        ...prev,
        questions: prev.questions.filter((_, idx) => idx !== qIndex),
      })),
  };
};

const useQuizBuilderLabels = (t) => {
  const trueText = t('quiz.booleanTrue');
  const falseText = t('quiz.booleanFalse');
  return useMemo(() => ({ trueText, falseText }), [trueText, falseText]);
};

const useQuizBuilderDetailFetch = ({
  needsDetailFetch,
  quizId,
  defaultModuleId,
  labels,
  setFormState,
  setLockedFromConflict,
  setLoadFailed,
  setError,
}) => {
  const [loadingQuiz, setLoadingQuiz] = useState(needsDetailFetch);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!needsDetailFetch) return undefined;
    let active = true;
    quizzesAPI
      .getById(quizId)
      .then((res) => {
        if (!active) return;
        const quiz = res.data || res;
        setFormState(hydrateQuizForm(quiz, defaultModuleId, labels));
        setLockedFromConflict(Boolean(quiz?.hasAttempts));
        setLoadFailed(false);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadFailed(true);
        setError(err.message || 'Failed to load quiz');
      })
      .finally(() => {
        if (active) setLoadingQuiz(false);
      });

    return () => {
      active = false;
    };
  }, [
    needsDetailFetch,
    quizId,
    defaultModuleId,
    labels,
    reloadNonce,
    setFormState,
    setLockedFromConflict,
    setLoadFailed,
    setError,
  ]);

  const retryLoad = () => {
    setLoadingQuiz(true);
    setLoadFailed(false);
    setError('');
    setReloadNonce((prev) => prev + 1);
  };

  return { loadingQuiz, retryLoad };
};

const useQuizBuilderForm = ({ courseId, defaultModuleId, initialQuiz, onSaved, onHide, setSaving }) => {
  const { t } = useLanguage();
  const labels = useQuizBuilderLabels(t);
  const quizId = initialQuiz?._id || initialQuiz?.id || null;
  const isEdit = Boolean(quizId);
  const needsDetailFetch = Boolean(quizId) && !Array.isArray(initialQuiz?.questions);

  const [loadFailed, setLoadFailed] = useState(false);
  const [lockedFromConflict, setLockedFromConflict] = useState(Boolean(initialQuiz?.hasAttempts));
  const [error, setError] = useState('');
  const [formState, setFormState] = useState(() =>
    hydrateQuizForm(initialQuiz, defaultModuleId, labels)
  );

  const { loadingQuiz, retryLoad } = useQuizBuilderDetailFetch({
    needsDetailFetch,
    quizId,
    defaultModuleId,
    labels,
    setFormState,
    setLockedFromConflict,
    setLoadFailed,
    setError,
  });

  const hasAttemptLock = Boolean(initialQuiz?.hasAttempts) || lockedFromConflict;
  const isLocked = Boolean(isEdit) && hasAttemptLock;
  const setField = (field, value) => setFormState((prev) => ({ ...prev, [field]: value }));
  const questionHandlers = createQuestionHandlers(setFormState, labels);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loadFailed) return;
    const validationErr = validateQuizForm(formState, { isLocked, t });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = buildQuizPayload(formState, { courseId, isEdit, isLocked });
      const res = isEdit
        ? await quizzesAPI.update(quizId, payload)
        : await quizzesAPI.create(payload);
      onSaved(res.data || res, isEdit);
      onHide();
    } catch (err) {
      if (err.status === 409) setLockedFromConflict(true);
      setError(err.message || 'Failed to save quiz');
    } finally {
      setSaving(false);
    }
  };

  return {
    labels,
    isEdit,
    loadingQuiz,
    loadFailed,
    isLocked,
    error,
    formState,
    setField,
    questionHandlers,
    retryLoad,
    handleSubmit,
  };
};

const QuizBuilderLoading = ({ t }) => (
  <div className="flex items-center justify-center py-12" role="status">
    <span className="h-7 w-7 animate-spin rounded-full border-2 border-[#0D9488] border-t-transparent" />
    <span className="sr-only">{t('common.loading')}</span>
  </div>
);

const QuizBuilderLoadError = ({ error, onHide, onRetry, t, tServer }) => (
  <div className="space-y-4">
    <AlertBanner variant="error">{tServer(error || 'Failed to load quiz')}</AlertBanner>
    <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
      <button
        type="button"
        onClick={onHide}
        className="rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA]"
      >
        {t('common.cancel')}
      </button>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E]"
      >
        {t('common.retry')}
      </button>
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
    <div className="space-y-3 border-t border-[#CCFBF1] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
            {t('quiz.questionsHeading')}
          </h3>
          <p className="text-xs text-[#4A6F70]">
            {formatCount(questions.length, 'question')} · {formatCount(totalPoints, 'point')}
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={onAddQuestion}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            {t('quiz.addQuestionBtn')}
          </button>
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

const QuizBuilderFooter = ({ onHide, saving, isEdit, t }) => (
  <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
    <button
      type="button"
      onClick={onHide}
      disabled={saving}
      className="rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA] disabled:opacity-50"
    >
      {t('common.cancel')}
    </button>
    <button
      type="submit"
      disabled={saving}
      className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-60"
    >
      {saving ? t('common.saving') : isEdit ? t('modal.saveChanges') : t('quiz.createSubmit')}
    </button>
  </div>
);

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
