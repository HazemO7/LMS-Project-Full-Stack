/**
 * @file Form field components for editing quiz metadata, policy settings,
 * and individual questions/options inside the quiz builder modal.
 */

import React from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, Trash } from '@phosphor-icons/react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';

const SELECT_CLASS =
  'min-h-11 w-full rounded-sm border border-strong bg-surface px-3 py-2 text-sm text-ink transition-colors focus-visible:border-valley-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valley-ink/25 disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60';

const QuestionCardHeader = ({ qIndex, totalQuestions, isLocked, handlers, t }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mountain pb-3">
    <span className="text-xs font-bold tabular-nums text-valley-ink">
      {t('quiz.questionNum', { num: qIndex + 1 })}
    </span>
    {!isLocked && (
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={qIndex === 0}
          onClick={() => handlers.moveQuestion(qIndex, -1)}
          aria-label={t('quiz.moveQuestionUp')}
        >
          <ArrowUp size={15} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={qIndex === totalQuestions - 1}
          onClick={() => handlers.moveQuestion(qIndex, 1)}
          aria-label={t('quiz.moveQuestionDown')}
        >
          <ArrowDown size={15} aria-hidden="true" />
        </Button>
        {totalQuestions > 1 && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => handlers.removeQuestion(qIndex)}
            aria-label={t('quiz.removeQuestionAria', { num: qIndex + 1 })}
            className="border-danger-border bg-danger-bg text-danger hover:bg-danger-bg/80"
          >
            <Trash size={15} aria-hidden="true" />
          </Button>
        )}
      </div>
    )}
  </div>
);

const QuestionMetaRow = ({ question, qIndex, isLocked, handlers, t }) => (
  <div className="mt-3 grid gap-3 sm:grid-cols-12">
    <div className="sm:col-span-8">
      <Label htmlFor={`quiz-q-${question.localId}-type`} className="mb-1.5 text-xs font-semibold">
        {t('quiz.questionTypeLabel')}
      </Label>
      <select
        id={`quiz-q-${question.localId}-type`}
        disabled={isLocked}
        value={question.type}
        onChange={(e) => handlers.changeType(qIndex, e.target.value)}
        className={SELECT_CLASS}
      >
        <option value="single_choice">{t('quiz.typeSingleChoice')}</option>
        <option value="multiple_choice">{t('quiz.typeMultipleChoice')}</option>
        <option value="true_false">{t('quiz.typeTrueFalse')}</option>
      </select>
    </div>

    <div className="sm:col-span-4">
      <Label htmlFor={`quiz-q-${question.localId}-points`} className="mb-1.5 text-xs font-semibold">
        {t('quiz.pointsLabel')}
      </Label>
      <Input
        id={`quiz-q-${question.localId}-points`}
        type="number"
        min={1}
        max={100}
        dir="ltr"
        disabled={isLocked}
        value={question.points}
        onChange={(e) => handlers.updateField(qIndex, 'points', e.target.value)}
        className="font-mono-tabular"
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
        className="h-4 w-4 shrink-0 accent-valley-ink"
      />
      <Input
        id={`quiz-q-${question.localId}-opt-${oIndex}`}
        name="optionText"
        type="text"
        dir={option.text ? 'auto' : undefined}
        disabled={isLocked}
        value={option.text}
        onChange={(e) => onChangeText(qIndex, oIndex, e.target.value)}
        placeholder={t('quiz.optionPlaceholder', { num: oIndex + 1 })}
      />
      {canRemoveOption(question, isLocked) && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => onRemoveOption(qIndex, oIndex)}
          aria-label={t('quiz.removeOptionAria', { num: oIndex + 1 })}
          className="border-danger-border bg-danger-bg text-danger hover:bg-danger-bg/80"
        >
          <Trash size={15} aria-hidden="true" />
        </Button>
      )}
    </div>
  );
};

const QuestionOptionsList = ({ question, qIndex, isLocked, handlers, t }) => (
  <div className="mt-3 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-ink">{t('quiz.optionsLabel')}</span>
      {canAddQuestionOption(question, isLocked) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handlers.addOption(qIndex)}
          className="text-valley-ink hover:bg-valley hover:text-valley-ink"
        >
          <Plus size={13} weight="bold" aria-hidden="true" />
          {t('quiz.addOptionBtn')}
        </Button>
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
  <div className="rounded-sm border border-mountain bg-recessed p-4">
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
      <Label htmlFor={`quiz-q-${question.localId}-prompt`} className="mb-1.5 text-xs font-semibold">
        {t('quiz.promptLabel')}
      </Label>
      <Textarea
        id={`quiz-q-${question.localId}-prompt`}
        rows={2}
        dir={question.prompt ? 'auto' : undefined}
        disabled={isLocked}
        value={question.prompt}
        onChange={(e) => handlers.updateField(qIndex, 'prompt', e.target.value)}
        placeholder={t('quiz.promptPlaceholder')}
        className="min-h-20"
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
      <Label
        htmlFor={`quiz-q-${question.localId}-explanation`}
        className="mb-1.5 text-xs font-semibold"
      >
        {t('quiz.explanationLabel')}{' '}
        <span className="font-normal text-ink-muted">{t('modal.optional')}</span>
      </Label>
      <Textarea
        id={`quiz-q-${question.localId}-explanation`}
        rows={2}
        dir={question.explanation ? 'auto' : undefined}
        disabled={isLocked}
        value={question.explanation}
        onChange={(e) => handlers.updateField(qIndex, 'explanation', e.target.value)}
        placeholder={t('quiz.explanationPlaceholder')}
        className="min-h-20"
      />
    </div>
  </div>
);

