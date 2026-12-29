/**
 * @file Custom hooks backing `GoogleSignInButton` (provider discovery, lazy GIS script loading,
 * responsive width observation, and button rendering).
 */
import { useEffect, useRef, useState } from 'react';
import { authAPI } from '../../services/api';
import {
  clampGoogleButtonWidth,
  createGoogleFlowId,
  loadGoogleIdentityScript,
  renderGoogleButton,
  unregisterGoogleFlow,
} from '../../services/googleIdentity';

const MODE_TO_GIS_TEXT = {
  signin: 'signin_with',
  signup: 'signup_with',
  link: 'continue_with',
};

const DISABLED_PROVIDER = { enabled: false, clientId: null };

const isProviderReady = (provider) =>
  Boolean(provider?.enabled) && Boolean(provider?.clientId);

const useGoogleProvider = (onAvailabilityRef) => {
  const [provider, setProvider] = useState(DISABLED_PROVIDER);

  useEffect(() => {
    let active = true;
    authAPI.getProviders().then((res) => {
      if (!active) return;
      const google = res?.google || DISABLED_PROVIDER;
      setProvider(google);
      onAvailabilityRef.current?.(isProviderReady(google));
    });
    return () => {
      active = false;
    };
  }, [onAvailabilityRef]);

  return provider;
};

const useGoogleScript = (clientId, onErrorRef, loadErrorText) => {
  const [scriptReady, setScriptReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!clientId) return undefined;
    let active = true;
    loadGoogleIdentityScript()
      .then(() => {
        if (!active) return;
        setScriptReady(true);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(true);
        onErrorRef.current?.(loadErrorText);
      });
    return () => {
      active = false;
    };
  }, [clientId, onErrorRef, loadErrorText]);

  return { scriptReady, loadFailed };
};

const useMeasuredButtonWidth = (containerRef, active) => {
  const [measuredWidth, setMeasuredWidth] = useState(320);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || !active) return undefined;
    if (typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect?.width;
      if (!entryWidth) return;
      const clamped = clampGoogleButtonWidth(entryWidth);
      setMeasuredWidth((prev) => (prev === clamped ? prev : clamped));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef, active]);

  return measuredWidth;
};

const useRenderGisButton = (params) => {
  const { active, hostRef, clientId, flowId, disabledRef, onCredentialRef, theme, locale, text, width } = params;
  useEffect(() => {
    if (!active || !hostRef.current) return;
    renderGoogleButton(hostRef.current, {
      clientId,
      flowId,
      onCredential: (credential) => {
        if (disabledRef.current) return;
        onCredentialRef.current?.(credential);
      },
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
 * Coordinates GIS script loading, width tracking, flow ownership, and rendering for `GoogleSignInButton`.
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

  const provider = useGoogleProvider(refs.onAvailabilityRef);
  const ready = isProviderReady(provider);
  const activeClientId = ready ? provider.clientId : null;
  const { scriptReady, loadFailed } = useGoogleScript(activeClientId, refs.onErrorRef, loadErrorText);
  const width = useMeasuredButtonWidth(containerRef, ready);

  useRenderGisButton({
    active: ready && scriptReady,
    hostRef: buttonHostRef,
    clientId: activeClientId,
    flowId,
    disabledRef: refs.disabledRef,
    onCredentialRef: refs.onCredentialRef,
    theme: isDark ? 'filled_black' : 'outline',
    locale: lang,
    text: MODE_TO_GIS_TEXT[mode] || MODE_TO_GIS_TEXT.signin,
    width,
  });

  return { containerRef, buttonHostRef, visible: ready && !loadFailed, scriptReady };
};
