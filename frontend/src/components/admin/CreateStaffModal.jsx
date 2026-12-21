/**
 * @file Admin modal for provisioning staff/student accounts with temporary password generation and clipboard summary.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, EnvelopeSimple, Key, UserPlus } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { adminAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const INITIAL_STAFF_FORM = {
  name: '',
  email: '',
  role: 'instructor',
  specialty: '',
  bio: '',
  temporaryPassword: '',
  sendEmail: true,
};

const StaffCredentialsSummary = ({
  createdResult,
  copied,
  copyError,
  onClearCopyError,
  onCopy,
  onDone,
  t,
}) => {
  const emailMsg = createdResult.emailSent ? t('admin.welcomeEmailSent') : t('admin.welcomeEmailSkipped');
  const createdRole = t(`role.${createdResult.data?.role || 'instructor'}`);
  const copyBtnRef = useRef(null);

  useEffect(() => {
    // Move focus to the copy button after creation so admins can immediately capture the temporary password.
    copyBtnRef.current?.focus();
  }, []);

  return (
    <div className="space-y-4">
      <AlertBanner variant="success">
        {t('admin.staffCreatedSuccess', { name: createdResult.data?.name || '', role: createdRole })}
      </AlertBanner>

      <div className="space-y-2.5 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
        <div className="flex items-center justify-between text-xs text-[#335C5D]">
          <span className="font-semibold">{t('auth.emailLabel')}</span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
            {createdResult.data?.email}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs text-[#335C5D]">
          <span className="font-semibold">{t('admin.tempPasswordLabel')}</span>
          <code
            dir="ltr"
            className="rounded bg-white px-2.5 py-1 font-mono-tabular text-sm font-bold text-[#0B3B3C] ring-1 ring-[#99F6E4]"
          >
            {createdResult.temporaryPassword}
          </code>
        </div>
        <p className="flex items-center gap-1.5 pt-1 text-xs text-[#0F766E]">
          <EnvelopeSimple size={14} weight="duotone" aria-hidden="true" />
          {emailMsg}
        </p>
      </div>

      <AlertBanner variant="warning">{t('admin.mustRotateNotice')}</AlertBanner>
      {copyError && <AlertBanner variant="error" onDismiss={onClearCopyError}>{copyError}</AlertBanner>}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#CCFBF1] pt-4">
        <button
          ref={copyBtnRef}
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-semibold text-[#0D2E2F] hover:bg-[#F0FDFA]"
        >
          {copied ? <Check size={16} className="text-[#059669]" /> : <Copy size={16} />}
          {copied ? t('admin.copied') : t('admin.copyCredentials')}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E]"
        >
          {t('admin.done')}
        </button>
      </div>
    </div>
  );
};

const StaffPasswordOptions = ({
  autoGeneratePassword,
  onToggleAutoGenerate,
  temporaryPassword,
  onChangePassword,
  sendEmail,
  onToggleSendEmail,
  t,
}) => (
  <div className="space-y-3 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/60 p-3.5">
    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#0D2E2F]">
      <input
        type="checkbox"
        checked={autoGeneratePassword}
        onChange={(e) => onToggleAutoGenerate(e.target.checked)}
        className="h-4 w-4 rounded border-[#5EEAD4] text-[#0D9488] focus:ring-[#0D9488]"
      />
      <Key size={16} weight="duotone" className="text-[#D97706]" aria-hidden="true" />
      {t('admin.autoGenPassword')}
    </label>

    {!autoGeneratePassword && (
      <div>
        <label htmlFor="staff-temp-pw" className="mb-1 block text-xs font-medium text-[#335C5D]">
          {t('admin.manualTempPwLabel')}
        </label>
        <input
          id="staff-temp-pw"
          type="text"
          dir="ltr"
          required={!autoGeneratePassword}
          value={temporaryPassword}
          onChange={(e) => onChangePassword(e.target.value)}
          placeholder="TempPass123!"
          className="w-full rounded-lg border border-[#99F6E4] bg-white px-3 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
        />
        <p className="mt-1 text-[11px] text-[#52797A]">{t('admin.pwPolicyHint')}</p>
      </div>
    )}

    <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#335C5D]">
      <input
        type="checkbox"
        checked={sendEmail}
        onChange={(e) => onToggleSendEmail(e.target.checked)}
        className="h-4 w-4 rounded border-[#5EEAD4] text-[#0D9488] focus:ring-[#0D9488]"
      />
      {t('admin.sendWelcomeEmail')}
    </label>
  </div>
);

const StaffAccountForm = ({
  form,
  setForm,
  isSuperAdmin,
  autoGeneratePassword,
  setAutoGeneratePassword,
  submitting,
  error,
  onSubmit,
  onCancel,
  t,
  tServer,
}) => (
  <form onSubmit={onSubmit} className="space-y-4">
    {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}

    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="staff-name" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('register.nameLabel')}
        </label>
        <input
          id="staff-name"
          type="text"
          required
          minLength={2}
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder={t('register.namePlaceholder')}
          className="w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
        />
      </div>

      <div>
        <label htmlFor="staff-role" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('profile.roleLabel')}
        </label>
        <select
          id="staff-role"
          value={form.role}
          onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
          className="w-full rounded-lg border border-[#99F6E4] bg-white px-3.5 py-2 text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
        >
          <option value="instructor">{t('role.instructor')}</option>
          <option value="student">{t('role.student')}</option>
          {
            // Only super_admin callers are allowed to provision admin accounts.
            isSuperAdmin && <option value="admin">{t('role.admin')}</option>
          }
        </select>
      </div>
    </div>

    <div>
      <label htmlFor="staff-email" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('auth.emailLabel')}
      </label>
      <input
        id="staff-email"
        type="email"
        dir="ltr"
        required
        value={form.email}
        onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
        placeholder="instructor@foundry.edu"
        className="w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
      />
    </div>

    <div>
      <label htmlFor="staff-specialty" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('profile.specialtyLabel')}{' '}
        <span className="font-normal text-[#52797A]">{t('modal.optional')}</span>
      </label>
      <input
        id="staff-specialty"
        type="text"
        value={form.specialty}
        onChange={(e) => setForm((p) => ({ ...p, specialty: e.target.value }))}
        placeholder={t('profile.specialtyPlaceholder')}
        className="w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
      />
    </div>

    <StaffPasswordOptions
      autoGeneratePassword={autoGeneratePassword}
      onToggleAutoGenerate={setAutoGeneratePassword}
      temporaryPassword={form.temporaryPassword}
      onChangePassword={(val) => setForm((p) => ({ ...p, temporaryPassword: val }))}
      sendEmail={form.sendEmail}
      onToggleSendEmail={(checked) => setForm((p) => ({ ...p, sendEmail: checked }))}
      t={t}
    />

    <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
      <button
        type="button"
        onClick={onCancel}
        disabled={submitting}
        className="rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA]"
      >
        {t('common.cancel')}
      </button>
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-60"
      >
        <UserPlus size={16} weight="bold" aria-hidden="true" />
        {submitting ? t('common.saving') : t('admin.createStaffBtn')}
      </button>
    </div>
  </form>
);

/**
 * Builds the `adminAPI.createUser` payload.
 * Sends an empty `temporaryPassword` when auto-generation is enabled so the backend
 * generates a policy-compliant temporary password and forces rotation on first login.
 *
 * @param {object} form - Controlled staff creation form values.
 * @param {boolean} autoGeneratePassword - Whether the backend should generate the temporary password.
 * @returns {object} Trimmed user-creation request payload.
 */
