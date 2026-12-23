/**
 * @file Super-admin modal for transferring course ownership to another eligible staff member.
 */
import React, { useCallback, useState } from 'react';
import { ArrowsLeftRight } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { adminAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const isTransferBlocked = ({ saving, staffLoading, staffError }) =>
  saving || staffLoading || Boolean(staffError);

const isTransferSubmitDisabled = (state) => {
  if (isTransferBlocked(state)) return true;
  return !state.selectedId || state.selectedId === state.currentOwnerId;
};

const StaffErrorBanner = ({ staffError, staffLoading, onRetryStaff, t, tServer }) => {
  if (!staffError) return null;
  return (
    <AlertBanner variant="error">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{tServer(staffError)}</span>
        {onRetryStaff && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetryStaff}
            disabled={staffLoading}
            className="border-danger-border text-danger hover:bg-danger-bg"
          >
            {t('common.retry')}
          </Button>
        )}
      </div>
    </AlertBanner>
  );
};

const OwnerSelectField = ({
  instructors,
  currentOwnerId,
  selectedId,
  disabled,
  staffLoading,
  staffError,
  onSelect,
  t,
}) => {
  const eligibleTargets = instructors.filter((inst) => inst._id !== currentOwnerId);
  const showEmptyNotice = !staffLoading && !staffError && eligibleTargets.length === 0;
  return (
    <div>
      <Label htmlFor="transfer-instructor-select" className="mb-1.5">
        {t('admin.selectNewOwner')}
      </Label>
      <select
        id="transfer-instructor-select"
        disabled={disabled}
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        className="min-h-11 w-full rounded-sm border border-strong bg-surface px-3.5 py-2 text-sm text-ink transition-colors focus-visible:border-valley-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valley-ink/25 disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60"
      >
        <option value="">{t('admin.chooseOwnerPlaceholder')}</option>
        {instructors.map((inst) => {
          const isCurrent = inst._id === currentOwnerId;
          const suffix = isCurrent ? ` (${t('admin.currentOwnerTag')})` : '';
          return (
            <option key={inst._id} value={inst._id} disabled={isCurrent}>
              {inst.name} ({inst.email}) — {t(`role.${inst.role}`)}{suffix}
            </option>
          );
        })}
      </select>
      {staffLoading && <p className="mt-1.5 text-xs text-ink-muted">{t('common.loading')}</p>}
      {showEmptyNotice && <p className="mt-1.5 text-xs text-ink-muted">{t('admin.noOtherOwners')}</p>}
    </div>
  );
};

const TransferModalActions = ({ saving, submitDisabled, onCancel, t }) => (
  <div className="flex flex-wrap justify-end gap-3 border-t border-mountain pt-4">
    <Button
      type="button"
      variant="outline"
      onClick={onCancel}
      disabled={saving}
    >
      {t('common.cancel')}
    </Button>
    <Button type="submit" disabled={submitDisabled}>
      <ArrowsLeftRight size={16} aria-hidden="true" />
      {saving ? t('common.saving') : t('admin.confirmTransfer')}
    </Button>
  </div>
);

const getCurrentOwnerId = (course) => {
  if (!course?.instructor) return '';
  return course.instructor._id || course.instructor;
};

/**
 * Validates the target instructor before issuing a transfer API request.
 *
 * @param {object} params - Validation inputs.
 * @param {object|null} params.course - Target course document.
 * @param {string} params.selectedId - Chosen new owner user ID.
 * @param {string} params.currentOwnerId - Current course owner user ID.
 * @param {(key: string) => string} params.t - Translation helper.
 * @returns {string} `'SKIP'` when incomplete, a localized error string if unchanged, or `''` when valid.
 */
const getTransferValidationError = ({ course, selectedId, currentOwnerId, t }) => {
  if (!course || !selectedId) return 'SKIP';
  if (selectedId === currentOwnerId) return t('admin.sameOwnerError');
  return '';
};

