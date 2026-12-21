/**
 * @file Server-calibrated quiz countdown hook with 500ms polling, milestone
 * aria-live announcements, and guarded auto-submit on expiry.
 */

import { useEffect, useRef, useState } from 'react';
import { computeRemainingSeconds, findCrossedMilestone } from './quizHelpers';

const MILESTONE_KEY_MAP = {
  300: 'quiz.announce5m',
  60: 'quiz.announce1m',
  30: 'quiz.announce30s',
  0: 'quiz.announce0s',
};

// Guard with autoSubmittedRef and submittingRef so 500ms ticks fire auto-submit only once per attempt
// (unless the caller resets autoSubmittedRef to allow a bounded retry after a transient failure).
const canTriggerAutoSubmit = (nextSec, submission) => {
  if (nextSec === null || nextSec > 0) return false;
  if (submission.autoSubmittedRef.current) return false;
  return !submission.submittingRef.current;
};

const shouldScheduleImmediateTick = (expiresAt, clockOffsetMs) => {
  const initialSec = computeRemainingSeconds(expiresAt, clockOffsetMs);
  if (initialSec === null) return false;
  return initialSec <= 0;
};

const runCountdownTick = ({ expiresAt, clockOffsetMs, prevRemainingRef, refs }) => {
  if (!refs.mountedRef.current) return;
  const nextSec = computeRemainingSeconds(expiresAt, clockOffsetMs);
  const crossed = findCrossedMilestone(prevRemainingRef.current, nextSec);
  const key = crossed === null ? null : MILESTONE_KEY_MAP[crossed];
  if (key) refs.setLiveAnnouncement(refs.tRef.current(key));

  prevRemainingRef.current = nextSec;
  refs.setRemainingSeconds(nextSec);
  if (!canTriggerAutoSubmit(nextSec, refs.submission)) return;

  refs.submission.autoSubmittedRef.current = true;
  refs.setLiveAnnouncement(refs.tRef.current('quiz.announce0s'));
  refs.submission.executeSubmit(true);
};

/**
 * Runs the calibrated 500ms quiz countdown, milestone aria-live announcements, and bounded auto-submit retries.
 * @param {object} params - Hook parameters.
 * @param {string|null|undefined} params.expiresAt - Server attempt expiry ISO timestamp.
 * @param {number} params.clockOffsetMs - Server-minus-client offset captured at session start.
 * @param {{submittingRef: object, autoSubmittedRef: object, executeSubmit: Function}} params.submission - Submission controller refs.
 * @param {Function} params.t - Translation function for milestone announcements.
 * @returns {{remainingSeconds: number|null, liveAnnouncement: string}} Countdown display value and screen-reader message.
 */
export const useQuizCountdown = ({ expiresAt, clockOffsetMs, submission, t }) => {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    computeRemainingSeconds(expiresAt, clockOffsetMs)
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const prevRemainingRef = useRef(remainingSeconds);
  const mountedRef = useRef(true);
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!expiresAt) return undefined;
    const refs = { mountedRef, tRef, setLiveAnnouncement, setRemainingSeconds, submission };
    const handleTick = () => runCountdownTick({ expiresAt, clockOffsetMs, prevRemainingRef, refs });
    // If the resumed attempt is already past expiresAt, trigger a tick immediately rather than waiting 500ms.
    const immediateTimer = shouldScheduleImmediateTick(expiresAt, clockOffsetMs)
      ? window.setTimeout(handleTick, 0)
      : null;
    const intervalId = window.setInterval(handleTick, 500);
    return () => {
      if (immediateTimer !== null) window.clearTimeout(immediateTimer);
      window.clearInterval(intervalId);
    };
  }, [expiresAt, clockOffsetMs, submission]);

  return { remainingSeconds, liveAnnouncement };
};
