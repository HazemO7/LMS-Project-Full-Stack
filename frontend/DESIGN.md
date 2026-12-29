---
name: "Foundry LMS â€” Refined Academic Cobalt"
description: "Bilingual LTR/RTL technical learning design system pairing mist-slate architectural surfaces, Academic Cobalt actions, Warm Gold highlights with dark slate ink, and Emerald progress semantics across 22 platform screens."
---

# Design System: Foundry LMS â€” Refined Academic Cobalt

## Overview

Foundry LMS is a bilingual (English LTR and Arabic RTL) engineering and technical learning platform spanning 22 screens across five product surfaces:

- **Public Marketing:** `Home`, `Course Catalog`, `About`, `Contact`
- **Auth Split Shell & Utility:** `Login`, `Register`, `Forgot Password`, `Reset Password`, and `404`
- **Student Workspace:** `Lesson`, `Quiz Results`, `Assignment Submission`, `Gradebook`, `Enrollment Gate`, and `Account Profile`
- **Instructor Authoring:** `Instructor Studio` and `Create New Course`
- **Super Admin Governance:** `Overview`, `Users & Instructors`, `Courses & Enrollments`, `Platform Settings`, and `Audit Logs`

The visual languageâ€”**Refined Academic Cobalt**â€”balances architectural calm with engineering precision. Rather than relying on heavy, repetitive full-bleed dark-blue page banners, every view opens with an **airy architectural header** set directly on the mist-slate canvas or elevated surface, using crisp typography, subtle hairline borders, and purposeful spacing to establish hierarchy. Cards lift cleanly off the recessed canvas, code and tabular metrics sit in `JetBrains Mono`, and both **Light Mode** and **Dark Study Mode** are engineered for long-form technical reading.

## Colors

The palette anchors on **Academic Cobalt** for primary actions and active navigation, **Warm Gold** for milestone highlights and pending-review urgency, **Academic Indigo** for instructor/role differentiation, and **Emerald** for completion and passing states.

- **WCAG AA/AAA Contrast Discipline:** Every foreground/background pair clears `>= 4.5:1` for body text and `>= 3:1` for UI controls and borders. **Never place white text on bright Warm Gold (`#F59E0B`)**; always pair bright gold fills with dark slate ink (`#0F172A` / `#0B1120`) for `>= 7.7:1` AAA contrast, or use `#92400E` (`gold-ink`) on `#FEF3C7` (`gold-soft`) washes.
- **Monotonic Dark Study Mode:** Dark Study Mode (`#0B1120` canvas) is tuned for sustained reading, stepping upward monotonically (`canvas < recessed < surface < elevated`) so modals, dropdowns, and active tabs always separate cleanly from their parent container.

```yaml
colors:
  gold-accent: "#D97706"
  gold-bright: "#F59E0B"
  on-gold-bright: "#0F172A"
  gold-soft: "#FEF3C7"
  on-gold-soft: "#92400E"
  indigo-accent: "#4F46E5"
  on-indigo-accent: "#FFFFFF"
  indigo-soft: "#E0E7FF"
  on-indigo-soft: "#3730A3"
  success: "#047857"
  on-success: "#FFFFFF"
  success-fill: "#059669"
  on-success-fill: "#1C1C1C"
  success-bg: "#D1FAE5"
  on-success-bg: "#047857"
  warning: "#92400E"
  on-warning: "#FFFFFF"
  warning-bg: "#FEF3C7"
  on-warning-bg: "#92400E"
  danger: "#B91C1C"
  on-danger: "#FFFFFF"
  danger-bg: "#FEE2E2"
  on-danger-bg: "#B91C1C"
  light:
    canvas: "#EEF2F7"
    on-canvas: "#0F172A"
    recessed: "#E4EBF3"
    on-recessed: "#334155"
    surface: "#FFFFFF"
    on-surface: "#0F172A"
    elevated: "#FFFFFF"
    on-elevated: "#0F172A"
    ink-primary: "#0F172A"
    ink-secondary: "#334155"
    ink-muted: "#52637A"
    primary: "#1D4ED8"
    on-primary: "#FFFFFF"
    primary-hover: "#1E40AF"
    primary-deep: "#0F295C"
    on-primary-deep: "#FFFFFF"
    primary-soft: "#DBEAFE"
    on-primary-soft: "#1E3A8A"
    border-mountain: "#D5DFEC"
    border-strong: "#788CA6"
  dark:
    canvas: "#0B1120"
    on-canvas: "#F8FAFC"
    recessed: "#10182B"
    on-recessed: "#CBD5E1"
    surface: "#152038"
    on-surface: "#F8FAFC"
    elevated: "#1E2D4D"
    on-elevated: "#F8FAFC"
    ink-primary: "#F8FAFC"
    ink-secondary: "#CBD5E1"
    ink-muted: "#94A3B8"
    primary: "#2563EB"
    on-primary: "#FFFFFF"
    primary-hover: "#1D4ED8"
    primary-deep: "#071024"
    on-primary-deep: "#F8FAFC"
    primary-soft: "#172B4F"
    on-primary-soft: "#93C5FD"
    border-mountain: "#233354"
    border-strong: "#475569"
```

