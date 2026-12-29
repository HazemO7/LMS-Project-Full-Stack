/**
 * @file Node 22 unit tests guarding EN/AR i18n parity, placeholder safety,
 * static source key coverage, Arabic glossary rules, and pluralization.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COUNT_FORMS, TRANSLATIONS, formatPluralCount } from '../translations.js';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PLACEHOLDER_RE = /\{\{([^}]+)\}\}/g;
const LITERAL_T_CALL_RE = /\bt\(\s*['"]([^'"`]+)['"]/g;

const BANNED_AR_RULES = [
  { name: 'Use دورة/دورات instead of كورس', pattern: /كورس/ },
  { name: 'Use واجب/واجبات instead of تكليف', pattern: /تكليف/ },
  { name: 'Use مدرّب instead of مدرس', pattern: /مدرس/ },
  { name: 'Use مدرّب with shadda instead of مدرب', pattern: /مدرب/ },
  { name: 'Use إيقاف instead of تجميد', pattern: /تجميد/ },
  { name: 'Use محدّدة بوقت instead of مؤقت for timed quizzes', pattern: /اختبار(?:ات)?\s+مؤقت/ },
  { name: 'Use انتهى الوقت instead of منتهي/منتهية الصلاحية', pattern: /منتهي[ةه]?\s+الصلاحية/ },
  { name: 'Avoid hanging لـ at end of split headline', pattern: /\s?لـ$/ },
  { name: 'Avoid colloquial phrasing or raw dev prefixes', pattern: /عندك|الـ\s*Backend|الـ\s*API/ },
  { name: 'Use جارٍ instead of جاري', pattern: /(?:^|\s)جاري(?:\s|$)/ },
  { name: 'Use ميجابايت instead of (MB) in Arabic labels', pattern: /\(MB\)/ },
];

const extractPlaceholders = (text) =>
  [...String(text).matchAll(PLACEHOLDER_RE)].map((match) => match[1].trim()).sort();

const collectSourceFiles = (dir, acc = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') collectSourceFiles(fullPath, acc);
      continue;
    }
    if (/\.(js|jsx)$/.test(entry.name) && fullPath !== path.join(SRC_ROOT, 'i18n', 'translations.js')) {
      acc.push(fullPath);
    }
  }
  return acc;
};

const collectLiteralTranslationKeys = (files) => {
  const keys = new Set();
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(LITERAL_T_CALL_RE)) {
      keys.add(match[1]);
    }
  }
  return [...keys].sort();
};

const findArabicRuleViolations = (entries) => {
  const violations = [];
  for (const [key, value] of entries) {
    for (const rule of BANNED_AR_RULES) {
      if (rule.pattern.test(value)) {
        violations.push(`${key}: ${rule.name} -> "${value}"`);
      }
    }
  }
  return violations;
};

test('TRANSLATIONS has exact EN/AR key parity and non-empty string values', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const arKeys = Object.keys(TRANSLATIONS.ar).sort();

  assert.deepEqual(arKeys, enKeys);

  for (const lang of ['en', 'ar']) {
    for (const [key, value] of Object.entries(TRANSLATIONS[lang])) {
      assert.equal(typeof value, 'string', `${lang}.${key} must be a string`);
      assert.equal(value.trim().length > 0, true, `${lang}.${key} must not be empty`);
    }
  }
});

test('TRANSLATIONS has identical {{placeholder}} tokens across EN and AR', () => {
  const mismatches = [];
  for (const key of Object.keys(TRANSLATIONS.en)) {
    const enTokens = extractPlaceholders(TRANSLATIONS.en[key]);
    const arTokens = extractPlaceholders(TRANSLATIONS.ar[key]);
    if (JSON.stringify(enTokens) !== JSON.stringify(arTokens)) {
      mismatches.push({ key, enTokens, arTokens });
    }
  }
  assert.deepEqual(mismatches, []);
});

test('all static t() keys in frontend/src exist in both EN and AR catalogs', () => {
  const sourceFiles = collectSourceFiles(SRC_ROOT);
  const usedKeys = collectLiteralTranslationKeys(sourceFiles);
  assert.equal(usedKeys.length > 0, true);

  const missingInEn = usedKeys.filter((key) => !(key in TRANSLATIONS.en));
  const missingInAr = usedKeys.filter((key) => !(key in TRANSLATIONS.ar));

  assert.deepEqual({ missingInEn, missingInAr }, { missingInEn: [], missingInAr: [] });
});

test('Arabic UI catalog and COUNT_FORMS follow the locked glossary and morphology rules', () => {
  const countFormEntries = Object.entries(COUNT_FORMS).flatMap(([noun, locales]) =>
    Object.entries(locales.ar).map(([form, value]) => [`COUNT_FORMS.${noun}.ar.${form}`, value])
  );
  const violations = findArabicRuleViolations([
    ...Object.entries(TRANSLATIONS.ar),
    ...countFormEntries,
  ]);
  assert.deepEqual(violations, []);
});

test('formatPluralCount formats course and assignment counts across EN and AR rules', () => {
  assert.equal(formatPluralCount(0, 'course', 'en'), '0 courses');
  assert.equal(formatPluralCount(1, 'course', 'en'), '1 course');
  assert.equal(formatPluralCount(2, 'course', 'en'), '2 courses');
  assert.equal(formatPluralCount(5, 'course', 'en'), '5 courses');
  assert.equal(formatPluralCount(12, 'course', 'en'), '12 courses');

  assert.equal(formatPluralCount(0, 'course', 'ar'), '0 دورات');
  assert.equal(formatPluralCount(1, 'course', 'ar'), 'دورة واحدة');
  assert.equal(formatPluralCount(2, 'course', 'ar'), 'دورتان');
  assert.equal(formatPluralCount(5, 'course', 'ar'), '5 دورات');
  assert.equal(formatPluralCount(12, 'course', 'ar'), '12 دورة');

  assert.equal(formatPluralCount(0, 'assignment', 'en'), '0 assignments');
  assert.equal(formatPluralCount(1, 'assignment', 'en'), '1 assignment');
  assert.equal(formatPluralCount(2, 'assignment', 'en'), '2 assignments');
  assert.equal(formatPluralCount(5, 'assignment', 'en'), '5 assignments');
  assert.equal(formatPluralCount(12, 'assignment', 'en'), '12 assignments');

  assert.equal(formatPluralCount(0, 'assignment', 'ar'), '0 واجبات');
  assert.equal(formatPluralCount(1, 'assignment', 'ar'), 'واجب واحد');
  assert.equal(formatPluralCount(2, 'assignment', 'ar'), 'واجبان');
  assert.equal(formatPluralCount(5, 'assignment', 'ar'), '5 واجبات');
  assert.equal(formatPluralCount(12, 'assignment', 'ar'), '12 واجباً');
});
