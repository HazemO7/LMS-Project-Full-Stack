# Foundry Bilingual Copywriting Guide (EN / AR)

This guide defines the voice, locked bilingual glossary, Arabic RTL/morphology standards, and verification workflow for **Foundry** (`LMS-Project-Full-Stack/frontend`).

---

## 1. Voice & Tone Standard

### English (`en`)
- **Register:** Plain, direct B2–C1 technical English. Favor short sentences and active verbs.
- **Clarity over slogans:** Lead with what the learner or instructor can do. Avoid filler and marketing clichés (e.g., *deeper mastery*, *measurable growth*, *modern teams*, *calm distraction-free*).
- **No developer or infrastructure jargon in UI copy:** Avoid internal terms such as *full-stack*, *nested accordions*, *Light Sheet / Dark Study*, *RTL/LTR*, *brute-force lockout*, *cryptographically hashed*, *reset token*, *invalidates existing tokens*, *module references*, or *SMTP*.
- **No invented claims or timings:** Never claim learner counts, testimonials, pricing, accreditation, or unverified speed promises (e.g., *in seconds*, *in one click*, *quickly*).
- **Honest disclosures:** Preview-only features (such as the Contact form) must clearly state that messages are neither saved nor sent.

### Arabic (`ar`)
- **Register:** Unified Modern Standard Arabic (**الفصحى المعاصرة الواضحة**). Never mix colloquial Egyptian/Levantine phrasing (e.g., `عندك`) or raw developer prefixes (`الـ API`, `الـ Backend`).
- **Natural phrasing, not literal translation:** Write Arabic as a native technical editor would phrase it for Arabic-speaking learners and instructors.
- **Brand name:** Keep **Foundry** untranslated in both languages.

---

## 2. Locked EN ↔ AR Terminology Glossary

Always use the canonical Arabic term across UI labels, server error mappings, plural forms, previews, and course copy:

| Concept | English Term | Required Arabic Term | Avoid |
|---|---|---|---|
| Course / Courses | course / courses | `دورة` / `دورات` (`الدورة` / `الدورات`) | `كورس` / `الكورسات` |
| Module / Modules | module / modules | `وحدة` / `وحدات` (`الوحدة` / `الوحدات`) | `قسم` when referring to a module |
| Lesson / Lessons | lesson / lessons | `درس` / `دروس` (`الدرس` / `الدروس`) | — |
| Assignment / Assignments | assignment / assignments | `واجب` / `واجبات` (`الواجب` / `الواجبات`) | `تكليف` / `تكليفات` |
| Instructor / Instructors | instructor / instructors | `مدرّب` / `مدرّبون` (`المدرّب` / `المدرّبون`) | `مدرس` / `مدرب` (keep the shadda) |
| Student / Learner | student / learner | `طالب` / `متعلّم` | — |
| Timed quiz | timed quiz / quizzes | `اختبار محدّد بوقت` / `اختبارات محدّدة بوقت` | `اختبارات مؤقتة`, `موقوتة` |
| Expired quiz attempt | expired (attempt) | `انتهى الوقت` | `منتهي الصلاحية` |
| Suspend / Suspended | suspend / suspended | `إيقاف` / `موقوف` | `تجميد` |
| Loading state | Loading... / Saving... | `جارٍ التحميل...` / `جارٍ الحفظ...` | `جاري ` |
| File size unit | MB | `ميجابايت` | `(MB)` inside Arabic labels |
| Course catalog | Course catalog | `دليل الدورات` | `كتالوج الكورسات` |
| Light / Dark mode | light / dark theme | `الوضع الفاتح` / `الوضع الداكن` | `الورقة الفاتحة` / `الدراسة الداكنة` |

---

## 3. Arabic RTL & Morphology Checklist

1. **Progressive participle (`جارٍ`):** Always write `جارٍ` (with tanween kasr) rather than `جاري` in loading and action-in-progress states.
2. **Timed vs. temporary:** Use `محدّد بوقت` / `محدّدة بوقت` for timed quizzes (`مؤقتة` means temporary and should only describe temporary passwords or links).
3. **No hanging `لـ` in split headlines:** In hero slides where `titleLead` and `titleAccent` render separately, `titleLead` must always end with a complete standalone word (never a dangling `لـ`).
4. **Unicode bidi isolates for Latin tokens:** When embedding **Foundry** or Latin names immediately before Arabic punctuation (e.g., `؟`), wrap the Latin word with `\u2066...\u2069` (as in `\u2066Foundry\u2069؟`).
5. **Arabic plural rules (`COUNT_FORMS`):** Every countable noun in `COUNT_FORMS` must define `zero`, `one`, `two`, `few` (3–10), and `many` (11+). Use `formatCount(count, noun)` in components rather than concatenating numbers and nouns manually.
6. **Upload/S3 error contract:** The Arabic strings asserted by `frontend/src/services/__tests__/directUploadClient.test.js` must remain unchanged unless the test contract is updated intentionally alongside the translation.

---

## 4. Developer Workflow for Adding or Editing Copy

1. **Never hardcode visible text in JSX** — even for `sr-only` labels like `(opens in a new tab)`. Add paired keys to both `TRANSLATIONS.en` and `TRANSLATIONS.ar` in `frontend/src/i18n/translations.js`.
2. **Keep `{{placeholders}}` identical** between English and Arabic values for every key.
3. **Follow the glossary and tone standard** in Sections 1–3.
4. **Run automated checks** from `frontend/`:
   ```bash
   npm test && npm run lint && npm run build
   ```
   `src/i18n/__tests__/translations.test.js` automatically enforces:
   - EN/AR key parity and non-empty strings
   - Exact `{{placeholder}}` token parity per key
   - Static `t('...')` source coverage across `frontend/src`
   - Arabic glossary and morphology rules (`دورة`, `واجب`, `مدرّب`, `إيقاف`, `محدّدة بوقت`, `جارٍ`, no hanging `لـ`, no colloquialisms)
   - Arabic and English pluralization accuracy in `formatPluralCount`

---

## 5. Course Authoring Copywriting Checklist (EN & AR)

Use this template when drafting new course, module, lesson, quiz, or assignment content:

### Course Overview
- **Title:** Specific topic + level or focus (e.g., *Distributed Systems in Practice* / *تطبيقات الأنظمة الموزّعة*).
- **Summary (2–3 sentences):** What learners will build or understand, prerequisites, and the core topics covered.
- **No hype:** Avoid vague promises like "master everything" or "become an expert fast."

### Module & Lesson Content
- **Module objective:** One sentence stating what learners can do after completing the module.
- **Lesson description:** One crisp line summarizing the concept or task covered.
- **Markdown notes:** Short paragraphs, clear headings, runnable/copyable code fences with language tags, and descriptive link text (never "click here").

### Quizzes & Assignments
- **Quiz prompt:** State the question unambiguously; keep all answer options similar in length and grammatical form.
- **Quiz explanation:** Briefly explain *why* the correct answer works (and why the main distractor does not).
- **Assignment brief:** List concrete deliverables, accepted formats (PDF / images / external link), deadline policy (late allowed or closed), and grading criteria.
