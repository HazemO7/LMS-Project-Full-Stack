# Frontend (React + Vite)

## Overview
React 19 + Vite 8 + Tailwind CSS (`@tailwindcss/vite`) single-page client package for **Foundry LMS**. Documents local build, lint, container, reverse-proxy, and environment configuration contracts while rolling up the application source tree (`src/`).

## Interface
- `[eslint.config.js:default]`: Exports the ESLint flat configuration array created via `defineConfig([...])`.
- `[vite.config.js:default]`: Exports the Vite configuration object created via `defineConfig({...})`.
- `[Dockerfile]`: Multi-stage build (`node:22-alpine` build stage with `ARG VITE_API_URL=/api` -> `nginx:alpine` runtime serving `/usr/share/nginx/html` on port `80`).
- `[nginx.conf]`: Production Nginx config serving the SPA (`try_files`) and reverse-proxying `/api/` to `http://backend:8000` via Docker DNS (`127.0.0.11`).
- `[.env.example]`: Documents the optional build-time `VITE_API_URL` override (commented out by default to preserve same-origin `/api` proxying).
- `[index.html]` & `[public/theme-init.js]`: Loads the externalized anti-FOUC theme/RTL initialization script (`<script src="/theme-init.js"></script>`) so strict `script-src 'self'` CSP works without `'unsafe-inline'`.
- [src](./src/README.md): React 19 entry point (`main.jsx`, `App.jsx`), router shell, and 7 application subpackages (`components`, `context`, `hooks`, `i18n`, `pages`, `services`, `utils`).

## Invariants
- `[eslint.config.js:globalIgnores]`: Globally ignores the `dist` directory via `globalIgnores(['dist'])`.
- `[eslint.config.js:files]`: Scopes ESLint rules to `**/*.{js,jsx}` files.
- `[eslint.config.js:extends]`: Extends `js.configs.recommended`, `reactHooks.configs.flat.recommended`, and `reactRefresh.configs.vite`.
- `[eslint.config.js:languageOptions]`: Sets `ecmaVersion: 2020`, `globals: globals.browser`, and `parserOptions` (`ecmaVersion: 'latest'`, `ecmaFeatures: { jsx: true }`, `sourceType: 'module'`).
- `[eslint.config.js:rules]`: Enforces `'no-unused-vars'` at `'error'` severity with `varsIgnorePattern: '^[A-Z_]'`.
- `[vite.config.js:plugins]`: Registers `[react(), tailwindcss()]` from `@vitejs/plugin-react` and `@tailwindcss/vite`.
- `[vite.config.js:server.proxy]`: Proxies `'/api'` requests to `'http://localhost:8000'` with `changeOrigin: true` so local Vite dev runs same-origin with `/api/files` cookies and PDF embeds.
- `[nginx.conf]`: Sets `client_max_body_size 2055m`, `proxy_request_buffering off`, `proxy_buffering off`, `proxy_http_version 1.1`, `300s` read/send/body timeouts, `Host` + `X-Real-IP` + `X-Forwarded-For` + `X-Forwarded-Proto` forwarding, and SPA fallback `try_files $uri $uri/ /index.html`.
- `[Dockerfile]`: Uses `npm install` + `npm run build` with default `ARG VITE_API_URL=/api` before copying `dist/` and `nginx.conf` into `nginx:alpine`.

## Side Effects
- Build/container packaging produces static assets in `dist/` and serves HTTP traffic on port `80` in Docker (runtime browser side effects are isolated under `./src/README.md`).

## Verification
- Run: `npm run lint` (inside `frontend/`, executes `eslint .`)
- Run: `npm test` (inside `frontend/`, executes `node --test` unit suites across `services`, `i18n`, and `routes`)
- Run: `npm run build` (inside `frontend/`, executes `vite build`)
- Run EN/AR i18n parity check (inside `frontend/`, matching `.github/workflows/ci.yml`): `node --input-type=module -e "import { TRANSLATIONS } from './src/i18n/translations.js'; const en = Object.keys(TRANSLATIONS.en).sort(); const ar = Object.keys(TRANSLATIONS.ar).sort(); const missingInAr = en.filter((k) => !ar.includes(k)); const missingInEn = ar.filter((k) => !en.includes(k)); if (missingInAr.length || missingInEn.length) { console.error({ missingInAr, missingInEn }); process.exit(1); } console.log('i18n parity OK:', en.length, 'keys');"`
