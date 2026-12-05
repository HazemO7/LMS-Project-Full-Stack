# Profile Components

## Overview
Form section components under `frontend/src/components/profile` for updating the authenticated user's profile identity fields and changing their password.

## Interface
- `[ProfileIdentitySection.jsx:ProfileIdentitySection]`: Exported React component accepting `{ currentUser, mustRotatePw, refreshUser }`.
- `[ProfilePasswordSection.jsx:ProfilePasswordSection]`: Exported React component accepting `{ logoutUser, mustRotatePw = false }`.

## Invariants
- `[ProfileIdentitySection.jsx:StaffProfileFields]` & `[ProfileIdentitySection.jsx:buildProfilePayload]`: Renders and submits trimmed `specialty` and `bio` fields only when `role` is truthy and `role !== 'student'`; always trims `name` and `email`.
- `[ProfileIdentitySection.jsx:handleProfileSubmit]` & `[ProfileIdentitySection.jsx:IdentityFormFields]`: Aborts submission early if `mustRotatePw` is truthy, disables the `<fieldset>` and submit `<button>` while `mustRotatePw || profileSaving` is truthy, and marks `#profile-name` and `#profile-email` (`type="email"`, `dir="ltr"`) as `required`.
- `[ProfileIdentitySection.jsx:toProfileFormState]`: Maps null/undefined `user` to `EMPTY_PROFILE_FORM` (`{ name: '', email: '', specialty: '', bio: '' }`) and defaults missing fields to `''`.
- `[ProfilePasswordSection.jsx:ProfilePasswordSection]` & `[ProfilePasswordSection.jsx:PasswordFieldsForm]`: Configures `react-hook-form` with `{ shouldFocusError: false }` and `noValidate`, requiring `currentPassword`, `getPasswordRules(t)` on `newPassword`, and `confirmPassword` matching `watchedNewPassword`; applies `'order-first lg:order-none'` on the `<section>` when `mustRotatePw` is truthy and disables all `PasswordInput` controls and submit `<button>` while `passwordSaving` is `true`.

## Side Effects
- `[ProfileIdentitySection.jsx:ProfileIdentitySection]`: Syncs local `profileForm` state via `setProfileForm(toProfileFormState(currentUser))` whenever `currentUser` changes in `useEffect`.
- `[ProfileIdentitySection.jsx:handleProfileSubmit]`: Calls `usersAPI.updateMe(...)`, awaits `refreshUser()`, sets `profileSuccess` or `profileError`, and triggers `addToast(t('profile.updated'), 'success')` on success.
- `[ProfilePasswordSection.jsx:handlePasswordSubmit]`: Calls `authAPI.changePassword({ currentPassword, newPassword })`; on success sets `passwordSuccess`, resets the form via `resetPasswordForm()`, and schedules a `1500ms` `setTimeout` calling `logoutUser({ skipApi: true })` and `navigate('/login', { replace: true, state: { passwordChanged: true } })`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
