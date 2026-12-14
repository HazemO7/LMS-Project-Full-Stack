export const QUIZ_DRAFT_PREFIX = 'foundry_quiz_draft_';
export const COUNTDOWN_MILESTONES = [300, 60, 30, 0];

const QUESTION_OPTION_RULES = {
  single_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 1 },
  multiple_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 6 },
  true_false: { minOptions: 2, maxOptions: 2, minCorrect: 1, maxCorrect: 1 },
};

let localSeq = 0;
const makeLocalId = () => {
  localSeq += 1;
  return `q_local_${Date.now()}_${localSeq}`;
};

export const getDraftStorageKey = (attemptId) => `${QUIZ_DRAFT_PREFIX}${attemptId}`;

export const saveQuizDraft = (attemptId, answersMap) => {
  if (!attemptId) return;
  try {
    sessionStorage.setItem(getDraftStorageKey(attemptId), JSON.stringify(answersMap || {}));
  } catch {
    // Ignore storage quota or private-mode failures
  }
};

export const loadQuizDraft = (attemptId) => {
  if (!attemptId) return {};
  try {
    const raw = sessionStorage.getItem(getDraftStorageKey(attemptId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

export const clearQuizDraft = (attemptId) => {
  if (!attemptId) return;
  try {
    sessionStorage.removeItem(getDraftStorageKey(attemptId));
  } catch {
    // Ignore restricted storage environments
  }
};

const pruneQuestionDraft = (draftAnswers, question) => {
  const qId = String(question._id || question.id || '');
  if (!qId) return null;
  const rawSelected = draftAnswers[qId];
  if (!Array.isArray(rawSelected)) return null;
  const validOptionIds = new Set((question.options || []).map((opt) => String(opt._id || opt.id)));
  const filtered = Array.from(new Set(rawSelected.map(String).filter((id) => validOptionIds.has(id))));
  if (filtered.length === 0) return null;
  return {
    qId,
    selected: question.type === 'multiple_choice' ? filtered : [filtered[0]],
  };
};

export const pruneDraftToQuestions = (draftAnswers, questions = []) => {
  if (!draftAnswers || typeof draftAnswers !== 'object') return {};
  const cleaned = {};
  questions.forEach((question) => {
    const entry = pruneQuestionDraft(draftAnswers, question);
    if (entry) cleaned[entry.qId] = entry.selected;
  });
  return cleaned;
};

/**
 * Computes server-to-client clock offset in ms: serverNow - localNow.
 */
export const computeClockOffsetMs = (serverNow) => {
  if (!serverNow) return 0;
  const parsed = Date.parse(serverNow);
  return Number.isFinite(parsed) ? parsed - Date.now() : 0;
};

/**
 * Computes remaining whole seconds calibrated by server clock offset.
 */
export const computeRemainingSeconds = (expiresAt, clockOffsetMs = 0, nowMs = Date.now()) => {
  if (!expiresAt) return null;
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiresMs)) return null;
  const calibratedNowMs = nowMs + clockOffsetMs;
  return Math.max(0, Math.ceil((expiresMs - calibratedNowMs) / 1000));
};

export const formatCountdown = (totalSeconds) => {
  if (totalSeconds === null || totalSeconds === undefined) return '--:--';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (val) => String(val).padStart(2, '0');
  if (hours > 0) return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
};

export const findCrossedMilestone = (prevSec, nextSec) => {
  if (typeof prevSec !== 'number' || typeof nextSec !== 'number') return null;
  return COUNTDOWN_MILESTONES.find((milestone) => prevSec > milestone && nextSec <= milestone) ?? null;
};

export const toggleOptionSelection = (currentIds = [], optionId, questionType) => {
  const id = String(optionId);
  if (questionType !== 'multiple_choice') {
    return [id];
  }
  const next = new Set((currentIds || []).map(String));
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return Array.from(next);
};

export const buildAnswersPayload = (questions = [], answersByQuestionId = {}) =>
  questions.map((question) => {
    const qId = String(question._id || question.id);
    const selected = answersByQuestionId[qId] || [];
    return {
      questionId: qId,
      selectedOptionIds: Array.from(new Set(selected.map(String))),
    };
  });

export const createEmptyOption = (text = '', isCorrect = false) => ({
  localId: makeLocalId(),
  text,
  isCorrect,
});

export const createEmptyQuestion = (type = 'single_choice', labels = {}) => {
  const trueText = labels.trueText || 'True';
  const falseText = labels.falseText || 'False';
  const options =
    type === 'true_false'
      ? [createEmptyOption(trueText, true), createEmptyOption(falseText, false)]
      : [createEmptyOption('', true), createEmptyOption('', false)];

  return {
    localId: makeLocalId(),
    type,
    prompt: '',
    points: 1,
    explanation: '',
    options,
  };
};

const normalizeSingleCorrectOption = (options = []) => {
  let seenCorrect = false;
  const next = options.map((opt) => {
    if (opt.isCorrect && !seenCorrect) {
      seenCorrect = true;
      return { ...opt, isCorrect: true };
    }
    return { ...opt, isCorrect: false };
  });
  if (!seenCorrect && next.length > 0) {
    next[0] = { ...next[0], isCorrect: true };
  }
  return next;
};

const normalizeMultipleCorrectOptions = (options = []) => {
  if (options.some((opt) => opt.isCorrect) || options.length === 0) return options;
  return options.map((opt, idx) => (idx === 0 ? { ...opt, isCorrect: true } : opt));
};

export const adaptQuestionForType = (question, nextType, labels = {}) => {
  if (nextType === 'true_false') {
    const trueText = labels.trueText || 'True';
    const falseText = labels.falseText || 'False';
    return {
      ...question,
      type: 'true_false',
      options: [createEmptyOption(trueText, true), createEmptyOption(falseText, false)],
    };
  }
  const baseOptions =
    question.options?.length >= 2
      ? question.options.slice(0, 6)
      : [createEmptyOption('', true), createEmptyOption('', false)];
  const options =
    nextType === 'single_choice'
      ? normalizeSingleCorrectOption(baseOptions)
      : normalizeMultipleCorrectOptions(baseOptions);

  return { ...question, type: nextType, options };
};

const hydrateQuestionFromApi = (q) => ({
  localId: q._id || makeLocalId(),
  type: q.type || 'single_choice',
  prompt: q.prompt || '',
  points: q.points ?? 1,
  explanation: q.explanation || '',
  options: (q.options || []).map((opt) => ({
    localId: opt._id || makeLocalId(),
    text: opt.text || '',
    isCorrect: Boolean(opt.isCorrect),
  })),
});

const resolveModuleSelectValue = (quiz, defaultModuleId) => {
  if (quiz) {
    if (!quiz.module) return '';
    return typeof quiz.module === 'object' ? quiz.module._id || quiz.module.id || '' : quiz.module;
  }
  return defaultModuleId || '';
};

export const hydrateQuizForm = (quiz, defaultModuleId = null, labels = {}) => ({
  title: quiz?.title || '',
  description: quiz?.description || '',
  module: resolveModuleSelectValue(quiz, defaultModuleId),
  order: quiz?.order ?? 0,
  timeLimitMinutes:
    quiz?.timeLimitMinutes !== null && quiz?.timeLimitMinutes !== undefined
      ? String(quiz.timeLimitMinutes)
      : '',
  passingScore: quiz?.passingScore ?? 70,
  maxAttempts: quiz?.maxAttempts ?? 0,
  shuffleQuestions: Boolean(quiz?.shuffleQuestions),
  isPublished: Boolean(quiz?.isPublished),
  questions:
    Array.isArray(quiz?.questions) && quiz.questions.length > 0
      ? quiz.questions.map(hydrateQuestionFromApi)
      : [createEmptyQuestion('single_choice', labels)],
});

export const computeFormTotalPoints = (questions = []) =>
  questions.reduce((sum, q) => {
    const raw = String(q.points ?? '').trim();
    const pts = raw === '' ? NaN : Number(raw);
    return sum + (Number.isInteger(pts) && pts >= 1 ? pts : 0);
  }, 0);

const validateTitle = (rawTitle, t) => {
  const title = (rawTitle || '').trim();
  if (!title) return t('quiz.errTitleRequired');
  if (title.length > 200) return t('quiz.errTitleLength');
  return '';
};

const validateTimeLimit = (rawTimeLimit, t) => {
  const rawTime = String(rawTimeLimit ?? '').trim();
  if (rawTime === '') return '';
  const timeNum = Number(rawTime);
  if (!Number.isInteger(timeNum) || timeNum < 1 || timeNum > 300) {
    return t('quiz.errTimeLimitRange');
  }
  return '';
};

const parseStrictInt = (value) => {
  const raw = String(value ?? '').trim();
  if (raw === '') return NaN;
  const num = Number(raw);
  return Number.isInteger(num) ? num : NaN;
};

const validateAttemptAndOrderBounds = (formState, t) => {
  const attemptsNum = parseStrictInt(formState.maxAttempts);
  if (!Number.isInteger(attemptsNum) || attemptsNum < 0 || attemptsNum > 100) {
    return t('quiz.errMaxAttemptsRange');
  }
  const orderNum = parseStrictInt(formState.order);
  if (!Number.isInteger(orderNum) || orderNum < 0) {
    return t('quiz.errOrderRange');
  }
  return '';
};

const validatePassingScore = (rawPassing, isLocked, t) => {
  if (isLocked) return '';
  const raw = String(rawPassing ?? '').trim();
  if (raw === '') return t('quiz.errPassingScoreRange');
  const passing = Number(raw);
  if (!Number.isFinite(passing) || passing < 0 || passing > 100) {
    return t('quiz.errPassingScoreRange');
  }
  return '';
};

const validateMetadataFields = (formState, isLocked, t) =>
  validateTitle(formState.title, t) ||
  validateTimeLimit(formState.timeLimitMinutes, t) ||
  validateAttemptAndOrderBounds(formState, t) ||
  validatePassingScore(formState.passingScore, isLocked, t);

const validateQuestionPromptAndPoints = (question, num, t) => {
  if (!(question.prompt || '').trim()) {
    return t('quiz.errQuestionPrompt', { num });
  }
  const pts = Number(question.points);
  if (!Number.isInteger(pts) || pts < 1 || pts > 100) {
    return t('quiz.errQuestionPoints', { num });
  }
  return '';
};

const validateQuestionOptions = (question, num, t) => {
  const rule = QUESTION_OPTION_RULES[question.type];
  const opts = question.options || [];
  if (!rule || opts.length < rule.minOptions || opts.length > rule.maxOptions) {
    return t('quiz.errOptionCount', { num });
  }
  if (opts.some((opt) => !(opt.text || '').trim())) {
    return t('quiz.errOptionText', { num });
  }
  const correctCount = opts.filter((opt) => opt.isCorrect === true).length;
  if (correctCount < rule.minCorrect || correctCount > rule.maxCorrect) {
    return t('quiz.errCorrectCount', { num });
  }
  return '';
};

const validateQuestionEntry = (question, idx, t) => {
  const num = idx + 1;
  return (
    validateQuestionPromptAndPoints(question, num, t) ||
    validateQuestionOptions(question, num, t)
  );
};

export const validateQuizForm = (formState, { isLocked = false, t }) => {
  const metaErr = validateMetadataFields(formState, isLocked, t);
  if (metaErr) return metaErr;
  if (isLocked) return '';

  const questions = formState.questions || [];
  if (questions.length < 1 || questions.length > 100) {
    return t('quiz.errQuestionsRange');
  }
  for (let i = 0; i < questions.length; i += 1) {
    const qErr = validateQuestionEntry(questions[i], i, t);
    if (qErr) return qErr;
  }
  return '';
};

const serializeQuestionForPayload = (q) => ({
  type: q.type,
  prompt: q.prompt.trim(),
  points: Number(String(q.points ?? '').trim()),
  explanation: (q.explanation || '').trim(),
  options: (q.options || []).map((opt) => ({
    text: opt.text.trim(),
    isCorrect: Boolean(opt.isCorrect),
  })),
});

export const buildQuizPayload = (formState, { courseId, isEdit, isLocked }) => {
  const rawTime = String(formState.timeLimitMinutes ?? '').trim();
  const payload = {
    module: formState.module || null,
    order: Number(String(formState.order ?? 0).trim()),
    title: formState.title.trim(),
    description: (formState.description || '').trim(),
    timeLimitMinutes: rawTime === '' ? null : Number(rawTime),
    maxAttempts: Number(String(formState.maxAttempts ?? 0).trim()),
    shuffleQuestions: Boolean(formState.shuffleQuestions),
    isPublished: Boolean(formState.isPublished),
  };

  if (!isEdit) {
    payload.course = courseId;
  }
  if (!isEdit || !isLocked) {
    payload.passingScore = Number(String(formState.passingScore ?? '').trim());
    payload.questions = (formState.questions || []).map(serializeQuestionForPayload);
  }
  return payload;
};
