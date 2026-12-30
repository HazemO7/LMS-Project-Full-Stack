# Profile Components

## Overview
Modular Account Settings section components rendered inside the tabbed `/profile` page (`Profile.jsx`).

## Interface
- `[ProfileAvatarSection.jsx:ProfileAvatarSection]`: `{ currentUser, mustRotatePw, refreshUser, setCurrentUser }` — dual-mode avatar upload (PNG/JPG/WebP up to 5 MB) with progress bar and removal control.
- `[ProfileIdentitySection.jsx:ProfileIdentitySection]`: `{ currentUser, mustRotatePw, refreshUser, setCurrentUser, onSwitchToSecurity }` — React Hook Form identity editor (name, headline/specialty, location, bio, and website/GitHub/LinkedIn links for all roles) with dirty tracking, discard, live counters, and a read-only verified email row.
- `[ProfileEmailSection.jsx:ProfileEmailSection]`: `{ currentUser, mustRotatePw, refreshUser, setCurrentUser }` — verified email change dialog (requires current password, blocked when Google Sign-In is linked), pending verification banner, resend (60s cooldown), and cancel controls.
- `[ProfilePasswordSection.jsx:ProfilePasswordSection]`: `{ currentUser, logoutUser, mustRotatePw = false }` — password rotation form with last-updated timestamp metadata, plus one-click password setup email dispatch for passwordless Google accounts.
- `[ProfileConnectedAccountsSection.jsx:ProfileConnectedAccountsSection]`: `{ currentUser, mustRotatePw, refreshUser, setCurrentUser }` — explicit Google Sign-In link/unlink controls.
- `[ProfilePreferencesSection.jsx:ProfilePreferencesSection]`: persisted Light/Dark appearance and Arabic (RTL) / English (LTR) selectors.
- `[ProfileActivitySection.jsx:ProfileActivitySection]`: `{ currentUser }` — lazy-loaded enrolled courses/progress snapshot for students or authored course KPIs for instructors/admins.

## Verification
- Run: `npm test && npm run lint && npm run build` (from `frontend/`)
