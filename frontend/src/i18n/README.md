# Internationalization (i18n)

## Overview
Bilingual English (`en`) and Arabic (`ar`) translation dictionaries, pluralization formatters, and backend error-message translation helpers under `frontend/src/i18n`.

## Interface
- `[translations.js:TRANSLATIONS]`: Exported dictionary object containing `'en'` and `'ar'` UI translation maps covering `nav.*`, `role.*`, `footer.*`, `common.*`, `form.errorSummaryTitle`, `notFound.*`, `home.*`, `preview.*`, `about.*`, `contact.*`, `auth.*`, `pw.*`, `login.*`, `register.*`, `forgot.*`, `reset.*`, `courses.*`, `createCourse.*`, `courseStatus.*`, `player.*`, `profile.*`, `admin.*`, `modal.*`, `media.*`, `progress.*`, `quiz.*`, `assignment.*`, `submission.*`, `grading.*`, `instructor.*`, and `gradebook.*` keys with 100% EN/AR parity.
- `[translations.js:COUNT_FORMS]` & `[translations.js:formatPluralCount]`: Exported pluralization dictionary and formatter `(count, noun, lang)` formatting localized singular and plural counts for `'course'`, `'module'`, `'lesson'`, `'quiz'`, `'question'`, `'attempt'`, `'point'`, `'minute'`, `'assignment'`, and `'student'`.
- `[translations.js:translateServerError]`: Exported function `(message, lang, fallbackKey)` mapping backend error messages (including instructor role/scope/dashboard, pending-submission, gradebook/CSV export, and direct S3 upload/validation messages), dynamic `maxPoints`/`score` range and upload size-limit (`video`/`document`/`image`) strings, and `'Network error:'` prefixes to Arabic via `SERVER_MESSAGE_AR` and `translateDynamicServerMessage` (`translateUploadSizeLimit`), or resolving fallback keys from `TRANSLATIONS`.

## Invariants
- `[translations.js:formatPluralCount]`: Uses `[translations.js:COUNT_FORMS]` (`'course'`, `'module'`, `'lesson'`, `'quiz'`, `'question'`, `'attempt'`, `'point'`, `'minute'`, `'assignment'`, `'student'`), falls back to `COUNT_FORMS[noun]?.en` when `COUNT_FORMS[noun]?.[lang]` is undefined, returns `String(count)` when `noun` is unknown, applies Arabic count rules (`0` -> `zero`, `1` -> `one`, `2` -> `two`, `3 <= count <= 10` -> `few`, else `many`) when `lang === 'ar'` and English rules (`0` -> `zero`, `1` -> `one`, else `many`) when `lang !== 'ar'`, and substitutes `'{{n}}'` with `String(count)`.
- `[translations.js:translateServerError]`: Returns `TRANSLATIONS[lang]?.[fallbackKey] || ''` when `message` is falsy and `fallbackKey` is truthy (otherwise `''`); when `lang === 'ar'`, returns exact matches from `[translations.js:SERVER_MESSAGE_AR]`, dynamic matches from `translateDynamicServerMessage`, or a fixed Arabic connection error message when `message.startsWith('Network error:')`; otherwise returns `message` unchanged.

## Side Effects
- `["None"]` (pure constants and formatting/lookup functions; no DOM, storage, or network side effects).

## Verification
- Run: `npm test && npm run lint && npm run build` (from `frontend/`)
