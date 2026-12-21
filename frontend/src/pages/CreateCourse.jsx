/**
 * @file Course creation page for route `/course/new`.
 * Protected for `super_admin`, `admin`, and `instructor` roles; supports optional cover image upload.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowLeft, BookBookmark, Image as ImageIcon, Plus, Trash } from '@phosphor-icons/react';
import { coursesAPI, filesAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Breadcrumb } from '../components/ui/Breadcrumb';
import { FormErrorSummary } from '../components/ui/FormErrorSummary';

/**
 * Builds Tailwind classes for course form inputs based on validation error state.
 * @param {boolean} hasError - Whether the field failed validation.
 * @param {string} [extraClass=''] - Optional extra utility classes.
 * @returns {string} Combined class string.
 */
const getCourseInputClass = (hasError, extraClass = '') => {
  const stateClass = hasError
    ? 'border-[#DC2626] bg-[#FEF2F2]/30 focus:border-[#DC2626] focus:ring-[#DC2626]/20'
    : 'border-[#99F6E4] bg-[#F0FDFA]/40 focus:border-[#0D9488] focus:bg-white focus:ring-[#0D9488]/20';
  return `w-full rounded-lg border px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] placeholder:text-[#4A6F70]/75 focus:outline-none focus:ring-2 ${extraClass} ${stateClass}`;
};

/**
 * Renders breadcrumbs and a back link to the courses catalog.
 * @param {Object} props
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Top navigation bar.
 */
const CreateCourseTopBar = ({ t }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <Breadcrumb
      ariaLabel={t('nav.breadcrumbAria')}
      items={[
        { label: t('nav.home'), to: '/' },
        { label: t('nav.courses'), to: '/courses' },
        { label: t('createCourse.title') },
      ]}
    />
    <Link
      to="/courses"
      className="inline-flex items-center gap-1.5 py-1.5 text-xs font-medium text-[#0F766E] hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
    >
      <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
      {t('createCourse.back')}
    </Link>
  </div>
);

/**
 * Renders the icon, heading, and subtitle for the course creation card.
 * @param {Object} props
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Card header.
 */
const CreateCourseCardHeader = ({ t }) => (
  <div className="flex items-start gap-3.5 border-b border-[#CCFBF1] pb-6">
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
      <BookBookmark size={22} weight="duotone" aria-hidden="true" />
    </div>
    <div>
      <h1 className="font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        {t('createCourse.title')}
      </h1>
      <p className="mt-1 text-sm text-[#335C5D]">{t('createCourse.subtitle')}</p>
    </div>
  </div>
);

/**
 * Wraps a labeled course form input with optional accessible error text.
 * @param {Object} props
 * @param {string} props.id - Associated input element id.
 * @param {string} props.errorId - Error element id referenced by `aria-describedby`.
 * @param {string} props.label - Field label text.
 * @param {Object} [props.error] - React Hook Form field error.
 * @param {React.ReactNode} props.children - Form control node.
 * @returns {JSX.Element} Field wrapper.
 */
const CourseFormField = ({ id, errorId, label, error, children }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
      {label}
    </label>
    {children}
    {error && (
      <p id={errorId} className="mt-1.5 text-xs font-medium text-[#DC2626]">
        {error.message}
      </p>
    )}
  </div>
);

/**
 * Displays the selected cover image preview with a remove button.
 * @param {Object} props
 * @param {string} props.previewUrl - Object URL for the selected image file.
 * @param {string} [props.fileName] - Original image filename.
 * @param {boolean} props.loading - Disables removal while submitting.
 * @param {Function} props.onRemove - Clears the selected file.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Cover preview card.
 */
