/**
 * @file Modal dialog for creating and editing course assignments, including
 * Markdown instructions, prompt attachments, due dates, and late policy flags.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { FileUploader } from '../media/FileUploader';
import { MarkdownNotesField } from '../media/LessonResourcesEditor';
import { useLanguage } from '../../context/LanguageContext';
import {
  getEntityId,
  MAX_PROMPT_ATTACHMENTS,
  PROMPT_ATTACHMENT_ACCEPT,
} from './assignmentHelpers';
import { useAssignmentModalForm } from './useAssignmentModalForm';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

const AssignmentBasicFields = ({ formState, modules, disabled, setField, t }) => (
  <div className="space-y-4">
    <div>
      <label htmlFor="assignment-title" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('assignment.titleLabel')}
      </label>
      <input
        id="assignment-title"
        type="text"
        dir="auto"
        required
        maxLength={200}
        disabled={disabled}
        value={formState.title}
        onChange={(e) => setField('title', e.target.value)}
        placeholder={t('assignment.titlePlaceholder')}
        className={`min-h-[44px] ${INPUT_CLASS}`}
      />
    </div>

    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label
          htmlFor="assignment-module"
          className="mb-1.5 block text-sm font-medium text-[#0D2E2F]"
        >
          {t('quiz.placementLabel')}
        </label>
        <select
          id="assignment-module"
          disabled={disabled}
          value={formState.module}
          onChange={(e) => setField('module', e.target.value)}
          className={`min-h-[44px] bg-white ${INPUT_CLASS}`}
        >
          <option value="">{t('quiz.courseFinalOption')}</option>
          {modules.map((mod) => {
            const mId = getEntityId(mod);
            return (
              <option key={mId} value={mId}>
                {mod.title}
              </option>
            );
          })}
        </select>
      </div>

      <div>
        <label htmlFor="assignment-order" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('quiz.orderLabel')}
        </label>
        <input
          id="assignment-order"
          type="number"
          min="0"
          dir="ltr"
          disabled={disabled}
          value={formState.order}
          onChange={(e) => setField('order', e.target.value)}
          className={`min-h-[44px] font-mono-tabular ${INPUT_CLASS}`}
        />
      </div>
    </div>
  </div>
);

const AssignmentScheduleFields = ({ formState, disabled, setField, t }) => (
  <div className="grid gap-4 sm:grid-cols-2">
    <div>
      <label
        htmlFor="assignment-max-points"
        className="mb-1.5 block text-sm font-medium text-[#0D2E2F]"
      >
        {t('assignment.maxPointsLabel')}
      </label>
      <input
        id="assignment-max-points"
        type="number"
        min="1"
        max="1000"
        step="any"
        required
        dir="ltr"
        disabled={disabled}
        value={formState.maxPoints}
        onChange={(e) => setField('maxPoints', e.target.value)}
        className={`min-h-[44px] font-mono-tabular ${INPUT_CLASS}`}
      />
    </div>

    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor="assignment-due-date" className="block text-sm font-medium text-[#0D2E2F]">
          {t('assignment.dueDateLabel')}{' '}
          <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        {formState.dueDate && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setField('dueDate', '')}
            className="text-xs font-semibold text-[#0F766E] hover:underline disabled:opacity-50"
          >
            {t('assignment.clearDueDate')}
          </button>
        )}
      </div>
      <input
        id="assignment-due-date"
        type="datetime-local"
        dir="ltr"
        disabled={disabled}
        value={formState.dueDate}
        onChange={(e) => setField('dueDate', e.target.value)}
        className={`min-h-[44px] font-mono-tabular ${INPUT_CLASS}`}
      />
    </div>
  </div>
);

const AssignmentPolicyCheckboxes = ({ formState, disabled, setField, t }) => (
  <div className="space-y-2.5 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/50 p-4">
    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#0D2E2F]">
      <input
        type="checkbox"
        disabled={disabled}
        checked={formState.allowLateSubmission}
        onChange={(e) => setField('allowLateSubmission', e.target.checked)}
        className="h-4 w-4 rounded border-[#99F6E4] text-[#0F766E] focus:ring-[#0D9488]"
      />
      <span>{t('assignment.allowLateLabel')}</span>
    </label>
    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#0D2E2F]">
      <input
        type="checkbox"
        disabled={disabled}
        checked={formState.isPublished}
        onChange={(e) => setField('isPublished', e.target.checked)}
        className="h-4 w-4 rounded border-[#99F6E4] text-[#0F766E] focus:ring-[#0D9488]"
      />
      <span>{t('assignment.publishImmediatelyLabel')}</span>
    </label>
  </div>
);

const AssignmentModalFooter = ({ onCancel, saving, isUploading, isEdit, t }) => {
  let submitLabel = isEdit ? t('modal.saveChanges') : t('assignment.createSubmit');
  if (saving) submitLabel = t('common.saving');

  return (
    <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
      <button
        type="button"
        onClick={onCancel}
        disabled={saving || isUploading}
        className="inline-flex min-h-[44px] items-center rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA] disabled:opacity-50"
      >
        {t('common.cancel')}
      </button>
      <button
        type="submit"
        disabled={saving || isUploading}
        className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
      >
        {submitLabel}
      </button>
    </div>
  );
};

const AssignmentModalForm = ({
  courseId,
  modules,
  defaultModuleId,
  initialAssignment,
  onSaved,
  onHide,
  saving,
  setSaving,
  onRegisterCancelCleanup,
}) => {
  const { t, tServer } = useLanguage();
  const errorRef = useRef(null);
  const callbacks = useMemo(
    () => ({ onSaved, onHide, setSaving }),
    [onSaved, onHide, setSaving]
  );
  const state = useAssignmentModalForm({
    courseId,
    defaultModuleId,
    initialAssignment,
    callbacks,
    t,
  });

  useEffect(() => {
    if (state.error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [state.error]);

  // Block backdrop/Escape dismissal while saving or uploading so pending uploads are not orphaned mid-flight.
  const canCloseNow = useCallback(() => {
    if (saving || state.isUploading) return false;
    state.cleanupBeforeClose();
    return true;
  }, [saving, state]);

  useEffect(() => {
    onRegisterCancelCleanup(canCloseNow);
  }, [onRegisterCancelCleanup, canCloseNow]);

  const handleCancelClick = () => {
    if (saving || state.isUploading) return;
    state.cleanupBeforeClose();
    onHide();
  };

  return (
    <form onSubmit={state.handleSubmit} className="space-y-5">
      <div ref={errorRef}>
        {state.error && (
          <AlertBanner variant="error" onDismiss={() => state.setError('')}>
            {tServer(state.error)}
          </AlertBanner>
        )}
      </div>

      <AssignmentBasicFields
        formState={state.formState}
        modules={modules}
        disabled={saving}
        setField={state.setField}
        t={t}
      />

      <MarkdownNotesField
        id="assignment-instructions"
        name="instructions"
        label={t('assignment.instructionsLabel')}
        placeholder={t('assignment.instructionsPlaceholder')}
        value={state.formState.instructions}
        onChange={(val) => state.setField('instructions', val)}
        notesTab={state.notesTab}
        onTabChange={state.setNotesTab}
        disabled={saving}
        t={t}
      />

      <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/40 p-4">
        <FileUploader
          courseId={courseId}
          accept={PROMPT_ATTACHMENT_ACCEPT}
          label={t('assignment.promptAttachmentsLabel')}
          helperText={t('assignment.promptAttachmentsHint')}
          multiple
          maxFiles={MAX_PROMPT_ATTACHMENTS}
          existingFiles={state.formState.attachments}
          onUploaded={state.handleAttachmentUploaded}
          onRemove={state.handleAttachmentRemoved}
          onUploadingChange={state.setIsUploading}
          disabled={saving}
        />
      </div>

      <AssignmentScheduleFields
        formState={state.formState}
        disabled={saving}
        setField={state.setField}
        t={t}
      />

      <AssignmentPolicyCheckboxes
        formState={state.formState}
        disabled={saving}
        setField={state.setField}
        t={t}
      />

      <AssignmentModalFooter
        onCancel={handleCancelClick}
        saving={saving}
        isUploading={state.isUploading}
        isEdit={state.isEdit}
        t={t}
      />
    </form>
  );
};

const getAssignmentModalCopy = (initialAssignment, t) => ({
  title: initialAssignment ? t('assignment.editTitle') : t('assignment.createTitle'),
  description: initialAssignment ? t('assignment.editDesc') : t('assignment.createDesc'),
});

// Remount the inner form whenever switching target assignment or default module scope.
const getAssignmentModalKey = (initialAssignment, defaultModuleId) => {
  const assignmentId = getEntityId(initialAssignment) || 'new';
  const scopeId = defaultModuleId || 'final';
  return `${assignmentId}-${scopeId}`;
};

/**
 * Renders the create/edit assignment modal with guarded dismissal and pending-upload cleanup.
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {Function} props.onHide - Callback invoked to close the modal.
 * @param {string} props.courseId - Owning course ID.
 * @param {Array<object>} [props.modules=[]] - Available course modules for placement.
 * @param {string|null} [props.defaultModuleId=null] - Pre-selected module ID for creation.
 * @param {object|null} [props.initialAssignment=null] - Existing assignment record when editing.
 * @param {Function} props.onSaved - Callback invoked with `(savedAssignment, isEdit)` after save.
 * @returns {React.ReactElement} Assignment modal dialog.
 */
export const AssignmentModal = (props) => {
  const { show, onHide, courseId, modules = [], defaultModuleId = null, initialAssignment = null, onSaved } = props;
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const canCloseRef = useRef(() => true);
  const registerCancelCleanup = useCallback((fn) => {
    canCloseRef.current = fn;
  }, []);
  const modalKey = getAssignmentModalKey(initialAssignment, defaultModuleId);
  const copy = getAssignmentModalCopy(initialAssignment, t);

  const handleClose = () => {
    if (!saving && canCloseRef.current()) {
      onHide();
    }
  };

  return (
    <Modal
      open={show}
      onClose={handleClose}
      title={copy.title}
      description={copy.description}
      maxWidthClass="max-w-3xl"
    >
      {show && (
        <AssignmentModalForm
          key={modalKey}
          courseId={courseId}
          modules={modules}
          defaultModuleId={defaultModuleId}
          initialAssignment={initialAssignment}
          onSaved={onSaved}
          onHide={onHide}
          saving={saving}
          setSaving={setSaving}
          onRegisterCancelCleanup={registerCancelCleanup}
        />
      )}
    </Modal>
  );
};
