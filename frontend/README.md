# Frontend (React + Vite)

## Overview
React 19 + Vite 8 + Tailwind CSS (`@tailwindcss/vite`) single-page client package for the LMS platform. Preserves the Vite React + ESLint setup while documenting build/lint configuration contracts and rolling up the application source tree (`src/`).

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

### React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

### Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Interface
- `[eslint.config.js:default]`: Exports the ESLint flat configuration array created via `defineConfig([...])`.
- `[vite.config.js:default]`: Exports the Vite configuration object created via `defineConfig({...})`.
- [src](./src/README.md): React 19 entry point (`main.jsx`, `App.jsx`), router shell, and 7 application subpackages (`components`, `context`, `hooks`, `i18n`, `pages`, `services`, `utils`).

## Invariants
- `[eslint.config.js:globalIgnores]`: Globally ignores the `dist` directory via `globalIgnores(['dist'])`.
- `[eslint.config.js:files]`: Scopes ESLint rules to `**/*.{js,jsx}` files.
- `[eslint.config.js:extends]`: Extends `js.configs.recommended`, `reactHooks.configs.flat.recommended`, and `reactRefresh.configs.vite`.
- `[eslint.config.js:languageOptions]`: Sets `ecmaVersion: 2020`, `globals: globals.browser`, and `parserOptions` (`ecmaVersion: 'latest'`, `ecmaFeatures: { jsx: true }`, `sourceType: 'module'`).
- `[eslint.config.js:rules]`: Enforces `'no-unused-vars'` at `'error'` severity with `varsIgnorePattern: '^[A-Z_]'`.
- `[vite.config.js:plugins]`: Registers `[react(), tailwindcss()]` from `@vitejs/plugin-react` and `@tailwindcss/vite`.
- `[vite.config.js:server.proxy]`: Proxies `'/api'` requests to `'http://localhost:8000'` with `changeOrigin: true` so local Vite dev runs same-origin with `/api/files` cookies and PDF embeds.

## Side Effects
- None (build and lint configuration modules only; runtime browser side effects are isolated under `./src/README.md`).

## Verification
- Run: `npm run lint` (inside `frontend/`, executes `eslint .`)
- Run: `npm run build` (inside `frontend/`, executes `vite build`)