const CoverPreviewCard = ({ previewUrl, fileName, loading, onRemove, t }) => (
  <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-[#F0FDFA]">
    <img
      src={previewUrl}
      alt={fileName || t('createCourse.coverPreviewAlt')}
      className="h-44 w-full object-cover"
    />
    <div className="flex items-center justify-between gap-2 border-t border-[#CCFBF1] px-3 py-2">
      <span className="truncate text-xs font-medium text-[#0D2E2F]">
        <bdi>{fileName}</bdi>
      </span>
      <button
        type="button"
        disabled={loading}
        onClick={onRemove}
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50"
      >
        <Trash size={14} aria-hidden="true" />
        {t('createCourse.removeCover')}
      </button>
    </div>
  </div>
);

/**
 * Renders the dashed cover upload trigger wrapping a visually hidden file input.
 * @param {Object} props
 * @returns {JSX.Element} Cover image drop zone.
 */
const CoverDropZone = ({ inputId, inputRef, chooseBtnRef, loading, onSelectFile, t }) => (
  <div className="rounded-xl border-2 border-dashed border-[#99F6E4] bg-[#F0FDFA]/40 p-4 text-center">
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      disabled={loading}
      onChange={(e) => onSelectFile(e.target.files?.[0] || null)}
      className="sr-only"
    />
    <ImageIcon size={24} weight="duotone" aria-hidden="true" className="mx-auto text-[#0F766E]" />
    <p className="mt-1 text-xs text-[#335C5D]">{t('createCourse.coverHint')}</p>
    <button
      ref={chooseBtnRef}
      type="button"
      disabled={loading}
      onClick={() => inputRef.current?.click()}
      className="mt-2.5 inline-flex min-h-[40px] items-center rounded-lg border border-[#99F6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60"
    >
      {t('createCourse.chooseCover')}
    </button>
  </div>
);

/**
 * Renders an accessible progress bar for the cover image upload.
 * @param {Object} props
 * @param {string} props.fileName - Name of the file being uploaded.
 * @param {number} props.progress - Upload percentage (0-100).
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Upload progress indicator.
 */
const CoverUploadProgress = ({ fileName, progress, t }) => (
  <div className="mt-2.5 space-y-1.5" aria-live="polite">
    <div className="flex items-center justify-between text-xs font-medium text-[#0F766E]">
      <span>{t('media.uploadingPct', { pct: progress })}</span>
    </div>
    <div
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={t('media.uploadProgressAria', { name: fileName })}
      className="h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]"
    >
      <div
        className="h-full rounded-full bg-[#0D9488] transition-all duration-150"
        style={{ width: `${progress}%` }}
      />
    </div>
  </div>
);

/**
 * Coordinates cover image selection, preview display, upload progress, and focus restoration.
 * @param {Object} props
 * @returns {JSX.Element} Cover image picker field.
 */
const CoverImagePicker = ({
  coverFile,
  previewUrl,
  loading,
  coverProgress,
  onSelectFile,
  onClearFile,
  t,
}) => {
  const inputId = useId();
  const inputRef = useRef(null);
  const chooseBtnRef = useRef(null);
  const restoreFocusRef = useRef(false);

  // Restore keyboard focus to the choose button after removing a preview unmounts the remove button.
  useEffect(() => {
    if (previewUrl || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    chooseBtnRef.current?.focus();
  }, [previewUrl]);

  const handleRemove = () => {
    if (inputRef.current) inputRef.current.value = '';
    restoreFocusRef.current = true;
    onClearFile();
  };

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('createCourse.coverLabel')}{' '}
        <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
      </label>

      {previewUrl ? (
        <CoverPreviewCard
          previewUrl={previewUrl}
          fileName={coverFile?.name}
          loading={loading}
          onRemove={handleRemove}
          t={t}
        />
      ) : (
        <CoverDropZone
          inputId={inputId}
          inputRef={inputRef}
          chooseBtnRef={chooseBtnRef}
          loading={loading}
          onSelectFile={onSelectFile}
          t={t}
        />
      )}

      {loading && coverFile && (
        <CoverUploadProgress fileName={coverFile.name} progress={coverProgress} t={t} />
      )}
    </div>
  );
};

/**
 * Validates that a trimmed course title is non-empty and at least 3 characters.
 * @param {string} value - Raw title input value.
 * @param {Function} t - Translation function.
 * @returns {true|string} `true` when valid, or a localized error message.
 */
const validateCourseTitle = (value, t) => {
  const trimmed = value.trim();
  if (!trimmed) return t('createCourse.titleRequired');
  if (trimmed.length < 3) return t('createCourse.titleMinLength');
  return true;
};

/**
 * Validates that a trimmed course description is non-empty and at least 10 characters.
 * @param {string} value - Raw description input value.
 * @param {Function} t - Translation function.
 * @returns {true|string} `true` when valid, or a localized error message.
 */