## Typography

Foundry pairs geometric clarity in English with balanced calligraphic legibility in Arabic, unified by tabular monospace metrics for timers, scores, and code blocks.

- **Latin (LTR):** `Archivo` for display and section headings; `Schibsted Grotesk` for body prose, navigation, and form controls.
- **Arabic (RTL):** `Noto Kufi Arabic` for display and section headings (`lineHeight: 1.28` to prevent diacritic clipping); `Vazirmatn` for body prose and UI controls (`lineHeight: 1.65`).
- **Code, Timers & Tabular Data:** `JetBrains Mono` with `tabular-nums` on all scores, timestamps, module counts, and progress percentages.
- **BiDi Rules:** Always bind `dir="ltr"` / `dir="rtl"` on `<html>`, use `dir="auto"` on dynamic user-authored titles and descriptions, and use CSS logical utilities (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `text-start`, `text-end`) rather than physical `left`/`right` classes.

```yaml
typography:
  display-lg:
    fontFamily: "Archivo"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: "Archivo"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: -0.02em
  display-md:
    fontFamily: "Archivo"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: -0.02em
  display-md-mobile:
    fontFamily: "Archivo"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.015em
  display-ar:
    fontFamily: "Noto Kufi Arabic"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: 0em
  display-ar-mobile:
    fontFamily: "Noto Kufi Arabic"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0em
  heading-lg:
    fontFamily: "Archivo"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.22
    letterSpacing: -0.015em
  heading-md:
    fontFamily: "Archivo"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: -0.01em
  body-lg:
    fontFamily: "Schibsted Grotesk"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: -0.005em
  body-md:
    fontFamily: "Schibsted Grotesk"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: -0.005em
  body-ar:
    fontFamily: "Vazirmatn"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: 0em
  label-sm:
    fontFamily: "Schibsted Grotesk"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0em
  mono-code:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: 0em
```

## Layout & Spacing

Desktop screens use a centered `1320px` max-width container inside a `1440px` viewport with `32px` horizontal page padding and a `72px` sticky top navbar (`bg-surface/95` + `backdrop-blur` + `border-b border-mountain`). Layouts follow an `8px` base rhythm (`4px` micro-steps for compact badge/icon alignment).

### Platform Pattern Contracts (22 Screens)
- **Airy Architectural Page Headers (No Repetitive Cobalt Banners):** Replace full-bleed dark-blue hero banners on inner pages (`Course Catalog`, `About`, `Contact`, `Instructor Studio`, `Admin Overview`, `Gradebook`, `Account Profile`) with clean elevated `surface` or `canvas` headers bordered by a `1px` `border-mountain` bottom rule, pairing an optional `36Ã—36px` tinted icon mark, crisp `Archivo` title, single-line subtitle, and right-aligned utility actions or search bar.
- **KPI Stat Cards (`Instructor Studio`, `Admin Governance`):** 4-column responsive grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4`) of separated `rounded-md` cardsâ€”never fused with `gap-px`. Each card features a distinct `36Ã—36px` tinted icon well (Cobalt, Indigo, Gold, Emerald), large tabular figure, and supporting micro-caption or emerald progress bar.
- **Data Tables (`Pending Grading Inbox`, `Users & Instructors`, `Courses & Enrollments`, `Audit Logs`):** Elevated `surface` card wrapper with `border-mountain`, uppercase `11.5px` muted column headers over a `recessed/50` header row, comfortable `56px` row height, `1px` row dividers, and right-aligned action links/buttons.
- **Segmented Tabs & Filter Pills:** Enclosed `recessed` pill track (`p-1 rounded-sm`) with `surface` active tab + subtle shadow for mode switchers (`My courses | All courses`, `Lesson | Quick quiz | Assignment`); clean `rounded-sm` pill tabs with `border-b-2` or filled `primary-soft` states for Governance 5-tab navigation.
- **Forms & Inputs (`Auth Split Shell`, `Create New Course`, `Platform Settings`, `Contact`):** `44px` input height (`h-11`), `border-strong` (`>= 3.5:1` on white), `2px` Cobalt focus ring, and clear inline validation states.
- **Auth Split Shell (`Login`, `Register`, `Forgot Password`, `Reset Password`):** Two-column split layout pairing a deep Academic Cobalt architectural aside (featuring subtle SVG drafting geometry and bilingual platform value) with a calm centered `surface` form column.
- **Bespoke Inline SVG Course Covers:** Never use external stock image URLs or empty gray placeholder boxes. Every course card renders a deterministic, crisp inline SVG/CSS technical illustration (Cobalt, Indigo, Emerald, or Deep Navy architectural drafting lines, node graphs, or container grids with a subtle Warm Gold accent stroke).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
  page-gutter: 32px
  card-padding: 24px
  section-gap: 48px
```

