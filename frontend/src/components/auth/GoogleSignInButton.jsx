/**
 * @file Reusable Google Identity Services button component with automatic provider gating,
 * dark/light theme synchronization, EN/AR locale copy, and responsive width clamping.
 */
import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useGoogleSignInButton } from './useGoogleSignInButton';

const EmailDivider = ({ label }) => (
  <div className="relative my-5 flex items-center" role="separator">
    <div className="flex-1 border-t border-mountain" />
    <span className="px-3 text-xs font-medium text-ink-muted">{label}</span>
    <div className="flex-1 border-t border-mountain" />
  </div>
);

const GoogleButtonSlot = ({ scriptReady, buttonHostRef }) => {
  if (!scriptReady) {
    return (
      <div className="h-[40px] w-full max-w-[400px] animate-pulse rounded-sm border border-mountain bg-recessed" />
    );
  }
  return <div ref={buttonHostRef} className="flex w-full min-w-0 max-w-full justify-center overflow-hidden" />;
};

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
  const { containerRef, buttonHostRef, visible, scriptReady } = useGoogleSignInButton({
    mode,
    disabled,
    isDark,
    lang,
    loadErrorText: t('auth.googleLoadError'),
    onCredential,
    onError,
    onAvailabilityChange,
  });

  if (!visible) return null;

  const busy = !scriptReady || disabled;
  const disabledClass = disabled ? 'pointer-events-none opacity-60' : '';

  return (
    <div ref={containerRef} className="w-full min-w-0 max-w-full overflow-hidden">
      <div
        inert={disabled}
        aria-busy={busy}
        aria-disabled={disabled}
        className={`flex min-h-[44px] w-full min-w-0 max-w-full items-center justify-center overflow-hidden transition-opacity ${disabledClass}`}
      >
        <GoogleButtonSlot scriptReady={scriptReady} buttonHostRef={buttonHostRef} />
      </div>
      {showDivider && <EmailDivider label={t('auth.orContinueWithEmail')} />}
    </div>
  );
};
