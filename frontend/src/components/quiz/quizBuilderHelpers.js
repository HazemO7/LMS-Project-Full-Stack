/**
 * @file Pure helpers for quiz builder form state creation, type adaptation,
 * API hydration, validation, and payload serialization (including `hasAttempts` locks).
 */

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

const parseNumberInput = (value) => {
  const raw = String(value ?? '').trim();
  if (raw === '') return NaN;
  return Number(raw);
};

const isNumberInRange = (num, min, max) => {
  if (!Number.isFinite(num)) return false;
  return num >= min && num <= max;
};

const isIntInRange = (num, min, max) => {
  if (!Number.isInteger(num)) return false;
  return num >= min && num <= max;
};

/**
 * Creates a blank quiz option with a unique client-side key for React reconciliation.
 * @param {string} [text=''] - Option label text.
 * @param {boolean} [isCorrect=false] - Whether this option is marked correct.
 * @returns {{localId: string, text: string, isCorrect: boolean}} Draft option object.
 */
export const createEmptyOption = (text = '', isCorrect = false) => ({
  localId: makeLocalId(),
  text,
  isCorrect,
});

const createDefaultOptionsForType = (type, labels) => {
  if (type === 'true_false') {
    return [
      createEmptyOption(labels.trueText || 'True', true),
      createEmptyOption(labels.falseText || 'False', false),
    ];
  }
  return [createEmptyOption('', true), createEmptyOption('', false)];
};

/**
 * Creates a blank question scaffold with default options matching `type`.
 * @param {'single_choice'|'multiple_choice'|'true_false'} [type='single_choice'] - Question type.
 * @param {{trueText?: string, falseText?: string}} [labels={}] - Localized boolean labels for true/false questions.
 * @returns {object} Draft question record.
 */
export const createEmptyQuestion = (type = 'single_choice', labels = {}) => ({
  localId: makeLocalId(),
  type,
  prompt: '',
  points: 1,
  explanation: '',
  options: createDefaultOptionsForType(type, labels),
});

const normalizeSingleCorrectOption = (options = []) => {
  let seenCorrect = false;
  const next = options.map((opt) => {
    const keep = Boolean(opt.isCorrect) && !seenCorrect;
    if (keep) seenCorrect = true;
    return { ...opt, isCorrect: keep };
  });
  if (!seenCorrect && next.length > 0) {
    next[0] = { ...next[0], isCorrect: true };
  }
  return next;
};

const normalizeMultipleCorrectOptions = (options = []) => {
  if (options.some((opt) => opt.isCorrect)) return options;
  if (options.length === 0) return options;
  return options.map((opt, idx) => (idx === 0 ? { ...opt, isCorrect: true } : opt));
};

const normalizeOptionsForType = (options, nextType) => {
  const base =
    options?.length >= 2
      ? options.slice(0, 6)
      : [createEmptyOption('', true), createEmptyOption('', false)];
  return nextType === 'single_choice'
    ? normalizeSingleCorrectOption(base)
    : normalizeMultipleCorrectOptions(base);
};

/**
 * Converts a question to a new type while preserving valid options and ensuring at least one correct choice.
 * Switching to `true_false` always resets to two localized boolean options.
 * @param {object} question - Existing draft question.
 * @param {'single_choice'|'multiple_choice'|'true_false'} nextType - Target question type.
 * @param {{trueText?: string, falseText?: string}} [labels={}] - Localized labels for true/false options.
 * @returns {object} Adapted question object.
 */
export const adaptQuestionForType = (question, nextType, labels = {}) => {
  if (nextType === 'true_false') {
    return {
      ...question,
      type: 'true_false',
      options: createDefaultOptionsForType('true_false', labels),
    };
  }
  return {
    ...question,
    type: nextType,
    options: normalizeOptionsForType(question.options, nextType),
  };
};

const hydrateQuizOption = (opt) => ({
  localId: opt._id || makeLocalId(),
  text: opt.text || '',
  isCorrect: Boolean(opt.isCorrect),
});

const hydrateQuestionFromApi = (q) => ({
  localId: q._id || makeLocalId(),
  type: q.type || 'single_choice',
  prompt: q.prompt || '',
  points: q.points ?? 1,
  explanation: q.explanation || '',
  options: (q.options || []).map(hydrateQuizOption),
});

