---
name: Foundry LMS — Academic Cobalt & Gold
description: Bilingual engineering & technical learning system built with clear canvas-vs-card elevation, rich Academic Cobalt headers, Warm Gold primary highlights, Indigo role cues, and Emerald progress semantics.
colors:
  cobalt-canvas: "#EEF2F7"
  cobalt-surface: "#FFFFFF"
  cobalt-recessed: "#E4EBF3"
  cobalt-elevated: "#FFFFFF"
  ink-primary: "#0F172A"
  ink-secondary: "#334155"
  ink-muted: "#52637A"
  cobalt-primary: "#1D4ED8"
  cobalt-hover: "#1E40AF"
  cobalt-deep: "#0F295C"
  cobalt-soft: "#DBEAFE"
  cobalt-ink: "#1E3A8A"
  gold-accent: "#D97706"
  gold-bright: "#F59E0B"
  gold-soft: "#FEF3C7"
  gold-ink: "#92400E"
  indigo-accent: "#4F46E5"
  indigo-soft: "#E0E7FF"
  indigo-ink: "#3730A3"
  border-mountain: "#D5DFEC"
  border-strong: "#788CA6"
  dark-canvas: "#0B1120"
  dark-recessed: "#10182B"
  dark-surface: "#152038"
  dark-elevated: "#1E2D4D"
  dark-ink: "#F8FAFC"
  dark-ink-secondary: "#CBD5E1"
  dark-ink-muted: "#94A3B8"
  dark-cobalt: "#2563EB"
  dark-cobalt-mid: "#10244D"
  dark-cobalt-end: "#1A3A78"
  dark-cobalt-soft: "#172B4F"
  dark-cobalt-ink: "#93C5FD"
  dark-gold: "#F59E0B"
  dark-gold-bright: "#FBBF24"
  dark-indigo: "#818CF8"
  cover-indigo-deep: "#312E81"
  cover-emerald-deep: "#065F46"
  status-success: "#047857"
  status-success-fill: "#059669"
  status-success-bg: "#D1FAE5"
  status-warning: "#92400E"
  status-warning-bg: "#FEF3C7"
  status-danger: "#B91C1C"
  status-danger-bg: "#FEE2E2"
  status-info: "#1D4ED8"
  status-info-bg: "#DBEAFE"
typography:
  display-ar:
    fontFamily: "Noto Kufi Arabic, Archivo, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: "0em"
  display-en:
    fontFamily: "Archivo, Noto Kufi Arabic, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  body-ar:
    fontFamily: "Vazirmatn, Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  body-en:
    fontFamily: "Schibsted Grotesk, Vazirmatn, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "-0.005em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
rounded:
  none: "0px"
  xs: "6px"
  sm: "10px"
  md: "12px"
  lg: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  3xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.cobalt-surface}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "44px"
  button-accent:
    backgroundColor: "{colors.gold-bright}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.cobalt-soft}"
    textColor: "{colors.cobalt-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.cobalt-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "44px"
  input-default:
    backgroundColor: "{colors.cobalt-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  card-elevated:
    backgroundColor: "{colors.cobalt-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "24px"
  badge-cobalt:
    backgroundColor: "{colors.cobalt-soft}"
    textColor: "{colors.cobalt-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  badge-gold:
    backgroundColor: "{colors.gold-soft}"
    textColor: "{colors.gold-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
---

# Design System: Foundry LMS — Academic Cobalt & Gold

## Overview

Foundry pairs a crisp, cool mist-slate canvas (`#EEF2F7` light / `#0B1120` dark) with pure elevated white/midnight cards (`#FFFFFF` light / `#152038` dark), deep **Academic Cobalt** gradient headers (`.cobalt-band`), **Warm Gold** milestone/hero highlights (`#F59E0B` paired with dark slate `#0F172A` AAA ink), **Academic Indigo** supporting role accents, and **Emerald** progress/completion feedback.

This direction replaces the prior flat matte-white/single-gold Folded Sheet system so cards clearly lift off the page, page headers establish unmistakable visual rhythm, and every color serves a consistent functional role.

## Colors

### Primary, Accent & Supporting Roles
- **Academic Cobalt** (`#1D4ED8` light / `#2563EB` dark; hover `#1E40AF`): Primary CTAs, active tabs, active nav indicators, focus rings, links, and BrandMark die plate.
- **Cobalt Band** (`.cobalt-band`): `linear-gradient(128deg, #0F295C 0%, #1E3A8A 52%, #1D4ED8 100%)` in Light mode; `linear-gradient(128deg, #071024 0%, #10244D 55%, #1A3A78 100%)` in Dark mode. Used on hero sections and page headers (`Home`, `About`, `Contact`, `Courses`, `CourseDetails`, `Profile`, `InstructorDashboard`, `AdminDashboard`, `AuthShell` aside).
- **Warm Gold** (`#F59E0B` bright fill / `#D97706` hover / `#FEF3C7` soft wash / `#92400E` ink): High-contrast `accent` CTAs inside `.cobalt-band` headers, pending grading urgency badges, and milestone highlights. Always set dark slate ink (`#0F172A` / `#0B1120`) on bright gold fills for `>=7.7:1` AAA contrast.
- **Academic Indigo** (`#4F46E5` / `#E0E7FF` / `#3730A3` light; `#818CF8` / `#1E1F47` / `#C7D2FE` dark): Instructor role badges, enrolled-student KPI icon wells, and secondary workflow differentiation.

