export const QUIZ_DRAFT_PREFIX = 'foundry_quiz_draft_';
export const COUNTDOWN_MILESTONES = [300, 60, 30, 0];

const isPlainRecord = (val) => {
  if (!val || typeof val !== 'object') return false;
  return !Array.isArray(val);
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
    return isPlainRecord(parsed) ? parsed : {};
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

const getValidOptionIdSet = (question) =>
  new Set((question.options || []).map((opt) => String(opt._id || opt.id)));

const filterValidSelectedIds = (rawSelected, validOptionIds) =>
  Array.from(new Set(rawSelected.map(String).filter((id) => validOptionIds.has(id))));

const pruneQuestionDraft = (draftAnswers, question) => {
  const qId = String(question._id || question.id || '');
  if (!qId) return null;
  const rawSelected = draftAnswers[qId];
  if (!Array.isArray(rawSelected)) return null;
  const filtered = filterValidSelectedIds(rawSelected, getValidOptionIdSet(question));
  if (filtered.length === 0) return null;
  return {
    qId,
    selected: question.type === 'multiple_choice' ? filtered : [filtered[0]],
  };
};

export const pruneDraftToQuestions = (draftAnswers, questions = []) => {
  if (!isPlainRecord(draftAnswers)) return {};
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

const padTwoDigits = (val) => String(val).padStart(2, '0');

export const formatCountdown = (totalSeconds) => {
  if (totalSeconds == null) return '--:--';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hours > 0) return `${padTwoDigits(hours)}:${padTwoDigits(mins)}:${padTwoDigits(secs)}`;
  return `${padTwoDigits(mins)}:${padTwoDigits(secs)}`;
};

const isMilestoneCrossed = (milestone, prevSec, nextSec) =>
  prevSec > milestone && nextSec <= milestone;

/**
 * Returns the smallest (most recent) countdown milestone crossed between prevSec and nextSec.
 */
export const findCrossedMilestone = (prevSec, nextSec) => {
  if (typeof prevSec !== 'number') return null;
  if (typeof nextSec !== 'number') return null;
  const crossed = COUNTDOWN_MILESTONES.filter((m) => isMilestoneCrossed(m, prevSec, nextSec));
  return crossed.length > 0 ? crossed[crossed.length - 1] : null;
};

export const toggleOptionSelection = (currentIds = [], optionId, questionType) => {
  const id = String(optionId);
  if (questionType !== 'multiple_choice') return [id];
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