const hydrateQuestionsList = (quiz, labels) => {
  const rawList = quiz?.questions;
  if (Array.isArray(rawList) && rawList.length > 0) {
    return rawList.map(hydrateQuestionFromApi);
  }
  return [createEmptyQuestion('single_choice', labels)];
};

const resolveModuleSelectValue = (quiz, defaultModuleId) => {
  if (!quiz) return defaultModuleId || '';
  if (!quiz.module) return '';
  if (typeof quiz.module === 'object') {
    return quiz.module._id || quiz.module.id || '';
  }
  return quiz.module;
};

const resolveTimeLimitValue = (quiz) => {
  const val = quiz?.timeLimitMinutes;
  return val == null ? '' : String(val);
};

const fallback = (value, defaultValue) => (value == null ? defaultValue : value);

const hydrateQuizCore = (quiz, defaultModuleId) => {
  const source = quiz || {};
  return {
    title: fallback(source.title, ''),
    description: fallback(source.description, ''),
    module: resolveModuleSelectValue(quiz, defaultModuleId),
    order: fallback(source.order, 0),
  };
};

const hydrateQuizPolicy = (quiz) => {
  const source = quiz || {};
  return {
    timeLimitMinutes: resolveTimeLimitValue(quiz),
    passingScore: fallback(source.passingScore, 70),
    maxAttempts: fallback(source.maxAttempts, 0),
    shuffleQuestions: Boolean(source.shuffleQuestions),
    isPublished: Boolean(source.isPublished),
  };
};

/**
 * Hydrates quiz builder form state from an API quiz record or initializes defaults for creation.
 * @param {object|null|undefined} quiz - Existing quiz record, or falsy for create mode.
 * @param {string|null} [defaultModuleId=null] - Pre-selected module ID for new quizzes.
 * @param {{trueText?: string, falseText?: string}} [labels={}] - Localized labels for default true/false options.
 * @returns {object} Controlled quiz builder form state.
 */
export const hydrateQuizForm = (quiz, defaultModuleId = null, labels = {}) => ({
  ...hydrateQuizCore(quiz, defaultModuleId),
  ...hydrateQuizPolicy(quiz),
  questions: hydrateQuestionsList(quiz, labels),
});

/**
 * Sums valid integer question point values (1–100) for the live builder summary.
 * @param {Array<object>} [questions=[]] - Draft question list.
 * @returns {number} Total valid points across questions.
 */
export const computeFormTotalPoints = (questions = []) =>
  questions.reduce((sum, q) => {
    const pts = parseNumberInput(q.points);
    return isIntInRange(pts, 1, 100) ? sum + pts : sum;
  }, 0);

const validateTitle = (rawTitle, t) => {
  const title = (rawTitle || '').trim();
  if (!title) return t('quiz.errTitleRequired');
  if (title.length > 200) return t('quiz.errTitleLength');
  return '';
};

const validateTimeLimit = (rawTimeLimit, t) => {
  const raw = String(rawTimeLimit ?? '').trim();
  if (raw === '') return '';
  return isIntInRange(Number(raw), 1, 300) ? '' : t('quiz.errTimeLimitRange');
};

const validateMaxAttempts = (rawMax, t) =>
  isIntInRange(parseNumberInput(rawMax), 0, 100) ? '' : t('quiz.errMaxAttemptsRange');

const validateOrder = (rawOrder, t) =>
  isIntInRange(parseNumberInput(rawOrder), 0, Number.MAX_SAFE_INTEGER)
    ? ''
    : t('quiz.errOrderRange');

const validatePassingScore = (rawPassing, isLocked, t) => {
  if (isLocked) return '';
  return isNumberInRange(parseNumberInput(rawPassing), 0, 100)
    ? ''
    : t('quiz.errPassingScoreRange');
};

const validateMetadataFields = (formState, isLocked, t) =>
  validateTitle(formState.title, t) ||
  validateTimeLimit(formState.timeLimitMinutes, t) ||
  validateMaxAttempts(formState.maxAttempts, t) ||
  validateOrder(formState.order, t) ||
  validatePassingScore(formState.passingScore, isLocked, t);

const validateQuestionPrompt = (question, num, t) =>
  (question.prompt || '').trim() ? '' : t('quiz.errQuestionPrompt', { num });

