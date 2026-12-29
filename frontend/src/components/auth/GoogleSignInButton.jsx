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

  const [provider, setProvider] = useState({ enabled: false, clientId: null });
  const [scriptReady, setScriptReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [measuredWidth, setMeasuredWidth] = useState(320);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    onAvailabilityRef.current = onAvailabilityChange;
    disabledRef.current = disabled;
  });

  useEffect(() => () => unregisterGoogleFlow(flowId), [flowId]);

  useEffect(() => {
    let active = true;
    authAPI.getProviders().then((res) => {
      if (!active) return;
      const google = res?.google || { enabled: false, clientId: null };
      setProvider(google);
      onAvailabilityRef.current?.(Boolean(google.enabled && google.clientId));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!provider.enabled || !provider.clientId) return undefined;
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
        onErrorRef.current?.(t('auth.googleLoadError'));
      });
    return () => {
      active = false;
    };
  }, [provider.enabled, provider.clientId, t]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || !provider.enabled) return undefined;

    const updateWidth = (nextWidth) => {
      const clamped = clampGoogleButtonWidth(nextWidth);
      setMeasuredWidth((prev) => (prev === clamped ? prev : clamped));
    };

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect?.width;
      if (entryWidth) updateWidth(entryWidth);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [provider.enabled]);

  useEffect(() => {
    if (!scriptReady || !provider.enabled || !provider.clientId || !buttonHostRef.current) {
      return;
    }
    renderGoogleButton(buttonHostRef.current, {
      clientId: provider.clientId,
      flowId,
      onCredential: (credential) => {
        if (disabledRef.current) return;
        onCredentialRef.current?.(credential);
      },
      theme: isDark ? 'filled_black' : 'outline',
      locale: lang,
      text: MODE_TO_GIS_TEXT[mode] || MODE_TO_GIS_TEXT.signin,
      width: measuredWidth,
    });
  }, [scriptReady, provider.enabled, provider.clientId, flowId, isDark, lang, mode, measuredWidth]);

  if (!provider.enabled || !provider.clientId || loadFailed) {
    return null;
  }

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
