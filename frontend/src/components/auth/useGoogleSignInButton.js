/**
 * @file Custom hook coordinating responsive width tracking, flow ownership, and GIS button rendering.
 */
import { useEffect, useRef, useState } from 'react';
import {
  clampGoogleButtonWidth,
  createGoogleFlowId,
  renderGoogleButton,
  unregisterGoogleFlow,
} from '../../services/googleIdentity';
import { useGoogleSdkReady } from './useGoogleSdkReady';

const MODE_TO_GIS_TEXT = {
  signin: 'signin_with',
  signup: 'signup_with',
  link: 'continue_with',
};

const extractObservedWidth = (entries) => {
  const raw = entries[0]?.contentRect?.width;
  return raw ? clampGoogleButtonWidth(raw) : null;
};

const createCredentialForwarder = (disabledRef, onCredentialRef) => (credential) => {
  if (disabledRef.current) return;
  onCredentialRef.current?.(credential);
};

const useMeasuredButtonWidth = (containerRef, active) => {
  const [measuredWidth, setMeasuredWidth] = useState(240);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || !active) return undefined;
    if (typeof ResizeObserver === 'undefined') return undefined;

    const handleResize = (entries) => {
      const clamped = extractObservedWidth(entries);
      if (clamped === null) return;
      setMeasuredWidth((prev) => (prev === clamped ? prev : clamped));
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef, active]);

  return measuredWidth;
};

const useRenderGisButton = ({ active, hostRef, config, disabledRef, onCredentialRef }) => {
  const { clientId, flowId, theme, locale, text, width } = config;
  useEffect(() => {
    if (!active || !hostRef.current) return;
    renderGoogleButton(hostRef.current, {
      clientId,
      flowId,
      onCredential: createCredentialForwarder(disabledRef, onCredentialRef),
      theme,
      locale,
      text,
      width,
    });
  }, [active, hostRef, clientId, flowId, disabledRef, onCredentialRef, theme, locale, text, width]);
};

const useCallbackRefs = ({ onCredential, onError, onAvailabilityChange, disabled }) => {
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const onAvailabilityRef = useRef(onAvailabilityChange);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    onAvailabilityRef.current = onAvailabilityChange;
    disabledRef.current = disabled;
  });

  return { onCredentialRef, onErrorRef, onAvailabilityRef, disabledRef };
};

/**
 * Coordinates GIS readiness, width tracking, flow ownership, and rendering for `GoogleSignInButton`.
 * @param {object} options - Hook inputs.
 * @returns {{ containerRef: object, buttonHostRef: object, visible: boolean, scriptReady: boolean }}
 */
export const useGoogleSignInButton = ({
  mode,
  disabled,
  isDark,
  lang,
  loadErrorText,
  onCredential,
  onError,
  onAvailabilityChange,
}) => {
  const containerRef = useRef(null);
  const buttonHostRef = useRef(null);
  const refs = useCallbackRefs({ onCredential, onError, onAvailabilityChange, disabled });
  const [flowId] = useState(() => createGoogleFlowId(mode));

  useEffect(() => () => unregisterGoogleFlow(flowId), [flowId]);

  const sdk = useGoogleSdkReady({
    onAvailabilityRef: refs.onAvailabilityRef,
    onErrorRef: refs.onErrorRef,
    loadErrorText,
  });
  const width = useMeasuredButtonWidth(containerRef, sdk.ready);

  useRenderGisButton({
    active: sdk.ready && sdk.scriptReady,
    hostRef: buttonHostRef,
    config: {
      clientId: sdk.activeClientId,
      flowId,
      theme: isDark ? 'filled_black' : 'outline',
      locale: lang,
      text: MODE_TO_GIS_TEXT[mode] || MODE_TO_GIS_TEXT.signin,
      width,
    },
    disabledRef: refs.disabledRef,
    onCredentialRef: refs.onCredentialRef,
  });

  return { containerRef, buttonHostRef, visible: sdk.ready && !sdk.loadFailed, scriptReady: sdk.scriptReady };
};
