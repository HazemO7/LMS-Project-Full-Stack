/**
 * @file Provider discovery and on-demand Google Identity Services script readiness hooks.
 */
import { useEffect, useState } from 'react';
import { authAPI } from '../../services/api';
import { loadGoogleIdentityScript } from '../../services/googleIdentity';

const DISABLED_PROVIDER = { enabled: false, clientId: null };

const isProviderReady = (provider) =>
  Boolean(provider?.enabled) && Boolean(provider?.clientId);

const useGoogleProvider = (onAvailabilityRef) => {
  const [provider, setProvider] = useState(DISABLED_PROVIDER);

  useEffect(() => {
    let active = true;
    const handleResolved = (res) => {
      if (!active) return;
      const google = res?.google || DISABLED_PROVIDER;
      setProvider(google);
      onAvailabilityRef.current?.(isProviderReady(google));
    };
    authAPI.getProviders().then(handleResolved);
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
    const handleReady = () => {
      if (!active) return;
      setScriptReady(true);
      setLoadFailed(false);
    };
    const handleFailure = () => {
      if (!active) return;
      setLoadFailed(true);
      onErrorRef.current?.(loadErrorText);
    };
    loadGoogleIdentityScript().then(handleReady).catch(handleFailure);
    return () => {
      active = false;
    };
  }, [clientId, onErrorRef, loadErrorText]);

  return { scriptReady, loadFailed };
};

/**
 * Resolves backend provider configuration and lazily loads the GIS script when enabled.
 * @param {object} options - Readiness hook options.
 * @param {object} options.onAvailabilityRef - Ref to optional availability callback.
 * @param {object} options.onErrorRef - Ref to optional error callback.
 * @param {string} options.loadErrorText - Localized script-load error text.
 * @returns {{ ready: boolean, activeClientId: string | null, scriptReady: boolean, loadFailed: boolean }}
 */
export const useGoogleSdkReady = ({ onAvailabilityRef, onErrorRef, loadErrorText }) => {
  const provider = useGoogleProvider(onAvailabilityRef);
  const ready = isProviderReady(provider);
  const activeClientId = ready ? provider.clientId : null;
  const { scriptReady, loadFailed } = useGoogleScript(activeClientId, onErrorRef, loadErrorText);
  return { ready, activeClientId, scriptReady, loadFailed };
};