## Elevation & Depth

Foundry uses **tonal surface layering** paired with **multi-layered ambient shadows** so interactive cards lift unmistakably off the mist-slate canvas without heavy drop-shadow muddiness:

- **Resting Card (`--shadow-sheet-sm`):** `0 1px 3px rgba(15, 23, 42, 0.06), 0 8px 24px -6px rgba(15, 23, 42, 0.10)` in Light Mode; subtle `1px solid #233354` border with deep midnight ambient shadow in Dark Study Mode.
- **Interactive Hover Lift (`.card-lift`):** Translates `-2px` on Y-axis, transitions border to `border-strong`, and deepens shadow to a cobalt-tinted ambient glow (`0 4px 12px rgba(29, 78, 216, 0.08), 0 16px 32px -8px rgba(15, 41, 92, 0.14)`).
- **Floating Surfaces (`--shadow-sheet-md`):** Used for hero interactive previews, dropdown menus, dialogs, and sheets (`0 4px 12px rgba(15, 23, 42, 0.08), 0 20px 44px -12px rgba(15, 41, 92, 0.16)`).
- **Hero Preview Framing:** Frame interactive hero previews in a light, sleek neutral architectural bezel (`recessed` + `1px border-mountain` + subtle drafting lines) rather than heavy dark-blue outer borders.

## Shapes

Corner radii follow a disciplined hierarchy from tight inline badges up to outer showcase frames, while progress tracks remain pill-rounded.

```yaml
rounded:
  none: 0px
  xs: 6px
  sm: 10px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  full: 9999px
```

- `xs` (`6px`): Status badges, role pills, keyboard/shortcut chips, and inline code tags.
- `sm` (`10px`): Buttons (`44px` height), text inputs, icon wells (`36Ã—36px`), and segmented tab tracks.
- `md` (`12px`): Content cards, data table containers, dialogs, and callout boxes.
- `lg` (`16px`): Outer architectural preview frames and workspace sidebars.
- `full` (`9999px`): Progress bars, completion indicator dots, and user avatars.

## Motion & Micro-interaction

Motion is crisp, purposeful, and strictly restrained. Interactive controls respond immediately; nothing loops or animates purely for decoration. All transform-based hover lifts and transitions disable automatically under `prefers-reduced-motion: reduce`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  card-lift:
    duration: 200ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, authoritative, and directâ€”like a senior engineering mentor. Avoid hype, marketing fluff, or exclamation marks.
- **Capitalisation:** Sentence case across all page titles, section headings, navigation items, buttons, and table headers (e.g., `Course catalog`, `Pending grading inbox`, `Mark complete`). Proper nouns and technical acronyms (`Foundry`, `Super Admin`, `MongoDB ACID`, `RBAC`, `RTL`) retain standard casing.
- **Action Labels:** Verb-first, outcome-specific labels (`Browse courses`, `Sign in to enroll â†’`, `Grade â†’`, `Open course â†’`, `+ Create course`, `+ Add instructor`).
- **Semantic Discipline & Explicit Don'ts:**
  - **Do** pair semantic colors with clear text labels or icons (`Published`, `2 to grade`, `Late`, `90%`, `96/100`).
  - **Don't** use decorative `01 / 02 / 03` step badges, thick `border-t-4` colored stripes on rounded cards, gradient text, or repetitive eyebrow kickers above every heading.
  - **Don't** use external stock image URLs or blank gray cover boxes.
