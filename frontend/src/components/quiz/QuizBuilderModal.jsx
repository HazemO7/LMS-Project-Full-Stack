import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, Trash } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { quizzesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import {
  adaptQuestionForType,
  buildQuizPayload,
  computeFormTotalPoints,
  createEmptyOption,
  createEmptyQuestion,
  hydrateQuizForm,
  validateQuizForm,
} from './quizHelpers';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3 py-2 text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 disabled:cursor-not-allowed disabled:opacity-65';

const QuestionOptionRow = ({
  option,
  qIndex,
  oIndex,
  question,
  isLocked,
  onToggleCorrect,
  onChangeText,
  onRemoveOption,
  t,
}) => {
  const inputType = question.type === 'multiple_choice' ? 'checkbox' : 'radio';
  const canRemove = !isLocked && question.type !== 'true_false' && question.options.length > 2;

  return (
    <div className="flex items-center gap-2">
      <input
        type={inputType}
        name={`q-${question.localId}-correct`}
        checked={Boolean(option.isCorrect)}
        disabled={isLocked}
        onChange={() => onToggleCorrect(qIndex, oIndex)}
        aria-label={t('quiz.markCorrectAria', { num: oIndex + 1 })}
        className="h-4 w-4 shrink-0 accent-[#0F766E]"
      />
      <input
        type="text"
        dir="auto"
        disabled={isLocked}
        value={option.text}
        onChange={(e) => onChangeText(qIndex, oIndex, e.target.value)}
        placeholder={t('quiz.optionPlaceholder', { num: oIndex + 1 })}
        className={INPUT_CLASS}
      />
      {canRemove && (
        <button
          type="button"
          onClick={() => onRemoveOption(qIndex, oIndex)}
          aria-label={t('quiz.removeOptionAria', { num: oIndex + 1 })}
          className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
        >
          <Trash size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

const QuestionEditorCard = ({
  question,
  qIndex,
  totalQuestions,
  isLocked,
  handlers,
  t,
}) => {
  const canAddOption = !isLocked && question.type !== 'true_false' && question.options.length < 6;

  return (
    <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCFBF1] pb-3">
        <span className="font-mono-tabular text-xs font-bold text-[#0F766E]">
          {t('quiz.questionNum', { num: qIndex + 1 })}
        </span>
        {!isLocked && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={qIndex === 0}
              onClick={() => handlers.moveQuestion(qIndex, -1)}
              aria-label={t('quiz.moveQuestionUp')}
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[#99F6E4] bg-white text-[#335C5D] hover:bg-[#CCFBF1] disabled:opacity-40"
            >
              <ArrowUp size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={qIndex === totalQuestions - 1}
              onClick={() => handlers.moveQuestion(qIndex, 1)}
              aria-label={t('quiz.moveQuestionDown')}
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[#99F6E4] bg-white text-[#335C5D] hover:bg-[#CCFBF1] disabled:opacity-40"
            >
              <ArrowDown size={14} aria-hidden="true" />
            </button>
            {totalQuestions > 1 && (
              <button
                type="button"
                onClick={() => handlers.removeQuestion(qIndex)}
                aria-label={t('quiz.removeQuestionAria', { num: qIndex + 1 })}
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label
            htmlFor={`quiz-q-${question.localId}-type`}
            className="mb-1 block text-xs font-medium text-[#0D2E2F]"
          >
            {t('quiz.questionTypeLabel')}
          </label>
          <select
            id={`quiz-q-${question.localId}-type`}
            disabled={isLocked}
            value={question.type}
            onChange={(e) => handlers.changeType(qIndex, e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="single_choice">{t('quiz.typeSingleChoice')}</option>
            <option value="multiple_choice">{t('quiz.typeMultipleChoice')}</option>
            <option value="true_false">{t('quiz.typeTrueFalse')}</option>
          </select>
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor={`quiz-q-${question.localId}-points`}
            className="mb-1 block text-xs font-medium text-[#0D2E2F]"
          >
            {t('quiz.pointsLabel')}
          </label>
          <input
            id={`quiz-q-${question.localId}-points`}
            type="number"
            min={1}
            max={100}
            disabled={isLocked}
            value={question.points}
            onChange={(e) => handlers.updateField(qIndex, 'points', e.target.value)}
            className={`${INPUT_CLASS} font-mono-tabular`}
          />
        </div>
      </div>

      <div className="mt-3">
        <label
          htmlFor={`quiz-q-${question.localId}-prompt`}
          className="mb-1 block text-xs font-medium text-[#0D2E2F]"
        >
          {t('quiz.promptLabel')}
        </label>
        <textarea
          id={`quiz-q-${question.localId}-prompt`}
          rows={2}
          dir="auto"
          disabled={isLocked}
          value={question.prompt}
          onChange={(e) => handlers.updateField(qIndex, 'prompt', e.target.value)}
          placeholder={t('quiz.promptPlaceholder')}
          className={INPUT_CLASS}
        />
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#0D2E2F]">{t('quiz.optionsLabel')}</span>
          {canAddOption && (
            <button
              type="button"
              onClick={() => handlers.addOption(qIndex)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white"
            >
              <Plus size={12} weight="bold" aria-hidden="true" />
              {t('quiz.addOptionBtn')}
            </button>
          )}
        </div>
        {question.options.map((opt, oIndex) => (
          <QuestionOptionRow
            key={opt.localId}
            option={opt}
            qIndex={qIndex}
            oIndex={oIndex}
            question={question}
            isLocked={isLocked}
            onToggleCorrect={handlers.toggleCorrect}
            onChangeText={handlers.changeOptionText}
            onRemoveOption={handlers.removeOption}
            t={t}
          />
        ))}
      </div>

      <div className="mt-3">
        <label
          htmlFor={`quiz-q-${question.localId}-explanation`}
          className="mb-1 block text-xs font-medium text-[#0D2E2F]"
        >
          {t('quiz.explanationLabel')} <span className="text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        <textarea
          id={`quiz-q-${question.localId}-explanation`}
          rows={2}
          dir="auto"
          disabled={isLocked}
          value={question.explanation}
          onChange={(e) => handlers.updateField(qIndex, 'explanation', e.target.value)}
          placeholder={t('quiz.explanationPlaceholder')}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
};

const QuizSettingsFields = ({ formState, setField, modules, isLocked, saving, t }) => (
  <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor="quiz-builder-title" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.titleLabel')}
        </label>
        <input
          id="quiz-builder-title"
          type="text"
          dir="auto"
          required
          disabled={saving}
          value={formState.title}
          onChange={(e) => setField('title', e.target.value)}
          placeholder={t('quiz.titlePlaceholder')}
          className={INPUT_CLASS}
        />
      </div>

      <div className="sm:col-span-2">
        <label htmlFor="quiz-builder-desc" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.descriptionLabel')} <span className="text-xs text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        <textarea
          id="quiz-builder-desc"
          rows={2}
          dir="auto"
          disabled={saving}
          value={formState.description}
          onChange={(e) => setField('description', e.target.value)}
          placeholder={t('quiz.descriptionPlaceholder')}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label htmlFor="quiz-builder-module" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.placementLabel')}
        </label>
        <select
          id="quiz-builder-module"
          disabled={saving}
          value={formState.module}
          onChange={(e) => setField('module', e.target.value)}
          className={INPUT_CLASS}
        >
          <option value="">{t('quiz.courseFinalOption')}</option>
          {modules
            .filter((m) => typeof m === 'object' && m !== null)
            .map((mod) => {
              const mId = mod._id || mod.id;
              return (
                <option key={mId} value={mId}>
                  {mod.title}
                </option>
              );
            })}
        </select>
      </div>

      <div>
        <label htmlFor="quiz-builder-order" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.orderLabel')}
        </label>
        <input
          id="quiz-builder-order"
          type="number"
          min={0}
          disabled={saving}
          value={formState.order}
          onChange={(e) => setField('order', e.target.value)}
          className={`${INPUT_CLASS} font-mono-tabular`}
        />
      </div>

      <div>
        <label htmlFor="quiz-builder-time" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.timeLimitLabel')}
        </label>
        <input
          id="quiz-builder-time"
          type="number"
          min={1}
          max={300}
          disabled={saving}
          value={formState.timeLimitMinutes}
          onChange={(e) => setField('timeLimitMinutes', e.target.value)}
          placeholder={t('quiz.timeLimitPlaceholder')}
          className={`${INPUT_CLASS} font-mono-tabular`}
        />
      </div>

      <div>
        <label htmlFor="quiz-builder-pass" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[#0D2E2F]">
          {t('quiz.passingScoreLabel')}
          {isLocked && <Lock size={13} aria-hidden="true" className="text-[#D97706]" />}
        </label>
        <input
          id="quiz-builder-pass"
          type="number"
          min={0}
          max={100}
          disabled={isLocked || saving}
          value={formState.passingScore}
          onChange={(e) => setField('passingScore', e.target.value)}
          className={`${INPUT_CLASS} font-mono-tabular`}
        />
      </div>

      <div>
        <label htmlFor="quiz-builder-attempts" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.maxAttemptsLabel')}
        </label>
        <input
          id="quiz-builder-attempts"
          type="number"
          min={0}
          max={100}
          disabled={saving}
          value={formState.maxAttempts}
          onChange={(e) => setField('maxAttempts', e.target.value)}
          className={`${INPUT_CLASS} font-mono-tabular`}
        />
        <p className="mt-1 text-xs text-[#4A6F70]">{t('quiz.maxAttemptsHint')}</p>
      </div>

      <div className="flex flex-col justify-center gap-2.5 pt-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#0D2E2F]">
          <input
            type="checkbox"
            disabled={saving}
            checked={formState.shuffleQuestions}
            onChange={(e) => setField('shuffleQuestions', e.target.checked)}
            className="h-4 w-4 accent-[#0F766E]"
          />
          {t('quiz.shuffleQuestionsLabel')}
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#0D2E2F]">
          <input
            type="checkbox"
            disabled={saving}
            checked={formState.isPublished}
            onChange={(e) => setField('isPublished', e.target.checked)}
            className="h-4 w-4 accent-[#0F766E]"
          />
          {t('quiz.publishImmediatelyLabel')}
        </label>
      </div>
    </div>
  </div>
);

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
        options: q.options.map((opt, idx) => {
          if (q.type === 'multiple_choice') {
            return idx === oIndex ? { ...opt, isCorrect: !opt.isCorrect } : opt;
          }
          return { ...opt, isCorrect: idx === oIndex };
        }),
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
  const trueText = t('quiz.booleanTrue');
  const falseText = t('quiz.booleanFalse');
  const labels = useMemo(() => ({ trueText, falseText }), [trueText, falseText]);
  const quizId = initialQuiz?._id || initialQuiz?.id || null;
  const isEdit = Boolean(quizId);
  const needsDetailFetch = Boolean(quizId && !Array.isArray(initialQuiz?.questions));

  const [loadingQuiz, setLoadingQuiz] = useState(needsDetailFetch);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [lockedFromConflict, setLockedFromConflict] = useState(Boolean(initialQuiz?.hasAttempts));
  const [error, setError] = useState('');
  const [formState, setFormState] = useState(() =>
    hydrateQuizForm(initialQuiz, defaultModuleId, labels)
  );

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
        if (active) {
          setLoadFailed(true);
          setError(err.message || 'Failed to load quiz');
        }
      })
      .finally(() => {
        if (active) setLoadingQuiz(false);
      });

    return () => {
      active = false;
    };
  }, [needsDetailFetch, quizId, defaultModuleId, labels, reloadNonce]);

  const isLocked = Boolean(isEdit && (initialQuiz?.hasAttempts || lockedFromConflict));
  const isQuestionLocked = isLocked || saving;
  const totalPoints = computeFormTotalPoints(formState.questions);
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
      const savedQuiz = res.data || res;
      onSaved(savedQuiz, isEdit);
      onHide();
    } catch (err) {
      if (err.status === 409) {
        setLockedFromConflict(true);
      }
      setError(err.message || 'Failed to save quiz');
    } finally {
      setSaving(false);
    }
  };

  if (loadingQuiz) {
    return (
      <div className="flex items-center justify-center py-12" role="status">
        <span className="h-7 w-7 animate-spin rounded-full border-2 border-[#0D9488] border-t-transparent" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    );
  }

  if (loadFailed) {
    return (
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
            onClick={() => {
              setLoadingQuiz(true);
              setLoadFailed(false);
              setError('');
              setReloadNonce((prev) => prev + 1);
            }}
            className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E]"
          >
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}

      {isLocked && (
        <AlertBanner variant="warning">{t('quiz.structuralLockBanner')}</AlertBanner>
      )}

      <QuizSettingsFields
        formState={formState}
        setField={setField}
        modules={modules}
        isLocked={isLocked}
        saving={saving}
        t={t}
      />

      <div className="space-y-3 border-t border-[#CCFBF1] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
              {t('quiz.questionsHeading')}
            </h3>
            <p className="text-xs text-[#4A6F70]">
              {formatCount(formState.questions.length, 'question')} · {formatCount(totalPoints, 'point')}
            </p>
          </div>
          {!isQuestionLocked && formState.questions.length < 100 && (
            <button
              type="button"
              onClick={() =>
                setField('questions', [
                  ...formState.questions,
                  createEmptyQuestion('single_choice', labels),
                ])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              {t('quiz.addQuestionBtn')}
            </button>
          )}
        </div>

        <div className="space-y-3">
          {formState.questions.map((question, qIndex) => (
            <QuestionEditorCard
              key={question.localId}
              question={question}
              qIndex={qIndex}
              totalQuestions={formState.questions.length}
              isLocked={isQuestionLocked}
              handlers={questionHandlers}
              t={t}
            />
          ))}
        </div>
      </div>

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
