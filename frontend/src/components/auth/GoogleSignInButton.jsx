/**
 * @file Reusable Google Identity Services button component with automatic provider gating,
 * dark/light theme synchronization, EN/AR locale copy, and responsive width clamping.
 */
import React, { useEffect, useRef, useState } from 'react';
import { authAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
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

const useRenderGisButton = ({
  active,
  hostRef,
  clientId,
  flowId,
  disabledRef,
  onCredentialRef,
  theme,
  locale,
  text,
  width,
}) => {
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

const EmailDivider = ({ label }) => (
  <div className="relative my-5 flex items-center" role="separator">
    <div className="flex-1 border-t border-mountain" />
    <span className="px-3 text-xs font-medium text-ink-muted">{label}</span>
    <div className="flex-1 border-t border-mountain" />
  </div>
);

/**
 * Renders the official "Sign in with Google" button when enabled by `/api/auth/providers`.
 * Returns `null` when Google Sign-In is disabled or unconfigured.
 *
 * @param {object} props - Component props.
 * @param {'signin' | 'signup' | 'link'} [props.mode='signin'] - Button label mode.
 * @param {boolean} [props.showDivider=false] - Displays an "or continue with email" divider below.
 * @param {boolean} [props.disabled=false] - Visually disables clicks during active requests or lockout.
 * @param {(credential: string) => void} props.onCredential - Called with the signed Google ID token.
 * @param {(message: string) => void} [props.onError] - Called when GIS script fails to load.
 * @param {(available: boolean) => void} [props.onAvailabilityChange] - Notifies parent when provider status resolves.
 * @returns {React.ReactElement | null}
 */
export const GoogleSignInButton = ({
  mode = 'signin',
  showDivider = false,
  disabled = false,
  onCredential,
  onError,
  onAvailabilityChange,
}) => {
  const { lang, t } = useLanguage();
  const { isDark } = useTheme();
  const containerRef = useRef(null);
  const buttonHostRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const onAvailabilityRef = useRef(onAvailabilityChange);
  const disabledRef = useRef(disabled);
  const [flowId] = useState(() => createGoogleFlowId(mode));

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    onAvailabilityRef.current = onAvailabilityChange;
    disabledRef.current = disabled;
  });

  useEffect(() => () => unregisterGoogleFlow(flowId), [flowId]);

  const provider = useGoogleProvider(onAvailabilityRef);
  const ready = isProviderReady(provider);
  const activeClientId = ready ? provider.clientId : null;
  const { scriptReady, loadFailed } = useGoogleScript(
    activeClientId,
    onErrorRef,
    t('auth.googleLoadError')
  );
  const measuredWidth = useMeasuredButtonWidth(containerRef, ready);

  useRenderGisButton({
    active: ready && scriptReady,
    hostRef: buttonHostRef,
    clientId: activeClientId,
    flowId,
    disabledRef,
    onCredentialRef,
    theme: isDark ? 'filled_black' : 'outline',
    locale: lang,
    text: MODE_TO_GIS_TEXT[mode] || MODE_TO_GIS_TEXT.signin,
    width: measuredWidth,
  });

  if (!ready || loadFailed) return null;

  return (
    <div ref={containerRef} className="w-full">
      <div
        inert={disabled}
        aria-busy={!scriptReady || disabled}
        aria-disabled={disabled}
        className={`flex min-h-[44px] w-full items-center justify-center transition-opacity ${
          disabled ? 'pointer-events-none opacity-60' : ''
        }`}
      >
        {!scriptReady ? (
          <div className="h-[40px] w-full max-w-[400px] animate-pulse rounded-sm border border-mountain bg-recessed" />
        ) : (
          <div ref={buttonHostRef} className="flex w-full justify-center" />
        )}
      </div>
      {showDivider && <EmailDivider label={t('auth.orContinueWithEmail')} />}
    </div>
  );
};