const buildStaffCreatePayload = (form, autoGeneratePassword) => ({
  name: form.name.trim(),
  email: form.email.trim(),
  role: form.role,
  specialty: form.specialty.trim(),
  bio: form.bio.trim(),
  // Empty string instructs the server to generate a random temporary password instead of validating manual input.
  temporaryPassword: autoGeneratePassword ? '' : form.temporaryPassword,
  sendEmail: form.sendEmail,
});

const copyTextToClipboard = async (text) => {
  if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
  await navigator.clipboard.writeText(text);
};

const formatCredentialsText = (result) =>
  `Email: ${result.data.email}\nTemporary Password: ${result.temporaryPassword}`;

/**
 * Manages clipboard copy feedback and timeout cleanup, guarded against stale async attempts
 * when the modal closes or the user clicks Copy repeatedly.
 *
 * @param {React.MutableRefObject<number>} sessionRef - Modal open/reset session counter.
 * @param {(key: string) => string} t - Translation helper.
 * @returns {object} Copy status flags and handlers.
 */
const useStaffCopyState = (sessionRef, t) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const attemptRef = useRef(0);
  const timerRef = useRef(null);

  const resetCopyState = useCallback(() => {
    attemptRef.current += 1;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setCopied(false);
    setCopyError('');
  }, []);

  const isStaleAttempt = (sessionId, attemptId) =>
    sessionRef.current !== sessionId || attemptRef.current !== attemptId;

  const scheduleCopiedReset = (sessionId, attemptId) => {
    timerRef.current = setTimeout(() => {
      if (!isStaleAttempt(sessionId, attemptId)) setCopied(false);
    }, 2500);
  };

  const handleCopyCredentials = async (createdResult) => {
    if (!createdResult?.data) return;
    const sessionId = sessionRef.current;
    const attemptId = ++attemptRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    setCopyError('');
    setCopied(false);
    try {
      await copyTextToClipboard(formatCredentialsText(createdResult));
      if (isStaleAttempt(sessionId, attemptId)) return;
      setCopied(true);
      scheduleCopiedReset(sessionId, attemptId);
    } catch {
      if (isStaleAttempt(sessionId, attemptId)) return;
      setCopied(false);
      setCopyError(t('admin.copyCredentialsFailed'));
    }
  };

  return { copied, copyError, clearCopyError: () => setCopyError(''), resetCopyState, handleCopyCredentials };
};