const validateQuestionPoints = (question, num, t) =>
  isIntInRange(parseNumberInput(question.points), 1, 100)
    ? ''
    : t('quiz.errQuestionPoints', { num });

const isOptionCountValid = (opts, rule) => {
  if (!rule) return false;
  return opts.length >= rule.minOptions && opts.length <= rule.maxOptions;
};

const hasBlankOptionText = (opts) => opts.some((opt) => !(opt.text || '').trim());

const isCorrectCountValid = (opts, rule) => {
  const correctCount = opts.filter((opt) => opt.isCorrect === true).length;
  return correctCount >= rule.minCorrect && correctCount <= rule.maxCorrect;
};

const validateQuestionOptions = (question, num, t) => {
  const rule = QUESTION_OPTION_RULES[question.type];
  const opts = question.options || [];
  if (!isOptionCountValid(opts, rule)) return t('quiz.errOptionCount', { num });
  if (hasBlankOptionText(opts)) return t('quiz.errOptionText', { num });
  if (!isCorrectCountValid(opts, rule)) return t('quiz.errCorrectCount', { num });
  return '';
};

const validateQuestionEntry = (question, idx, t) => {
  const num = idx + 1;
  return (
    validateQuestionPrompt(question, num, t) ||
    validateQuestionPoints(question, num, t) ||
    validateQuestionOptions(question, num, t)
  );
};

/**
 * Validates quiz metadata and, unless structurally locked by attempts, all questions and options.
 * @param {object} formState - Controlled quiz builder form state.
 * @param {object} options - Validation options.
 * @param {boolean} [options.isLocked=false] - Skips passingScore and question validation when locked.
 * @param {Function} options.t - Translation function.
 * @returns {string} First localized validation error message, or an empty string if valid.
 */
export const validateQuizForm = (formState, { isLocked = false, t }) => {
  const metaErr = validateMetadataFields(formState, isLocked, t);
  if (metaErr) return metaErr;
  if (isLocked) return '';

  const questions = formState.questions || [];
  if (!isIntInRange(questions.length, 1, 100)) return t('quiz.errQuestionsRange');

  for (let i = 0; i < questions.length; i += 1) {
    const qErr = validateQuestionEntry(questions[i], i, t);
    if (qErr) return qErr;
  }
  return '';
};

const serializeQuestionForPayload = (q) => ({
  type: q.type,
  prompt: q.prompt.trim(),
  points: parseNumberInput(q.points),
  explanation: (q.explanation || '').trim(),
  options: (q.options || []).map((opt) => ({
    text: opt.text.trim(),
    isCorrect: Boolean(opt.isCorrect),
  })),
});

const serializeTimeLimit = (rawTimeLimit) => {
  const raw = String(rawTimeLimit ?? '').trim();
  return raw === '' ? null : Number(raw);
};

/**
 * Serializes quiz builder form state into the API create/update payload.
 * Omits `passingScore` and `questions` when editing a quiz locked by existing attempts
 * so historical attempt snapshots and grading stay consistent.
 * @param {object} formState - Controlled quiz builder form state.
 * @param {object} options - Serialization options.
 * @param {string} options.courseId - Owning course ID (sent only on create).
 * @param {boolean} options.isEdit - Whether building an update payload.
 * @param {boolean} options.isLocked - Whether `hasAttempts` locks structural/scoring fields.
 * @returns {object} Request payload for `quizzesAPI.create` or `quizzesAPI.update`.
 */
export const buildQuizPayload = (formState, { courseId, isEdit, isLocked }) => {
  const payload = {
    module: formState.module || null,
    order: parseNumberInput(formState.order ?? 0),
    title: formState.title.trim(),
    description: (formState.description || '').trim(),
    timeLimitMinutes: serializeTimeLimit(formState.timeLimitMinutes),
    maxAttempts: parseNumberInput(formState.maxAttempts ?? 0),
    shuffleQuestions: Boolean(formState.shuffleQuestions),
    isPublished: Boolean(formState.isPublished),
  };

  if (!isEdit) payload.course = courseId;
  if (!isEdit || !isLocked) {
    payload.passingScore = parseNumberInput(formState.passingScore);
    payload.questions = (formState.questions || []).map(serializeQuestionForPayload);
  }
  return payload;
};