const isModuleObject = (mod) => typeof mod === 'object' && mod !== null;

const QuizIdentityFields = ({ formState, setField, modules, saving, t }) => (
  <>
    <div className="sm:col-span-2">
      <Label htmlFor="quiz-builder-title" className="mb-1.5">
        {t('quiz.titleLabel')}
      </Label>
      <Input
        id="quiz-builder-title"
        type="text"
        dir={formState.title ? 'auto' : undefined}
        required
        disabled={saving}
        value={formState.title}
        onChange={(e) => setField('title', e.target.value)}
        placeholder={t('quiz.titlePlaceholder')}
      />
    </div>

    <div className="sm:col-span-2">
      <Label htmlFor="quiz-builder-desc" className="mb-1.5">
        {t('quiz.descriptionLabel')}{' '}
        <span className="text-xs font-normal text-ink-muted">{t('modal.optional')}</span>
      </Label>
      <Textarea
        id="quiz-builder-desc"
        rows={2}
        dir={formState.description ? 'auto' : undefined}
        disabled={saving}
        value={formState.description}
        onChange={(e) => setField('description', e.target.value)}
        placeholder={t('quiz.descriptionPlaceholder')}
        className="min-h-20"
      />
    </div>

    <div>
      <Label htmlFor="quiz-builder-module" className="mb-1.5">
        {t('quiz.placementLabel')}
      </Label>
      <select
        id="quiz-builder-module"
        disabled={saving}
        value={formState.module}
        onChange={(e) => setField('module', e.target.value)}
        className={SELECT_CLASS}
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
      <Label htmlFor="quiz-builder-order" className="mb-1.5">
        {t('quiz.orderLabel')}
      </Label>
      <Input
        id="quiz-builder-order"
        type="number"
        min={0}
        dir="ltr"
        disabled={saving}
        value={formState.order}
        onChange={(e) => setField('order', e.target.value)}
        className="font-mono-tabular"
      />
    </div>
  </>
);

const QuizPolicyFields = ({ formState, setField, isLocked, saving, t }) => (
  <>
    <div>
      <Label htmlFor="quiz-builder-time" className="mb-1.5">
        {t('quiz.timeLimitLabel')}
      </Label>
      <Input
        id="quiz-builder-time"
        type="number"
        min={1}
        max={300}
        dir="ltr"
        disabled={saving}
        value={formState.timeLimitMinutes}
        onChange={(e) => setField('timeLimitMinutes', e.target.value)}
        placeholder={t('quiz.timeLimitPlaceholder')}
        className="font-mono-tabular placeholder:font-sans placeholder:text-start rtl:placeholder:text-right"
      />
    </div>

    <div>
      <Label htmlFor="quiz-builder-pass" className="mb-1.5 flex items-center gap-1.5">
        {t('quiz.passingScoreLabel')}
        {isLocked && <Lock size={13} aria-hidden="true" className="text-warning" />}
      </Label>
      <Input
        id="quiz-builder-pass"
        type="number"
        min={0}
        max={100}
        step="any"
        dir="ltr"
        disabled={isLocked || saving}
        value={formState.passingScore}
        onChange={(e) => setField('passingScore', e.target.value)}
        className="font-mono-tabular"
      />
    </div>

    <div>
      <Label htmlFor="quiz-builder-attempts" className="mb-1.5">
        {t('quiz.maxAttemptsLabel')}
      </Label>
      <Input
        id="quiz-builder-attempts"
        type="number"
        min={0}
        max={100}
        dir="ltr"
        disabled={saving}
        value={formState.maxAttempts}
        onChange={(e) => setField('maxAttempts', e.target.value)}
        className="font-mono-tabular"
      />
      <p className="mt-1 text-xs text-ink-muted">{t('quiz.maxAttemptsHint')}</p>
    </div>

    <div className="flex flex-col justify-center gap-2.5 pt-2">
      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm text-ink">
        <input
          id="quiz-shuffle-questions"
          name="shuffleQuestions"
          type="checkbox"
          disabled={saving}
          checked={formState.shuffleQuestions}
          onChange={(e) => setField('shuffleQuestions', e.target.checked)}
          className="h-4 w-4 accent-valley-ink"
        />
        {t('quiz.shuffleQuestionsLabel')}
      </label>
      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm text-ink">
        <input
          id="quiz-is-published"
          name="isPublished"
          type="checkbox"
          disabled={saving}
          checked={formState.isPublished}
          onChange={(e) => setField('isPublished', e.target.checked)}
          className="h-4 w-4 accent-valley-ink"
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
