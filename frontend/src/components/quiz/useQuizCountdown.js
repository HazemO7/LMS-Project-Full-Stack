import { useEffect, useRef, useState } from 'react';
import { computeRemainingSeconds, findCrossedMilestone } from './quizHelpers';

const MILESTONE_KEY_MAP = {
  300: 'quiz.announce5m',
  60: 'quiz.announce1m',
  30: 'quiz.announce30s',
  0: 'quiz.announce0s',
};

const canTriggerAutoSubmit = (nextSec, submission) => {
  if (nextSec > 0 || submission.autoSubmittedRef.current) return false;
  return !submission.submittingRef.current;
};

const runCountdownTick = ({ expiresAt, clockOffsetMs, prevRemainingRef, refs, t }) => {
  if (!refs.mountedRef.current) return;
  const nextSec = computeRemainingSeconds(expiresAt, clockOffsetMs);
  const crossed = findCrossedMilestone(prevRemainingRef.current, nextSec);
  const key = crossed === null ? null : MILESTONE_KEY_MAP[crossed];
  if (key) refs.setLiveAnnouncement(t(key));

  prevRemainingRef.current = nextSec;
  refs.setRemainingSeconds(nextSec);
  if (!canTriggerAutoSubmit(nextSec, refs.submission)) return;

  refs.submission.autoSubmittedRef.current = true;
  refs.setLiveAnnouncement(t('quiz.announce0s'));
  refs.submission.executeSubmit(true);
};

/**
 * Runs the calibrated 500ms quiz countdown, milestone aria-live announcements, and bounded auto-submit retries.
 */
export const useQuizCountdown = ({ expiresAt, clockOffsetMs, submission, t }) => {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    computeRemainingSeconds(expiresAt, clockOffsetMs)
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const prevRemainingRef = useRef(remainingSeconds);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!expiresAt) return undefined;
    const refs = { mountedRef, setLiveAnnouncement, setRemainingSeconds, submission };
    const handleTick = () => runCountdownTick({ expiresAt, clockOffsetMs, prevRemainingRef, refs, t });
    const immediateTimer =
      computeRemainingSeconds(expiresAt, clockOffsetMs) <= 0
        ? window.setTimeout(handleTick, 0)
        : null;
    const intervalId = window.setInterval(handleTick, 500);
    return () => {
      if (immediateTimer !== null) window.clearTimeout(immediateTimer);
      window.clearInterval(intervalId);
    };
  }, [expiresAt, clockOffsetMs, submission, t]);

  return { remainingSeconds, liveAnnouncement };
};
