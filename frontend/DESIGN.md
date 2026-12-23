---
name: Foundry LMS — Folded Sheet
description: Bilingual engineering & technical learning system built on the deployable Miura-fold engineering sheet grammar.
colors:
  sheet-canvas: "#F7F7F5"
  sheet-paper: "#FFFFFF"
  sheet-recessed: "#EFEFEC"
  sheet-elevated: "#FFFFFF"
  ink-obsidian: "#0E0F12"
  ink-secondary: "#3A3E47"
  ink-muted: "#575C66"
  foil-gold: "#C9A131"
  foil-gold-deep: "#9E7A16"
  foil-gold-soft: "#FBF3DC"
  foil-gold-ink: "#6F530B"
  valley-wash: "#E5EFF9"
  valley-ink: "#1E4D7B"
  valley-line: "#B8D2EC"
  mountain-line: "#D1D1CA"
  mountain-strong: "#85888E"
  dark-canvas: "#0D0F13"
  dark-recessed: "#13161C"
  dark-paper: "#181C24"
  dark-elevated: "#212632"
  dark-ink: "#F3F3EE"
  dark-ink-secondary: "#C2C7D1"
  dark-ink-muted: "#939AA7"
  dark-gold: "#DFB94C"
  dark-valley-wash: "#162436"
  dark-valley-ink: "#8BC0F5"
  status-success: "#047857"
  status-success-bg: "#ECFDF5"
  status-warning: "#92400E"
  status-warning-bg: "#FFFBEB"
  status-danger: "#B91C1C"
  status-danger-bg: "#FEF2F2"
typography:
  display-ar:
    fontFamily: "Noto Kufi Arabic, Archivo, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.25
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
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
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
    backgroundColor: "{colors.foil-gold}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.xs}"
    padding: "10px 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.foil-gold-deep}"
    textColor: "{colors.ink-obsidian}"
  button-ink:
    backgroundColor: "{colors.ink-obsidian}"
    textColor: "{colors.sheet-canvas}"
    rounded: "{rounded.xs}"
    padding: "10px 20px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.sheet-paper}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.xs}"
    padding: "10px 20px"
    height: "44px"
  input-default:
    backgroundColor: "{colors.sheet-paper}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  card-sheet:
    backgroundColor: "{colors.sheet-paper}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.sm}"
    padding: "24px"
  badge-gold:
    backgroundColor: "{colors.foil-gold-soft}"
    textColor: "{colors.foil-gold-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  badge-valley:
    backgroundColor: "{colors.valley-wash}"
    textColor: "{colors.valley-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
---

# Design System: Foundry LMS — Folded Sheet

## Overview

**Creative North Star: "The Deployable Engineering Sheet"**

Foundry treats structured technical learning like a precision-folded aerospace Miura-fold engineering sheet: compact in overview, unfolding along crisp scored seams to reveal modules, video lectures, PDFs, Markdown notes, timed quizzes, graded assignments, and gradebooks. Every decision rejects the discarded teal/amber/hairline-grid SaaS template (`#0B3B3C`, `#0F766E`, `#F59E0B`, `#F0FDFA`, `.ocean-grid-bg`, `Plus Jakarta Sans`, cycling `border-t-4` card accents) in favor of calm archival matte stock, disciplined obsidian ink, pressed brushed gold-foil strictly for primary actions and milestone facets, and pale valley-blue exclusively for interactive focus and active-state wayfinding.

