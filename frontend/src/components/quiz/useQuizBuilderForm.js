import { useEffect, useMemo, useState } from 'react';
import { quizzesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import {
  adaptQuestionForType,
  buildQuizPayload,
  createEmptyOption,
  hydrateQuizForm,
  validateQuizForm,
} from './quizBuilderHelpers';

const toggleOptionCorrectState = (opt, idx, oIndex, questionType) => {
  if (questionType !== 'multiple_choice') {
    return { ...opt, isCorrect: idx === oIndex };
  }
  return idx === oIndex ? { ...opt, isCorrect: !opt.isCorrect } : opt;
};

const appendOptionToQuestion = (question) => {
  if (question.options.length >= 6) return question;
  return { ...question, options: [...question.options, createEmptyOption('', false)] };
};

const swapQuestionItems = (questions, qIndex, delta) => {
  const nextIdx = qIndex + delta;
  if (nextIdx < 0 || nextIdx >= questions.length) return questions;
  const copy = [...questions];
  [copy[qIndex], copy[nextIdx]] = [copy[nextIdx], copy[qIndex]];
  return copy;
};

const updateQuestionAt = (setFormState, qIndex, mapper) => {
  setFormState((prev) => ({
    ...prev,
    questions: prev.questions.map((q, idx) => (idx === qIndex ? mapper(q) : q)),
  }));
};

const createQuestionHandlers = (setFormState, labels) => ({
  updateField: (qIndex, field, value) =>
    updateQuestionAt(setFormState, qIndex, (q) => ({ ...q, [field]: value })),
  changeType: (qIndex, nextType) =>
    updateQuestionAt(setFormState, qIndex, (q) => adaptQuestionForType(q, nextType, labels)),
  toggleCorrect: (qIndex, oIndex) =>
    updateQuestionAt(setFormState, qIndex, (q) => ({
      ...q,
      options: q.options.map((opt, idx) => toggleOptionCorrectState(opt, idx, oIndex, q.type)),
    })),
  changeOptionText: (qIndex, oIndex, value) =>
    updateQuestionAt(setFormState, qIndex, (q) => ({
      ...q,
      options: q.options.map((opt, idx) => (idx === oIndex ? { ...opt, text: value } : opt)),
    })),
  addOption: (qIndex) => updateQuestionAt(setFormState, qIndex, appendOptionToQuestion),
  removeOption: (qIndex, oIndex) =>
    updateQuestionAt(setFormState, qIndex, (q) => ({
      ...q,
      options: q.options.filter((_, idx) => idx !== oIndex),
    })),
  moveQuestion: (qIndex, delta) =>
    setFormState((prev) => ({ ...prev, questions: swapQuestionItems(prev.questions, qIndex, delta) })),
  removeQuestion: (qIndex) =>
    setFormState((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, idx) => idx !== qIndex),
    })),
});

const useQuizBuilderLabels = (t) => {
  const trueText = t('quiz.booleanTrue');
  const falseText = t('quiz.booleanFalse');
  return useMemo(() => ({ trueText, falseText }), [trueText, falseText]);
};

const fetchQuizForBuilder = ({
  quizId,
  defaultModuleId,
  labels,
  isActive,
  callbacks,
}) => {
  quizzesAPI
    .getById(quizId)
    .then((res) => {
      if (!isActive()) return;
      const quiz = res.data || res;
      callbacks.setFormState(hydrateQuizForm(quiz, defaultModuleId, labels));
      callbacks.setLockedFromConflict(Boolean(quiz?.hasAttempts));
      callbacks.setLoadFailed(false);
      callbacks.setError('');
    })
    .catch((err) => {
      if (!isActive()) return;
      callbacks.setLoadFailed(true);
      callbacks.setError(err.message || 'Failed to load quiz');
    })
    .finally(() => {
      if (isActive()) callbacks.setLoadingQuiz(false);
    });
};

const useQuizBuilderDetailFetch = ({
  needsDetailFetch,
  quizId,
  defaultModuleId,
  labels,
  callbacks,
}) => {
  const [loadingQuiz, setLoadingQuiz] = useState(needsDetailFetch);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!needsDetailFetch) return undefined;
    let active = true;
    fetchQuizForBuilder({
      quizId,
      defaultModuleId,
      labels,
      isActive: () => active,
      callbacks: { ...callbacks, setLoadingQuiz },
    });
    return () => {
      active = false;
    };
  }, [needsDetailFetch, quizId, defaultModuleId, labels, reloadNonce, callbacks]);

  const retryLoad = () => {
    setLoadingQuiz(true);
    callbacks.setLoadFailed(false);
    callbacks.setError('');
    setReloadNonce((prev) => prev + 1);
  };

  return { loadingQuiz, retryLoad };
};

const submitQuizForm = async ({
  courseId,
  quizId,
  isEdit,
  isLocked,
  formState,
  callbacks,
}) => {
  callbacks.setSaving(true);
  callbacks.setError('');
  try {
    const payload = buildQuizPayload(formState, { courseId, isEdit, isLocked });
    const res = isEdit
      ? await quizzesAPI.update(quizId, payload)
      : await quizzesAPI.create(payload);
    callbacks.onSaved(res.data || res, isEdit);
    callbacks.onHide();
  } catch (err) {
    if (err.status === 409) callbacks.setLockedFromConflict(true);
    callbacks.setError(err.message || 'Failed to save quiz');
  } finally {
    callbacks.setSaving(false);
  }
};

const useQuizBuilderSubmit = ({
  courseId,
  quizId,
  isEdit,
  isLocked,
  loadFailed,
  formState,
  callbacks,
  t,
}) => async (e) => {
  e.preventDefault();
  if (loadFailed) return;
  const validationErr = validateQuizForm(formState, { isLocked, t });
  if (validationErr) {
    callbacks.setError(validationErr);
    return;
  }
  await submitQuizForm({ courseId, quizId, isEdit, isLocked, formState, callbacks });
};

/**
 * Manages quiz builder modal form hydration, validation, attempt-lock tracking, and submission.
 */
export const useQuizBuilderForm = ({ courseId, defaultModuleId, initialQuiz, onSaved, onHide, setSaving }) => {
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

  const detailCallbacks = useMemo(
    () => ({ setFormState, setLockedFromConflict, setLoadFailed, setError }),
    []
  );

  const { loadingQuiz, retryLoad } = useQuizBuilderDetailFetch({
    needsDetailFetch,
    quizId,
    defaultModuleId,
    labels,
    callbacks: detailCallbacks,
  });

  const isLocked = isEdit && (Boolean(initialQuiz?.hasAttempts) || lockedFromConflict);
  const setField = (field, value) => setFormState((prev) => ({ ...prev, [field]: value }));
  const questionHandlers = createQuestionHandlers(setFormState, labels);
  const submitCallbacks = { setSaving, setLockedFromConflict, setError, onSaved, onHide };
  const handleSubmit = useQuizBuilderSubmit({
    courseId,
    quizId,
    isEdit,
    isLocked,
    loadFailed,
    formState,
    callbacks: submitCallbacks,
    t,
  });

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