const validateCourseDescription = (value, t) => {
  const trimmed = value.trim();
  if (!trimmed) return t('createCourse.descRequired');
  if (trimmed.length < 10) return t('createCourse.descMinLength');
  return true;
};

/**
 * Resolves submit button copy from draft/published status and loading state.
 * @param {string} status - Selected course status (`'published'` or `'draft'`).
 * @param {boolean} loading - Whether submission is in progress.
 * @param {Function} t - Translation function.
 * @returns {string} Localized button label.
 */
const getSubmitButtonLabel = (status, loading, t) => {
  if (status === 'draft') {
    return loading ? t('createCourse.savingDraft') : t('createCourse.saveDraft');
  }
  return loading ? t('createCourse.submitting') : t('createCourse.submit');
};

/**
 * Renders the course creation form fields, cover picker, and action buttons.
 * @param {Object} props
 * @returns {JSX.Element} Create course form.
 */
const CreateCourseForm = ({
  register,
  errors,
  loading,
  selectedStatus,
  coverState,
  onSubmit,
  t,
}) => (
  <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
    <CourseFormField
      id="course-title"
      errorId="course-title-error"
      label={t('createCourse.nameLabel')}
      error={errors.title}
    >
      <input
        id="course-title"
        type="text"
        dir="auto"
        required
        disabled={loading}
        aria-invalid={Boolean(errors.title)}
        aria-describedby={errors.title ? 'course-title-error' : undefined}
        placeholder={t('createCourse.namePlaceholder')}
        {...register('title', {
          required: t('createCourse.titleRequired'),
          validate: (value) => validateCourseTitle(value, t),
        })}
        className={getCourseInputClass(Boolean(errors.title), 'min-h-[44px]')}
      />
    </CourseFormField>

    <CourseFormField
      id="course-description"
      errorId="course-description-error"
      label={t('createCourse.descLabel')}
      error={errors.description}
    >
      <textarea
        id="course-description"
        rows={5}
        dir="auto"
        required
        disabled={loading}
        aria-invalid={Boolean(errors.description)}
        aria-describedby={errors.description ? 'course-description-error' : undefined}
        placeholder={t('createCourse.descPlaceholder')}
        {...register('description', {
          required: t('createCourse.descRequired'),
          validate: (value) => validateCourseDescription(value, t),
        })}
        className={getCourseInputClass(Boolean(errors.description))}
      />
    </CourseFormField>

    <CourseFormField
      id="course-status"
      errorId="course-status-error"
      label={t('createCourse.statusLabel')}
      error={errors.status}
    >
      <select
        id="course-status"
        disabled={loading}
        {...register('status')}
        className={getCourseInputClass(false, 'min-h-[44px]')}
      >
        <option value="published">{t('courseStatus.published')}</option>
        <option value="draft">{t('courseStatus.draft')}</option>
      </select>
    </CourseFormField>

    <CoverImagePicker
      coverFile={coverState.coverFile}
      previewUrl={coverState.previewUrl}
      loading={loading}
      coverProgress={coverState.coverProgress}
      onSelectFile={coverState.setCoverFile}
      onClearFile={() => coverState.setCoverFile(null)}
      t={t}
    />

    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#CCFBF1] pt-5">
      <Link
        to="/courses"
        className="inline-flex min-h-[44px] items-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2.5 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1]"
      >
        {t('common.cancel')}
      </Link>
      <button
        type="submit"
        disabled={loading}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] focus-visible:ring-offset-2 disabled:opacity-60"
      >
        <Plus size={16} weight="bold" aria-hidden="true" />
        {getSubmitButtonLabel(selectedStatus, loading, t)}
      </button>
    </div>
  </form>
);

/**
 * Uploads an optional cover image and attaches its file id as the course thumbnail.
 * @param {Object} params
 * @param {File|null} params.coverFile - Selected image file.
 * @param {string} params.courseId - Newly created course id.
 * @param {Function} params.onProgress - Upload progress callback.
 * @param {React.MutableRefObject<AbortController|null>} params.coverAbortRef - Active abort handle.
 * @param {React.MutableRefObject<boolean>} params.mountedRef - Component mount flag.
 * @returns {Promise<boolean>} `false` only if upload failed while still mounted.
 */
