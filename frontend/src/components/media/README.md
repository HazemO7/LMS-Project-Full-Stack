# Media Components

## Overview
Protected media playback, inline document preview, image gallery lightbox, XHR progress uploader, lesson resource authoring controls, and XSS-safe Markdown rendering components under `frontend/src/components/media`.

## Interface
- `[mediaFormatters.js:getAssetId]`: Exported helper `(asset)` returning string ID from populated `FileAsset` objects or string IDs (`''` when absent).
- `[mediaFormatters.js:formatFileSize]`: Exported helper `(bytes)` formatting byte counts into `B`/`KB`/`MB`/`GB`.
- `[mediaFormatters.js:sanitizeMarkdownUrl]`: Exported URL sanitizer `(rawUrl)` stripping ASCII control characters and allowing only `http:`, `https:`, `mailto:`, and `/api/files/<24hex>(?download=1)?`.
- `[mediaFormatters.js:isSafeExternalUrl]`: Exported helper `(rawUrl)` returning `true` only for `http:`/`https:` URLs.
- `[mediaFormatters.js:getCourseStatusMeta]`: Exported helper `(status)` returning `{ key, badgeClass }` for `'draft'`, `'published'`, and `'archived'`.
- `[lessonFormHelpers.js:EMPTY_LESSON_FORM]`, `[lessonFormHelpers.js:createExternalLinkRow]`, `[lessonFormHelpers.js:normalizeExternalLinks]`, `[lessonFormHelpers.js:validateLessonResources]`, `[lessonFormHelpers.js:buildLessonMediaPayload]`, `[lessonFormHelpers.js:buildLessonForm]`, `[lessonFormHelpers.js:cleanupUnattachedPending]`, `[lessonFormHelpers.js:trackPendingAsset]`, `[lessonFormHelpers.js:validateBeforeSubmit]`, & `[lessonFormHelpers.js:submitLessonUpdate]`: Exported helpers managing lesson form initialization, link rows, validation, API payload building, and unattached pending-file cleanup.
- `[fileUploaderActions.js]`: Pure upload batching, cancellation, pending-asset removal, and drop-zone/thumbnail helpers (`performBatchUpload`, `performAssetRemoval`, `abortActiveUpload`, `notifyUploadingState`, `normalizeExistingFiles`, `isPreviewableImage`, `getDropZoneBorderClass`, `triggerFilePicker`).
- `[useFileUploader.js:useFileUploader]`: Exported hook composing ref lifecycle, batch upload, and asset removal state via `fileUploaderActions.js` for `FileUploader`.
- `[VideoPlayer.jsx:VideoPlayer]`: Exported React component accepting `{ file, courseId, title, sessionReady, mediaError, refreshNow }`.
- `[PdfViewerCard.jsx:PdfViewerCard]`: Exported React component accepting `{ file, sessionReady, mediaError, defaultExpanded = true }`.
- `[ImageLightboxGallery.jsx:ImageLightboxGallery]`: Exported React component accepting `{ images = [], sessionReady, mediaError }`.
- `[FileUploader.jsx:FileUploader]`: Exported React component accepting `{ courseId, accept, label, helperText, multiple = false, existingFiles = [], onUploaded, onRemove, onUploadingChange, disabled = false }`.
- `[MarkdownRenderer.jsx:MarkdownRenderer]`: Exported React component accepting `{ content, className = '' }`.
- `[LessonAttachmentsSection.jsx:LessonAttachmentsSection]`: Exported React component accepting `{ attachments = [], externalLinks = [], sessionReady, mediaError }`.
- `[LessonResourcesEditor.jsx:MarkdownNotesField]`: Exported accessible Write/Preview Markdown editor tabpanel component accepting `{ id, value, onChange, notesTab, onTabChange, disabled, t }`.
- `[LessonResourcesEditor.jsx:LessonResourcesEditor]`: Exported React component accepting `{ courseId, videoSourceType, videoUrl, videoFile, attachments, externalLinks, onFieldChange, onTrackPending, onUploadingChange, disabled, t }`.

## Invariants
- `[VideoPlayer.jsx:VideoPlayer]`, `[PdfViewerCard.jsx:PdfViewerCard]`, & `[ImageLightboxGallery.jsx:ImageLightboxGallery]`: Gate `<video src>`, `<iframe src>`, and protected `<img src>` elements strictly on `sessionReady === true`; `VideoPlayer` performs at most one reactive recovery per `${fileId}:${courseId}` epoch via `refreshNow()`, verifies `videoRef.current === videoEl && activeEpochRef.current === epochKey` after refresh before reloading, tracks `{ node, listener }` in `pendingListenerRef` for exact `detachPendingListener` cleanup, restores `{ currentTime, playbackRate, wasPaused }` on the same `<video>` DOM node (and awaits `refreshNow()` before clearing `failedEpoch` on manual retry); `PdfViewerCard` omits `sandbox` on `<iframe>` so Chromium PDFium renders inline, and `LessonAttachmentsSection` sets `defaultExpanded={idx === 0}` so only the first PDF auto-expands; `ImageLightboxGallery` keeps the thumbnail `<button>` opener mounted around `ImageErrorFallback`, traps keyboard focus inside `LightboxDialog`, and restores connected opener focus and body overflow on close.
- `[MarkdownRenderer.jsx:MarkdownRenderer]`: Uses `react-markdown` + `remark-gfm` strictly without `rehype-raw`, applies `dir="auto"` on the container, passes `urlTransform={sanitizeMarkdownUrl}`, preserves `<ol start>`, renders rejected links as `<span>` (never `<a href="">`), sets `target="_blank" rel="noopener noreferrer"` on valid links, and scopes dark `<pre>` child `<code>` styles via `[&_code]:*` so both tagged and untagged fenced code blocks render cleanly alongside GFM `hr`/`strong`/`del`/task-list checkboxes.
- `[FileUploader.jsx:FileUploader]` & `[useFileUploader.js:useFileUploader]`: Initializes `useMediaSession(courseId || null)` for `pending` image previews, exposes ARIA `progressbar` semantics plus an `AbortController` cancel button (`err.code === 'ABORTED'`), reports active upload state via `onUploadingChange` (clearing on unmount), suppresses parent callbacks after unmount via `mountedRef` (best-effort deleting any already-uploaded pending file on unmount), and calls `filesAPI.deleteFile` only when `asset.status === 'pending'` (ignoring `404`), leaving attached assets for save-time deletion.
- `[LessonResourcesEditor.jsx:MarkdownNotesField]` & `[LessonResourcesEditor.jsx:LessonResourcesEditor]`: `MarkdownNotesField` implements WAI-ARIA `tablist` roving `tabIndex` and `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard switching; `LessonResourcesEditor` applies attachment and external-link mutations via functional updaters passed to `onFieldChange` so multi-file upload loops and concurrent removals never overwrite newer parent state.

## Side Effects
- `[VideoPlayer.jsx:VideoPlayer]`: Registers/cleans up `'loadedmetadata'` listeners and calls `videoEl.load()` / `videoEl.play()` on single-retry recovery.
- `[ImageLightboxGallery.jsx:LightboxDialog]`: Locks `document.body.style.overflow`, saves/restores active focus, and attaches/removes `window` `'keydown'` listeners (`Escape`, `Tab`, `ArrowLeft`, `ArrowRight`) while lightbox is open.
- `[FileUploader.jsx:FileUploader]`: Uploads files via `filesAPI.upload(...)` (`XMLHttpRequest` with `AbortController` cleanup on cancel/unmount) and deletes pending files via `filesAPI.deleteFile(...)`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
