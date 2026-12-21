/**
 * @file Pure helpers for quiz attempt draft storage, draft pruning, server-calibrated
 * countdown math, milestone detection, option selection, and answer payload building.
 */

export const QUIZ_DRAFT_PREFIX = 'foundry_quiz_draft_';
export const COUNTDOWN_MILESTONES = [300, 60, 30, 0];

const isPlainRecord = (val) => {
  if (!val || typeof val !== 'object') return false;
  return !Array.isArray(val);
};

/**
 * Builds the `sessionStorage` key for an active quiz attempt's draft answers.
 * @param {string} attemptId - Quiz attempt identifier.
 * @returns {string} Namespaced storage key.
 */
export const getDraftStorageKey = (attemptId) => `${QUIZ_DRAFT_PREFIX}${attemptId}`;

/**
 * Persists in-progress quiz selections to `sessionStorage`, ignoring storage failures.
 * @param {string} attemptId - Active quiz attempt ID.
 * @param {Record<string, Array<string>>} answersMap - Map of question IDs to selected option IDs.
 * @returns {void}
 */
export const saveQuizDraft = (attemptId, answersMap) => {
  if (!attemptId) return;
  try {
    sessionStorage.setItem(getDraftStorageKey(attemptId), JSON.stringify(answersMap || {}));
  } catch {
    // Ignore storage quota or private-mode failures
  }
};

/**
 * Reads a previously saved quiz draft map from `sessionStorage`.
 * @param {string} attemptId - Active quiz attempt ID.
 * @returns {Record<string, Array<string>>} Restored draft map, or `{}` if missing/corrupt/unavailable.
 */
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

/**
 * Deletes the stored draft for an attempt once submitted, expired, or finalized.
 * @param {string} attemptId - Quiz attempt ID.
 * @returns {void}
 */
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

/**
 * Sanitizes a restored draft against the server-returned question/option snapshot,
 * dropping unknown IDs and clamping single-choice/true-false answers to one option.
 * @param {Record<string, Array<string>>} draftAnswers - Raw draft loaded from `sessionStorage`.
 * @param {Array<object>} [questions=[]] - Authoritative attempt questions (potentially shuffled).
 * @returns {Record<string, Array<string>>} Validated draft keyed by question ID.
 */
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
 * Snapshotted once per attempt session to compensate for skewed client clocks.
 * @param {string|null|undefined} serverNow - Server ISO timestamp from start/resume response.
 * @returns {number} Clock offset in milliseconds (`0` if missing or invalid).
 */
export const computeClockOffsetMs = (serverNow) => {
  if (!serverNow) return 0;
  const parsed = Date.parse(serverNow);
  return Number.isFinite(parsed) ? parsed - Date.now() : 0;
};

/**
 * Computes remaining whole seconds calibrated by server clock offset.
 * @param {string|null|undefined} expiresAt - Attempt expiry ISO timestamp.
 * @param {number} [clockOffsetMs=0] - Offset computed via `computeClockOffsetMs`.
 * @param {number} [nowMs=Date.now()] - Client wall-clock epoch in milliseconds.
 * @returns {number|null} Non-negative remaining seconds rounded up, or `null` if untimed/invalid.
 */
export const computeRemainingSeconds = (expiresAt, clockOffsetMs = 0, nowMs = Date.now()) => {
  if (!expiresAt) return null;
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiresMs)) return null;
  const calibratedNowMs = nowMs + clockOffsetMs;
  return Math.max(0, Math.ceil((expiresMs - calibratedNowMs) / 1000));
};

const padTwoDigits = (val) => String(val).padStart(2, '0');

/**
 * Formats seconds as `MM:SS` (or `HH:MM:SS` when an hour or longer).
 * @param {number|null|undefined} totalSeconds - Remaining seconds.
 * @returns {string} Zero-padded timer display string, or `'--:--'` when nullish.
 */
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
 * Handles backgrounded tabs that skip past multiple thresholds in a single tick.
 * @param {number|null} prevSec - Previous remaining seconds.
 * @param {number|null} nextSec - Current remaining seconds.
 * @returns {number|null} Crossed milestone in seconds (`300`, `60`, `30`, `0`), or `null`.
 */
export const findCrossedMilestone = (prevSec, nextSec) => {
  if (typeof prevSec !== 'number') return null;
  if (typeof nextSec !== 'number') return null;
  const crossed = COUNTDOWN_MILESTONES.filter((m) => isMilestoneCrossed(m, prevSec, nextSec));
  return crossed.length > 0 ? crossed[crossed.length - 1] : null;
};

/**
 * Updates selected option IDs for a question according to single- vs multiple-choice rules.
 * @param {Array<string>} [currentIds=[]] - Currently selected option IDs.
 * @param {string} optionId - Option ID toggled by the student.
 * @param {'single_choice'|'multiple_choice'|'true_false'} questionType - Question type.
 * @returns {Array<string>} Updated selection array.
 */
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

/**
 * Serializes the answers map in exact attempt question order with deduplicated option IDs.
 * @param {Array<object>} [questions=[]] - Attempt question snapshot.
 * @param {Record<string, Array<string>>} [answersByQuestionId={}] - Selected option IDs by question ID.
 * @returns {Array<{questionId: string, selectedOptionIds: Array<string>}>} Submission payload items.
 */
export const buildAnswersPayload = (questions = [], answersByQuestionId = {}) =>
  questions.map((question) => {
    const qId = String(question._id || question.id);
    const selected = answersByQuestionId[qId] || [];
    return {
      questionId: qId,
      selectedOptionIds: Array.from(new Set(selected.map(String))),
    };
  });
