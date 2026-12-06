# Internationalization (i18n)

## Overview
Bilingual English (`en`) and Arabic (`ar`) translation dictionaries, pluralization formatters, and backend error-message translation helpers under `frontend/src/i18n`.

## Interface
- `[translations.js:TRANSLATIONS]`: Exported dictionary object containing `'en'` and `'ar'` UI translation maps covering `nav.*` (including `nav.themeDarkAria`, `nav.themeLightAria`, `nav.breadcrumbAria`, `nav.switchToArabic`, `nav.switchToEnglish`, `nav.switchAria`), `role.*`, `footer.*`, `common.*`, `form.errorSummaryTitle`, `notFound.*`, `home.*`, `preview.*`, `about.*`, `contact.*`, `auth.*`, `pw.*`, `login.*`, `register.*`, `forgot.*`, `reset.*`, `courses.*`, `createCourse.*`, `courseStatus.*`, `player.*`, `profile.*`, `admin.*`, `modal.*`, and `media.*` keys with 100% EN/AR parity.
- `[translations.js:formatPluralCount]`: Exported function `(count, noun, lang)` formatting localized singular and plural counts for `'course'`, `'module'`, and `'lesson'`.
- `[translations.js:translateServerError]`: Exported function `(message, lang, fallbackKey)` mapping backend error messages and `'Network error:'` prefixes to Arabic via `SERVER_MESSAGE_AR` or resolving fallback keys from `TRANSLATIONS`.

## Invariants
- `[translations.js:formatPluralCount]`: Uses internal `[translations.js:COUNT_FORMS]` (`'course'`, `'module'`, `'lesson'`), falls back to `COUNT_FORMS[noun]?.en` when `COUNT_FORMS[noun]?.[lang]` is undefined, returns `String(count)` when `noun` is unknown, applies Arabic count rules (`0` -> `zero`, `1` -> `one`, `2` -> `two`, `3 <= count <= 10` -> `few`, else `many`) when `lang === 'ar'` and English rules (`0` -> `zero`, `1` -> `one`, else `many`) when `lang !== 'ar'`, and substitutes `'{{n}}'` with `String(count)`.
- `[translations.js:translateServerError]`: Returns `TRANSLATIONS[lang]?.[fallbackKey] || ''` when `message` is falsy and `fallbackKey` is truthy (otherwise `''`); when `lang === 'ar'`, returns exact matches from `[translations.js:SERVER_MESSAGE_AR]` or a fixed Arabic connection error message when `message.startsWith('Network error:')`; otherwise returns `message` unchanged.

## Side Effects
- `["None"]` (pure constants and formatting/lookup functions; no DOM, storage, or network side effects).

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