### Neutral Elevation Layers
- **Light Mode:** `canvas` (`#EEF2F7`) `<` `recessed` (`#E4EBF3`) `<` `surface` / `elevated` (`#FFFFFF`). `border-mountain` (`#D5DFEC`) frames resting cards; `border-strong` (`#788CA6`, `>=3.5:1` on white) outlines interactive inputs and buttons.
- **Dark Study Mode:** `canvas` (`#0B1120`) `<` `recessed` (`#10182B`) `<` `surface` (`#152038`) `<` `elevated` (`#1E2D4D`). Monotonic elevation ensures popovers, dialogs, and active tabs always lift clearly above their parent surface.

### Semantic Status
- **Success:** `#047857` text / `#059669` progress fill / `#D1FAE5` soft bg (light); `#34D399` / `#10B981` / `#0B2920` (dark).
- **Warning:** `#92400E` / `#FEF3C7` (light); `#FCD34D` / `#2A200B` (dark).
- **Danger:** `#B91C1C` / `#FEE2E2` (light); `#FCA5A5` / `#2C1417` (dark).
- **Info:** `#1D4ED8` / `#DBEAFE` (light); `#93C5FD` / `#172B4F` (dark).

## Elevation, Depth & Shapes

- **Multi-layered Card Shadow (`--shadow-sheet-sm` / `--elev-card`):** `0 1px 3px rgba(15, 23, 42, 0.06), 0 8px 24px -6px rgba(15, 23, 42, 0.10)` (light) and deep midnight elevation (dark).
- **Interactive Hover Lift (`.card-lift`):** Smooth `translateY(-2px)` + `--elev-card-hover` cobalt-tinted ambient shadow + `border-strong`. Disabled automatically under `prefers-reduced-motion: reduce`.
- **Floating Shadow (`--shadow-sheet-md`):** Dialogs, sheets, dropdown menus, toasts, and hero preview panels.
- **Radii:** `6px` (`rounded-xs`) badges, `10px` (`rounded-sm`) inputs/buttons/icon wells/tab lists, `12px` (`rounded-md`) cards/dialogs/tables/media wrappers, `16px` (`rounded-lg`) outer showcase panels. Progress bars use `rounded-full`.

## Typography & BiDi

- **Arabic:** `Noto Kufi Arabic` (display/headings) + `Vazirmatn` (body/UI).
- **Latin:** `Archivo` (display/headings) + `Schibsted Grotesk` (body/UI).
- **Data / Timers / Code:** `JetBrains Mono` (`tabular-nums`).
- **BiDi:** Apply `dir="auto"` on dynamic titles/descriptions, logical Tailwind spacing (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `text-start`, `text-end`), and Radix `DirectionProvider` inside `LanguageProvider`.

## Signature Components

- **Branded Editorial Imagery (`src/assets/hero-cobalt-bg.webp`, `src/assets/auth-cobalt-bg.webp`):** Architectural frosted-glass campus model for the Home Hero (paired with RTL-mirrored `.hero-image-scrim`) and twilight engineering library/drafting studio for the Auth aside panel (paired with `.auth-aside-scrim` and atmospheric `.auth-page-bg` backdrop on Login/Register/Reset screens).
- **CourseCoverArt (`src/components/course/CourseCoverArt.jsx`):** Deterministic 4-variant geometric gradient cover art (Cobalt, Indigo, Emerald, Deep Navy) with crisp vector drafting strokes and a Warm Gold accent line for courses without uploaded thumbnails.
- **KPI Stat Cards (`InstructorKpiGrid`, `AdminOverviewTab`):** Four separated elevated `rounded-md` cards (`grid gap-4`) with distinct tinted `36×36px` icon wells (Cobalt, Indigo, Gold, Emerald) and emerald completion progress tracks.
- **BrandMark (`src/components/BrandMark.jsx` & `public/favicon.svg`):** Chamfered Academic Cobalt monolith die with Warm Gold folded dog-ear and crisp white `F` glyph.

## Do's and Don'ts

- **Do** use semantic Tailwind tokens (`bg-canvas`, `bg-surface`, `bg-recessed`, `bg-cobalt`, `bg-cobalt-soft`, `text-cobalt-ink`, `variant="accent"`, `bg-indigo-soft`, `border-mountain`, `border-strong`, `.cobalt-band`, `.card-lift`).
- **Do** maintain `>=4.5:1` text contrast and `>=3:1` control/border contrast in both Light and Dark modes, and never put white text on bright gold (`#F59E0B`).
- **Do** keep `prefers-reduced-motion: reduce` calm (no transform lift, short color/opacity transitions).
- **Don't** place thick `border-t-4` colored stripes on rounded cards, hairline grid banners (`.ocean-grid-bg`), gradient text, decorative `01 / 02 / 03` badges, or eyebrow kickers above headings.
- **Don't** revert to white-on-white flat layouts, `gap-px` fused KPI grids, or gray empty placeholder cover boxes.
