/**
 * @file Modal dialog for creating and editing course assignments, including
 * Markdown instructions, prompt attachments, due dates, and late policy flags.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FileUploader } from '../media/FileUploader';
import { MarkdownNotesField } from '../media/LessonResourcesEditor';
import { useLanguage } from '../../context/LanguageContext';
import {
  getEntityId,
  MAX_PROMPT_ATTACHMENTS,
  PROMPT_ATTACHMENT_ACCEPT,
} from './assignmentHelpers';
import { useAssignmentModalForm } from './useAssignmentModalForm';

const SELECT_CLASS =
  'min-h-11 w-full rounded-sm border border-strong bg-surface px-3.5 py-2 text-sm text-ink transition-colors focus-visible:border-valley-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valley-ink/25 disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60';

const AssignmentBasicFields = ({ formState, modules, disabled, setField, t }) => (
  <div className="space-y-4">
    <div>
      <Label htmlFor="assignment-title" className="mb-1.5">
        {t('assignment.titleLabel')}
      </Label>
      <Input
        id="assignment-title"
        type="text"
        dir={formState.title ? 'auto' : undefined}
        required
        maxLength={200}
        disabled={disabled}
        value={formState.title}
        onChange={(e) => setField('title', e.target.value)}
        placeholder={t('assignment.titlePlaceholder')}
      />
    </div>

    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="assignment-module" className="mb-1.5">
          {t('quiz.placementLabel')}
        </Label>
        <select
          id="assignment-module"
          disabled={disabled}
          value={formState.module}
          onChange={(e) => setField('module', e.target.value)}
          className={SELECT_CLASS}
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
        <Label htmlFor="assignment-order" className="mb-1.5">
          {t('quiz.orderLabel')}
        </Label>
        <Input
          id="assignment-order"
          type="number"
          min="0"
          dir="ltr"
          disabled={disabled}
          value={formState.order}
          onChange={(e) => setField('order', e.target.value)}
          className="font-mono-tabular"
        />
      </div>
    </div>
  </div>
);

const AssignmentScheduleFields = ({ formState, disabled, setField, t }) => (
  <div className="grid gap-4 sm:grid-cols-2">
    <div>
      <Label htmlFor="assignment-max-points" className="mb-1.5">
        {t('assignment.maxPointsLabel')}
      </Label>
      <Input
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
        className="font-mono-tabular"
      />
    </div>

    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <Label htmlFor="assignment-due-date">
          {t('assignment.dueDateLabel')}{' '}
          <span className="text-xs font-normal text-ink-muted">{t('modal.optional')}</span>
        </Label>
        {formState.dueDate && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setField('dueDate', '')}
            className="text-xs font-semibold text-valley-ink hover:underline focus-visible:outline-2 focus-visible:outline-valley-ink disabled:opacity-50"
          >
            {t('assignment.clearDueDate')}
          </button>
        )}
      </div>
      <Input
        id="assignment-due-date"
        type="datetime-local"
        dir="ltr"
        disabled={disabled}
        value={formState.dueDate}
        onChange={(e) => setField('dueDate', e.target.value)}
        className="font-mono-tabular"
      />
    </div>
  </div>
);

const AssignmentPolicyCheckboxes = ({ formState, disabled, setField, t }) => (
  <div className="space-y-2.5 rounded-sm border border-mountain bg-recessed p-4">
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink">
      <input
        id="assignment-allow-late"
        name="allowLateSubmission"
        type="checkbox"
        disabled={disabled}
        checked={formState.allowLateSubmission}
        onChange={(e) => setField('allowLateSubmission', e.target.checked)}
        className="h-4 w-4 accent-valley-ink"
      />
      <span>{t('assignment.allowLateLabel')}</span>
    </label>
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink">
      <input
        id="assignment-is-published"
        name="isPublished"
        type="checkbox"
        disabled={disabled}
        checked={formState.isPublished}
        onChange={(e) => setField('isPublished', e.target.checked)}
        className="h-4 w-4 accent-valley-ink"
      />
      <span>{t('assignment.publishImmediatelyLabel')}</span>
    </label>
  </div>
);

const AssignmentModalFooter = ({ onCancel, saving, isUploading, isEdit, t }) => {
  let submitLabel = isEdit ? t('modal.saveChanges') : t('assignment.createSubmit');
  if (saving) submitLabel = t('common.saving');

  return (
    <div className="flex justify-end gap-3 border-t border-mountain pt-4">
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={saving || isUploading}
      >
        {t('common.cancel')}
      </Button>
      <Button type="submit" variant="default" disabled={saving || isUploading}>
        {submitLabel}
      </Button>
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

      <div className="rounded-sm border border-mountain bg-recessed p-4">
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