const executeCourseTransfer = async ({ courseId, selectedId, onTransferred, onClose, setError, setSaving }) => {
  setSaving(true);
  setError('');
  try {
    const res = await adminAPI.transferCourse(courseId, selectedId);
    onTransferred?.(res.data);
    onClose();
  } catch (err) {
    setError(err.message || 'Failed to transfer course ownership');
  } finally {
    setSaving(false);
  }
};

const useTransferFormState = ({ course, onClose, onTransferred, setSaving, t }) => {
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');
  const currentOwnerId = getCurrentOwnerId(course);

  const handleSelect = (val) => {
    setSelectedId(val);
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const validationErr = getTransferValidationError({ course, selectedId, currentOwnerId, t });
    if (validationErr === 'SKIP') return;
    if (validationErr) {
      setError(validationErr);
      return;
    }
    return executeCourseTransfer({ courseId: course._id, selectedId, onTransferred, onClose, setError, setSaving });
  };

  return { selectedId, error, currentOwnerId, handleSelect, handleSubmit };
};

const TransferCourseBody = ({
  course,
  instructors,
  staffLoading,
  staffError,
  onRetryStaff,
  onTransferred,
  saving,
  setSaving,
  onClose,
  onCancel,
  t,
  tServer,
}) => {
  const state = useTransferFormState({ course, onClose, onTransferred, setSaving, t });
  const submitDisabled = isTransferSubmitDisabled({
    saving,
    staffLoading,
    staffError,
    selectedId: state.selectedId,
    currentOwnerId: state.currentOwnerId,
  });

  return (
    <form onSubmit={state.handleSubmit} className="space-y-4">
      {state.error && <AlertBanner variant="error">{tServer(state.error)}</AlertBanner>}
      <StaffErrorBanner
        staffError={staffError}
        staffLoading={staffLoading}
        onRetryStaff={onRetryStaff}
        t={t}
        tServer={tServer}
      />
      <OwnerSelectField
        instructors={instructors}
        currentOwnerId={state.currentOwnerId}
        selectedId={state.selectedId}
        disabled={isTransferBlocked({ saving, staffLoading, staffError })}
        staffLoading={staffLoading}
        staffError={staffError}
        onSelect={state.handleSelect}
        t={t}
      />
      <TransferModalActions saving={saving} submitDisabled={submitDisabled} onCancel={onCancel} t={t} />
    </form>
  );
};

/**
 * Modal dialog allowing super-admins to reassign a course to another active instructor or admin.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.open - Controls modal visibility.
 * @param {() => void} props.onClose - Callback invoked when closing the modal.
 * @param {object|null} props.course - Course record to transfer.
 * @param {object[]} [props.instructors=[]] - Eligible active staff accounts loaded via cursor pagination.
 * @param {boolean} [props.staffLoading=false] - Disables selection while the staff pool is loading.
 * @param {string} [props.staffError=''] - Error from loading the staff pool, enabling retry.
 * @param {() => void} [props.onRetryStaff] - Callback to retry loading eligible owners.
 * @param {(updatedCourse: object) => void} [props.onTransferred] - Callback invoked with the updated course after transfer.
 * @returns {React.ReactElement} Course ownership transfer modal.
 */
export const TransferCourseModal = ({
  open,
  onClose,
  course,
  instructors = [],
  staffLoading = false,
  staffError = '',
  onRetryStaff,
  onTransferred,
}) => {
  const { t, tServer } = useLanguage();
  const [saving, setSaving] = useState(false);
  const requestClose = useCallback(() => {
    // Keep the modal open while the transfer request is in flight.
    if (!saving) onClose();
  }, [saving, onClose]);

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={t('admin.transferCourseTitle')}
      description={course ? course.title : ''}
      maxWidthClass="max-w-md"
    >
      {open && (
        <TransferCourseBody
          // Remount per course ID so previous selection and error messages never leak across courses.
          key={course?._id || 'none'}
          course={course}
          instructors={instructors}
          staffLoading={staffLoading}
          staffError={staffError}
          onRetryStaff={onRetryStaff}
          onTransferred={onTransferred}
          saving={saving}
          setSaving={setSaving}
          onClose={onClose}
          onCancel={requestClose}
          t={t}
          tServer={tServer}
        />
      )}
    </Modal>
  );
};
