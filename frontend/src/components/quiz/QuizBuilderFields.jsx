/**
 * @file Form field components for editing quiz metadata, policy settings,
 * and individual questions/options inside the quiz builder modal.
 */

import React from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, Trash } from '@phosphor-icons/react';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3 py-2 text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 disabled:cursor-not-allowed disabled:opacity-65';

const QuestionCardHeader = ({ qIndex, totalQuestions, isLocked, handlers, t }) => (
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
);

const QuestionMetaRow = ({ question, qIndex, isLocked, handlers, t }) => (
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
);

const canRemoveOption = (question, isLocked) => {
  if (isLocked || question.type === 'true_false') return false;
  return question.options.length > 2;
};

const canAddQuestionOption = (question, isLocked) => {
  if (isLocked || question.type === 'true_false') return false;
  return question.options.length < 6;
};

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
      {canRemoveOption(question, isLocked) && (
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

const QuestionOptionsList = ({ question, qIndex, isLocked, handlers, t }) => (
  <div className="mt-3 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-[#0D2E2F]">{t('quiz.optionsLabel')}</span>
      {canAddQuestionOption(question, isLocked) && (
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
);

/**
 * Renders an editable quiz question card with type/points controls, prompt, options, and explanation.
 * Controls are disabled when `isLocked` is true (e.g., quiz already has student attempts).
 * @param {object} props - Component props.
 * @param {object} props.question - Local draft question record.
 * @param {number} props.qIndex - Zero-based index of the question.
 * @param {number} props.totalQuestions - Total questions in the draft quiz.
 * @param {boolean} props.isLocked - Disables structural edits when attempts exist or while saving.
 * @param {object} props.handlers - Question mutation callbacks (`updateField`, `changeType`, `toggleCorrect`, `changeOptionText`, `addOption`, `removeOption`, `moveQuestion`, `removeQuestion`).
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Question editor card.
 */
export const QuestionEditorCard = ({ question, qIndex, totalQuestions, isLocked, handlers, t }) => (
  <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
    <QuestionCardHeader
      qIndex={qIndex}
      totalQuestions={totalQuestions}
      isLocked={isLocked}
      handlers={handlers}
      t={t}
    />
    <QuestionMetaRow
      question={question}
      qIndex={qIndex}
      isLocked={isLocked}
      handlers={handlers}
      t={t}
    />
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
    <QuestionOptionsList
      question={question}
      qIndex={qIndex}
      isLocked={isLocked}
      handlers={handlers}
      t={t}
    />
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

const isModuleObject = (mod) => typeof mod === 'object' && mod !== null;

const QuizIdentityFields = ({ formState, setField, modules, saving, t }) => (
  <>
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
        {modules.filter(isModuleObject).map((mod) => {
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
  </>
);

const QuizPolicyFields = ({ formState, setField, isLocked, saving, t }) => (
  <>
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
      <label
        htmlFor="quiz-builder-pass"
        className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[#0D2E2F]"
      >
        {t('quiz.passingScoreLabel')}
        {isLocked && <Lock size={13} aria-hidden="true" className="text-[#D97706]" />}
      </label>
      <input
        id="quiz-builder-pass"
        type="number"
        min={0}
        max={100}
        step="any"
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
  </>
);

/**
 * Renders quiz identity and policy settings fields (title, placement, time limit, passing score, attempts, flags).
 * Only `passingScore` locks on `isLocked`; ordering, shuffling, time limit, and attempt cap remain editable.
 * @param {object} props - Component props.
 * @param {object} props.formState - Controlled quiz builder form state.
 * @param {Function} props.setField - Field setter `(field, value) => void`.
 * @param {Array<object>} props.modules - Course modules for placement selection.
 * @param {boolean} props.isLocked - True when existing attempts lock scoring/question structure.
 * @param {boolean} props.saving - Disables all fields during network save.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Grid of quiz settings inputs.
 */
export const QuizSettingsFields = ({ formState, setField, modules, isLocked, saving, t }) => (
  <div className="grid gap-4 sm:grid-cols-2">
    <QuizIdentityFields
      formState={formState}
      setField={setField}
      modules={modules}
      saving={saving}
      t={t}
    />
    <QuizPolicyFields
      formState={formState}
      setField={setField}
      isLocked={isLocked}
      saving={saving}
      t={t}
    />
  </div>
);