/**
 * Coordinates staff creation form state, modal reset lifecycle, and API submission.
 *
 * @param {boolean} open - Current modal visibility; every transition increments `sessionRef` and resets state.
 * @param {(user: object) => void} [onCreated] - Callback invoked immediately after server creation succeeds.
 * @param {(key: string) => string} t - Translation helper.
 * @returns {object} Form state, copy state, creation result, and submit handler.
 */
const useStaffFormState = (open, onCreated, t) => {
  const [form, setForm] = useState(INITIAL_STAFF_FORM);
  const [autoGeneratePassword, setAutoGeneratePassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState(null);
  const sessionRef = useRef(0);
  const copyState = useStaffCopyState(sessionRef, t);

  const { resetCopyState } = copyState;

  useEffect(() => {
    sessionRef.current += 1;
    resetCopyState();
    setForm(INITIAL_STAFF_FORM);
    setAutoGeneratePassword(true);
    setSubmitting(false);
    setError('');
    setCreatedResult(null);
  }, [open, resetCopyState]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const sessionId = sessionRef.current;
    setSubmitting(true);
    setError('');
    try {
      const res = await adminAPI.createUser(buildStaffCreatePayload(form, autoGeneratePassword));
      onCreated?.(res.data);
      if (sessionRef.current === sessionId) setCreatedResult(res);
    } catch (err) {
      if (sessionRef.current === sessionId) setError(err.message || 'Failed to create user');
    } finally {
      if (sessionRef.current === sessionId) setSubmitting(false);
    }
  };

  return {
    form, setForm, autoGeneratePassword, setAutoGeneratePassword,
    submitting, error, createdResult, copyState, handleSubmit,
  };
};

/**
 * Modal workflow for creating an instructor, student, or (for super-admins) admin account.
 * Displays the generated/assigned temporary password once after creation with a copy helper.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.open - Controls modal visibility.
 * @param {() => void} props.onClose - Callback invoked when closing the modal.
 * @param {string|undefined} props.callerRole - Authenticated admin's role (`super_admin` unlocks `admin` creation).
 * @param {(user: object) => void} [props.onCreated] - Callback receiving the newly created user document.
 * @returns {React.ReactElement} Staff creation and credentials summary modal.
 */
export const CreateStaffModal = ({ open, onClose, callerRole, onCreated }) => {
  const { t, tServer } = useLanguage();
  const state = useStaffFormState(open, onCreated, t);
  const { submitting } = state;
  const requestClose = useCallback(() => {
    // Prevent dismissing mid-submit so the credentials summary is not silently skipped.
    if (!submitting) onClose();
  }, [submitting, onClose]);

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={state.createdResult ? t('admin.staffCreatedTitle') : t('admin.addStaffTitle')}
      description={state.createdResult ? t('admin.staffCreatedDesc') : t('admin.addStaffDesc')}
      maxWidthClass="max-w-xl"
    >
      {state.createdResult ? (
        <StaffCredentialsSummary
          createdResult={state.createdResult}
          copied={state.copyState.copied}
          copyError={state.copyState.copyError}
          onClearCopyError={state.copyState.clearCopyError}
          onCopy={() => state.copyState.handleCopyCredentials(state.createdResult)}
          onDone={requestClose}
          t={t}
        />
      ) : (
        <StaffAccountForm
          form={state.form}
          setForm={state.setForm}
          isSuperAdmin={callerRole === 'super_admin'}
          autoGeneratePassword={state.autoGeneratePassword}
          setAutoGeneratePassword={state.setAutoGeneratePassword}
          submitting={state.submitting}
          error={state.error}
          onSubmit={state.handleSubmit}
          onCancel={requestClose}
          t={t}
          tServer={tServer}
        />
      )}
    </Modal>
  );
};