Surface density follows three clear Impeccable modes:
- **Persuade (`/` landing — Folded Sheet Student Hero):** Balanced Folded Sheet hero combining `opacity: 0.48` `miura-sheet-tile.webp` paper grain in Light mode, a soft dual atmospheric wash (warm gold behind the player + faint valley blue opposite), 3 wide calm architectural fold planes with disciplined hairline creases in Light & Dark modes (zero noisy small-grid tessellation), `.btn-foil` metallic gold sheen (`@property --foil-shift`), `.miura-seam` double-crease divider with gold diamond notch, student-first tabbed Course Player preview (`Lesson` / `Quick quiz` / `Assignment`), and chamfered primary CTAs whose clipped fill lives in `::before` so keyboard focus rings remain unclipped.
- **Operate (`/courses`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/profile`, `/instructor`, `/course/new`, `/admin`):** Crisp rectilinear sheet surfaces, 18 semantic `shadcn/ui` primitives + 8 migrated wrappers, dense scannable tables, tabs, and dialogs — zero diagonal crease clutter behind forms or data tables. Empty course catalog covers carry minimal 3-stroke Miura crease hairlines.
- **Read (`/course/:id` notes/PDFs, `/about`, `/contact`):** Calm `65–75ch` reading columns, high-contrast neutral ink on matte paper, clean tabular metadata, and modularized course player architecture (`CourseDetails.jsx` decomposed from 1,374 to 446 lines across `src/components/course/`).

**Key Characteristics:**
- Native Arabic-first RTL parity (`ar`, `dir="rtl"` default) backed by Radix `DirectionProvider`, logical CSS properties, and `::view-transition` theme/language sheet flips (`180ms`).
- True monotonic surface elevation in both Light (`sheet-canvas < sheet-paper`) and Dark Study (`dark-canvas < dark-recessed < dark-paper < dark-elevated`) modes — active selections always lift, never sink.
- Chamfered obsidian-and-gold monolith die brand mark (**Chamfered Foundry Die**, echoing `.chamfer-cta` with folded gold-foil dog-ear and milled `F` glyph) across `BrandMark.jsx` and adaptive `public/favicon.svg`.
- Zero legacy hex sprawl across the entire `src/` tree; pure CSS/GPU transitions (`prefers-reduced-motion` calm fallback) targeting 60fps across all devices.

## Colors

Warm neutral archival stock anchors the canvas so pressed gold-foil and blueprint valley-blue carry clear semantic meaning without rainbow noise.

### Primary & Accent
- **Pressed Gold Foil** (`#C9A131` light / `#DFB94C` dark): Primary `.btn-foil` CTAs, active course milestones, ribbon cover facet (`.foil-facet`), and emblem accent. Always paired with **Obsidian Ink** (`#0E0F12`) for `>=5.4:1–10.7:1` text contrast across every gradient stop — never white text on gold!
- **Gold Foil Deep** (`#9E7A16`): Pressed edge state and seam notch borders on gold actions.
- **Blueprint Valley Wash / Ink** (`#E5EFF9` / `#1E4D7B` light; `#162436` / `#8BC0F5` dark): Interactive selection, keyboard focus rings, timed quiz facet, and active-state wayfinding.

### Neutral (Light Mode — Matte Archival Sheet)
- **Sheet Canvas** (`#F7F7F5`): Page background.
- **Sheet Paper** (`#FFFFFF`): Cards, header, dialogs, form inputs.
- **Sheet Recessed** (`#EFEFEC`): Footer, sidebars, table headers, quiet secondary bands.
- **Mountain Line / Strong** (`#D1D1CA` / `#85888E`): Passive dividers vs crisp `>=3:1` interactive input/button boundaries (`border-strong`).
- **Obsidian Ink** (`#0E0F12`), **Ink Secondary** (`#3A3E47`), **Ink Muted** (`#575C66`): Primary headings, body copy, and secondary metadata (all `>=4.5:1` against paper, canvas, and recessed).

### Neutral (Dark Study Mode — Anodized Graphite)
- **Dark Canvas** (`#0D0F13`): Outer page ground.
- **Dark Recessed** (`#13161C`): Footer, sidebar chrome, table headers, obsidian media/aside plates.
- **Dark Paper** (`#181C24`): Cards, main panels, dialogs.
- **Dark Elevated** (`#212632`): Selected rows, active syllabus lessons, popovers, dropdowns.
- **Dark Ink** (`#F3F3EE`), **Dark Secondary** (`#C2C7D1`), **Dark Muted** (`#939AA7`): Calibrated for comfortable late-night contrast (`>=5.2:1` on `#181C24` and `#212632`).

### Semantic Status
- **Success** (`#047857` / `#ECFDF5` light; `#6EE7B7` / `#0D281E` dark): Completed lessons, passed quizzes, positive alerts.
- **Warning** (`#92400E` / `#FFFBEB` light; `#FCD34D` / `#2A200B` dark): Pending grading, forced password rotation warnings, deadlines.
- **Danger** (`#B91C1C` / `#FEF2F2` light; `#FCA5A5` / `#2C1417` dark): Validation errors, destructive confirmations, lockout notices.

### Named Rules
- **The Ink-on-Foil Rule.** Always set dark obsidian ink (`#0E0F12`) on pressed gold-foil fills (`#C9A131` / `#DFB94C` / `.btn-foil`). Never place white text on gold.
- **The Clean Reading Column Rule.** Mountain-gray and valley-blue fold creases stay strictly inside Persuade hero backdrops, Navbar framing wing, Auth aside, and empty catalog covers — never behind prose paragraphs, form inputs, quizzes, or data tables.
- **The Monotonic Elevation Rule.** Selected items (active lessons, focused tabs, open popovers) step one luminance level higher than their parent surface in both Light and Dark modes.

## Typography

**Arabic Display / Body:** `Noto Kufi Arabic` (headings, 500–800) + `Vazirmatn` (body/UI, 400–700).  
**Latin Display / Body:** `Archivo` (headings, 500–800) + `Schibsted Grotesk` (body/UI, 400–700).  
**Data / Code / Tabular:** `JetBrains Mono` (400–600, `tabular-nums`).

### Hierarchy
- **Display** (`clamp(2.25rem, 4vw, 3.5rem)`, 700, `1.25` AR / `1.08` EN, `-0.025em` EN / `0em` AR): Hero headlines with `text-balance`.
- **Headline / H2** (`1.5rem–2rem`, 700, `1.3` AR / `1.15` EN): Section and page titles. Footer column headings use `<h2>` styled at `text-xs font-semibold` so routes ending at `<h1>` never skip heading levels.
- **Title / H3** (`1.125rem–1.25rem`, 600, `1.35`): Course titles, panel headers, dialog titles.
- **Body** (`1rem` AR / `0.9375rem` EN, 400, `1.65` AR / `1.55` EN, max measure `65–75ch`): Lesson notes, descriptions, form guidance.
- **Label / UI** (`0.75rem–0.875rem`, 500–600, minimum `12px` floor — zero `11px` or `10px` body text): Buttons, table headers, badges, nav links.
- **Mono-Tabular** (`0.8125rem`, 500, `tabular-nums`): Pure numbers, durations, scores, countdowns, IDs, and code blocks. Localized Arabic count phrases use `tabular-nums` (NOT `font-mono-tabular`) to preserve natural Arabic kerning.

**BiDi Rule:** Apply `dir="auto"` directly on dynamic course titles and truncated descriptions (never `<bdi>` inside `text-start line-clamp-*`). In wide RTL index rows/cards carrying an Arabic badge above English titles, `ltr:text-left rtl:text-right` locks the start edge beneath the badge while `dir="auto"` keeps Unicode punctuation and end-ellipses accurate. Inline Latin code tokens inside Arabic UI strings wrap in `<bdi dir="ltr" className="font-mono">`.

## Layout

- Max container width `1280px` (`max-w-7xl`) for global chrome, catalog, and instructor/admin dashboards; `1024px–1152px` (`max-w-5xl`/`max-w-6xl`) for auth/contact/about; `65–75ch` inside lesson reading panes.
- Sticky header height fixed at `64px` (`--header-height: 64px`), `scroll-padding-top: 80px`.
- Spacing follows a crisp `4px / 8px` rhythm (`4, 8, 12, 16, 24, 32, 48, 64px`).
- All directional spacing, borders, and positioning use logical Tailwind utilities (`ps-`, `pe-`, `ms-`, `me-`, `border-s`, `border-e`, `start-`, `end-`, `text-start`, `text-end`).
- Mobile touch targets maintain `>=44×44px` (`min-h-11`).

## Elevation & Depth

Flat-first architectural paper system relying primarily on crisp `1px` mountain-line hairlines (`border-mountain`) and tonal surface shifts (`canvas -> paper -> elevated`).
- **Low (`shadow-sheet-sm`):** `0 1px 2px rgba(14, 15, 18, 0.06)` for subtle control separation on Light paper.
- **Floating (`shadow-sheet-md`):** `0 10px 28px -8px rgba(14, 15, 18, 0.14)` for dialogs, sheets, dropdown menus, ribbon frame, and toasts.
- **Material Sheen (`.btn-foil` + `@property --foil-shift`):** Subtle brushed metallic gold shift on hover (`340ms cubic-bezier(0.16, 1, 0.3, 1)`), calm static fallback under `prefers-reduced-motion: reduce`.
- **Scroll & Transitions:** `::view-transition-old/new(root)` (`180ms`) on theme/language flips; progressive pure-`transform` `.sheet-reveal` on below-the-fold sections (opacity always `1`).
- Zero colored glow halos, zero glassmorphism decoration, zero hard neobrutalist offset shadows.

## Shapes

- Sharp architectural corners reflect folded sheet geometry: `2px` (`rounded-xs`) on primary buttons and badges, `4px` (`rounded-sm`) on inputs and cards, `6px–8px` (`rounded-md`/`rounded-lg`) on dialogs and larger panels.
- Primary marketing/hero action uses `.chamfer-cta` (`::before` 6-vertex polygon clip so keyboard `:focus-visible` outline stays completely unclipped).
- Full borders (`border border-mountain` / `border-strong`) separate containers — never thick one-sided `border-t-4` accent bars on rounded cards.

## Components

- **Buttons (`Button`):** Pressed gold-foil primary (`.btn-foil` with obsidian ink `#0E0F12`), obsidian `ink`, blueprint `secondary`, hairline `outline`, `ghost`, `destructive`, `link`. Minimum `44px` height on `default`/`lg`/`icon`.
- **Inputs & Forms (`Input`, `Textarea`, `Label`, `Select`, `PasswordInput`, `FormErrorSummary`):** Crisp `1px` `border-strong` boundaries (`>=3:1`), `44px` height, `bg-surface`, focus ring in `valley-ink` / `dark-valley-ink`, linked inline errors plus focusable `FormErrorSummary`.
- **Navigation (`Navbar`, `Sheet`, `DropdownMenu`, `Breadcrumb`):** Clean `64px` architectural header with desktop diagonal Miura crease wing SVG, `<=4` top-level public links, role-aware account dropdown (hiding privileged routes when `mustChangePassword` is true), RTL-aware Radix `Sheet` mobile drawer with `border-strong` triggers, focus trap, and Escape restore.
- **Signature Component (`HeroWorkspacePreview` — Student-First Tabbed Course Player):** Single calm interactive preview pairing live course progress header (`Progress`), 3 clear tabs (`Lesson` 2-column mini player, `Quick quiz` with timer and instant `<bdi dir="ltr">` feedback, `Assignment` checklist), updating completion `%` live across all tabs.
- **Overlays (`Modal` / `Dialog`, `ConfirmDialog` / `AlertDialog`, `Tooltip`, `SyllabusOverviewDrawer`):** Radix primitives with portal rendering, backdrop scrim, focus trapping, and clean mountain-line headers.
- **Brand Mark (`BrandMark`):** Chamfered obsidian/graphite monolith die (`viewBox="0 0 32 32"`, anodized `#3A4252` bezel in dark/inverted modes, folded pressed gold-foil dog-ear flap, chalk-white `4px` `F` spine/top bar, and `45°`-beveled gold mid-bar with `1.8px` negative-space channel) paired with `"Foundry"` wordmark inside an indivisible `dir="ltr"` lockup (`sm`/`md`/`lg`).

## Do's and Don'ts

### Do:
- **Do** use semantic Tailwind tokens (`bg-canvas`, `bg-surface`, `bg-recessed`, `bg-elevated`, `text-ink`, `text-ink-secondary`, `bg-gold`, `btn-foil`, `text-on-gold`, `bg-valley`, `border-mountain`, `border-strong`) exclusively.
- **Do** keep `.chamfer-cta` clipping on `::before` so keyboard `:focus-visible` rings remain unclipped.
- **Do** wrap the application in Radix `DirectionProvider` inside `LanguageProvider` so `Tabs`, `Sheet`, `Select`, and `DropdownMenu` mirror keyboard arrows and placement in Arabic RTL.
- **Do** use `font-mono-tabular` strictly on pure numbers, timers, grades, and code, and `tabular-nums` on Arabic localized count phrases.
- **Do** keep `prefers-reduced-motion: reduce` calm (`120ms` opacity/color settles, no global `0.01ms` kill).

### Don't:
- **Don't** reintroduce teal (`#0B3B3C`, `#0F766E`, `#0D9488`, `#F0FDFA`, `#CCFBF1`), old amber (`#F59E0B`), or `Plus Jakarta Sans`.
- **Don't** place thick `border-t-4` colored stripes on rounded cards or `.ocean-grid-bg` hairline graph-paper banners.
- **Don't** set white text on gold-foil buttons or drop text below `12px` (`text-xs`).
- **Don't** draw diagonal fold lines behind prose, forms, quizzes, or dense data tables.
- **Don't** add `01 / 02 / 03` decorative monospace badges or cycling 3-column rainbow card trios.
