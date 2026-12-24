/**
 * @file Application entry point mounting the root React tree into `#root`.
 * Wraps `<App />` in `React.StrictMode` for development checks and loads global styles.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

const PRELOAD_RELOAD_KEY = 'foundry_preload_reload_at';
const PRELOAD_RELOAD_COOLDOWN_MS = 30_000;

const shouldReloadAfterPreloadError = () => {
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) || 0);
    if (now - last < PRELOAD_RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
};

window.addEventListener('vite:preloadError', (event) => {
  if (!shouldReloadAfterPreloadError()) return;
  event.preventDefault();
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