const uploadCourseCover = async ({ coverFile, courseId, onProgress, coverAbortRef, mountedRef }) => {
  if (!coverFile) return true;
  if (!courseId) return true;
  if (!mountedRef.current) return true;

  const controller = new AbortController();
  coverAbortRef.current = controller;
  try {
    const uploadRes = await filesAPI.upload(coverFile, courseId, onProgress, {
      signal: controller.signal,
    });
    if (!mountedRef.current) return true;
    const uploadedId = uploadRes.data?._id || uploadRes._id;
    if (uploadedId) {
      await coursesAPI.update(courseId, { thumbnail: uploadedId });
    }
    return true;
  } catch {
    // Treat aborts triggered by unmount as benign so no warning toast fires after navigation.
    return !mountedRef.current;
  } finally {
    if (coverAbortRef.current === controller) coverAbortRef.current = null;
  }
};

/**
 * Normalizes form fields into the payload expected by `coursesAPI.create`.
 * @param {{ title: string, description: string, status?: string }} data - Validated form values.
 * @returns {{ title: string, description: string, status: string }} Trimmed API payload.
 */
const buildCourseCreatePayload = (data) => ({
  title: data.title.trim(),
  description: data.description.trim(),
  status: data.status || 'published',
});

/**
 * Renders the Create Course page and orchestrates course creation plus optional cover upload.
 * @returns {JSX.Element} Create Course page layout.
 */
export const CreateCourse = () => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({
    shouldFocusError: false,
    defaultValues: { title: '', description: '', status: 'published' },
  });
  const selectedStatus = watch('status', 'published');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [coverFile, setCoverFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [coverProgress, setCoverProgress] = useState(0);
  const mountedRef = useRef(true);
  const coverAbortRef = useRef(null);

  // Track mount status and abort any in-flight cover upload on unmount to avoid leaked updates.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (coverAbortRef.current) {
        coverAbortRef.current.abort();
        coverAbortRef.current = null;
      }
    };
  }, []);

  // Create and revoke the local preview object URL whenever the chosen cover file changes.
  useEffect(() => {
    if (!coverFile) {
      setPreviewUrl('');
      return undefined;
    }
    const objectUrl = URL.createObjectURL(coverFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coverFile]);

  const attachCoverThumbnail = async (courseId) => {
    const ok = await uploadCourseCover({
      coverFile,
      courseId,
      onProgress: setCoverProgress,
      coverAbortRef,
      mountedRef,
    });
    if (!ok) addToast(t('createCourse.coverUploadFailedWarning'), 'warning');
  };

  // Two-step flow: create the course first so cover upload failure warns without discarding the course.
  const finalizeCourseCreate = async (data) => {
    const response = await coursesAPI.create(buildCourseCreatePayload(data));
    if (!mountedRef.current) return;
    const newCourseId = response.data?._id || response._id;
    await attachCoverThumbnail(newCourseId);
    if (!mountedRef.current) return;
    navigate(newCourseId ? `/course/${newCourseId}` : '/courses', { replace: true });
  };

  const onSubmit = async (data) => {
    setError('');
    setLoading(true);
    setCoverProgress(0);
    try {
      await finalizeCourseCreate(data);
    } catch (err) {
      if (mountedRef.current) setError(err.message || 'Failed to create course');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:py-12 lg:px-8">
      <CreateCourseTopBar t={t} />

      <div className="mt-4 overflow-hidden rounded-2xl border border-[#99F6E4] border-t-4 border-t-[#0F766E] bg-white shadow-xs">
        <div className="p-6 sm:p-8">
          <CreateCourseCardHeader t={t} />

          <div className="mt-6 space-y-4">
            {error && (
              <AlertBanner variant="error" onDismiss={() => setError('')}>
                {tServer(error)}
              </AlertBanner>
            )}

            <FormErrorSummary
              errors={errors}
              submitCount={submitCount}
              fieldMap={{
                title: 'course-title',
                description: 'course-description',
              }}
            />
          </div>

          <CreateCourseForm
            register={register}
            errors={errors}
            loading={loading}
            selectedStatus={selectedStatus}
            coverState={{ coverFile, previewUrl, coverProgress, setCoverFile }}
            onSubmit={handleSubmit(onSubmit)}
            t={t}
          />
        </div>
      </div>
    </div>
  );
};
