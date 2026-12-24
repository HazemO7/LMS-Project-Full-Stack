/**
 * @file Admin modal for provisioning staff/student accounts with temporary password generation and clipboard summary.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, EnvelopeSimple, Key, UserPlus } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

const SELECT_CLASS =
  'min-h-11 w-full rounded-sm border border-strong bg-surface px-3.5 py-2 text-sm text-ink transition-colors focus-visible:border-valley-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valley-ink/25';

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

      <div className="space-y-2.5 rounded-sm border border-mountain bg-recessed p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <span className="font-semibold">{t('auth.emailLabel')}</span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-ink">
            {createdResult.data?.email}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <span className="font-semibold">{t('admin.tempPasswordLabel')}</span>
          <code
            dir="ltr"
            className="rounded-xs border border-strong bg-surface px-2.5 py-1 font-mono-tabular text-sm font-bold text-ink"
          >
            {createdResult.temporaryPassword}
          </code>
        </div>
        <p className="flex items-center gap-1.5 pt-1 text-xs text-ink-secondary">
          <EnvelopeSimple size={14} weight="duotone" aria-hidden="true" className="text-ink-muted" />
          {emailMsg}
        </p>
      </div>

      <AlertBanner variant="warning">{t('admin.mustRotateNotice')}</AlertBanner>
      {copyError && <AlertBanner variant="error" onDismiss={onClearCopyError}>{copyError}</AlertBanner>}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-mountain pt-4">
        <Button
          ref={copyBtnRef}
          type="button"
          variant="outline"
          onClick={onCopy}
        >
          {copied ? <Check size={16} aria-hidden="true" className="text-success" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? t('admin.copied') : t('admin.copyCredentials')}
        </Button>
        <Button type="button" onClick={onDone}>
          {t('admin.done')}
        </Button>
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
  <div className="space-y-3 rounded-sm border border-mountain bg-recessed/60 p-3.5">
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
      <input
        id="staff-auto-generate-password"
        name="autoGeneratePassword"
        type="checkbox"
        checked={autoGeneratePassword}
        onChange={(e) => onToggleAutoGenerate(e.target.checked)}
        className="h-4 w-4 rounded-xs border-strong accent-valley-ink"
      />
      <Key size={16} weight="duotone" className="text-gold-ink" aria-hidden="true" />
      {t('admin.autoGenPassword')}
    </label>

    {!autoGeneratePassword && (
      <div>
        <Label htmlFor="staff-temp-pw" className="mb-1 text-xs font-medium text-ink-secondary">
          {t('admin.manualTempPwLabel')}
        </Label>
        <Input
          id="staff-temp-pw"
          type="text"
          dir="ltr"
          required={!autoGeneratePassword}
          value={temporaryPassword}
          onChange={(e) => onChangePassword(e.target.value)}
          placeholder="TempPass123!"
          className="font-mono-tabular text-start"
        />
        <p className="mt-1 text-xs text-ink-muted">{t('admin.pwPolicyHint')}</p>
      </div>
    )}

    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-xs font-medium text-ink-secondary">
      <input
        id="staff-send-email"
        name="sendEmail"
        type="checkbox"
        checked={sendEmail}
        onChange={(e) => onToggleSendEmail(e.target.checked)}
        className="h-4 w-4 rounded-xs border-strong accent-valley-ink"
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
        <Label htmlFor="staff-name" className="mb-1.5">
          {t('register.nameLabel')}
        </Label>
        <Input
          id="staff-name"
          type="text"
          dir={form.name ? 'auto' : undefined}
          required
          minLength={2}
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder={t('register.namePlaceholder')}
        />
      </div>

      <div>
        <Label htmlFor="staff-role" className="mb-1.5">
          {t('profile.roleLabel')}
        </Label>
        <select
          id="staff-role"
          value={form.role}
          onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
          className={SELECT_CLASS}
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
      <Label htmlFor="staff-email" className="mb-1.5">
        {t('auth.emailLabel')}
      </Label>
      <Input
        id="staff-email"
        type="email"
        dir="ltr"
        required
        value={form.email}
        onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
        placeholder="instructor@foundry.edu"
        className="text-start"
      />
    </div>

    <div>
      <Label htmlFor="staff-specialty" className="mb-1.5">
        {t('profile.specialtyLabel')}{' '}
        <span className="font-normal text-ink-muted">{t('modal.optional')}</span>
      </Label>
      <Input
        id="staff-specialty"
        type="text"
        dir={form.specialty ? 'auto' : undefined}
        value={form.specialty}
        onChange={(e) => setForm((p) => ({ ...p, specialty: e.target.value }))}
        placeholder={t('profile.specialtyPlaceholder')}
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

    <div className="flex flex-wrap justify-end gap-3 border-t border-mountain pt-4">
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={submitting}
      >
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={submitting}>
        <UserPlus size={16} weight="bold" aria-hidden="true" />
        {submitting ? t('common.saving') : t('admin.createStaffBtn')}
      </Button>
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
