/**
 * @file Pure data builders for the About page sections, keeping JSX components focused and concise.
 */
import { canAuthorCourses, isAdminOrSuper } from '@/utils/roleUtils';

const ROLE_CARD_TONES = [
  'border-valley-line bg-cobalt-soft text-cobalt-ink',
  'border-gold/40 bg-gold-soft text-gold-ink',
  'border-success-border bg-success-bg text-success',
];

export const resolveCatalogDisplay = (courseCount, formatCount, t) =>
  courseCount > 0 ? formatCount(courseCount, 'course') : t('about.statCoursesFallback');

export const buildPlatformStats = ({ courseCount, formatCount, t }) => [
  {
    iconName: 'books',
    barClass: 'bg-cobalt',
    toneClass: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
    label: t('about.statCoursesLabel'),
    value: resolveCatalogDisplay(courseCount, formatCount, t),
    isNumeric: courseCount > 0,
  },
  {
    iconName: 'users',
    barClass: 'bg-indigo',
    toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
    label: t('about.statRolesLabel'),
    value: t('about.statRolesValue'),
    isNumeric: false,
  },
  {
    iconName: 'stack',
    barClass: 'bg-gold',
    toneClass: 'border-gold/40 bg-gold-soft text-gold-ink',
    label: t('about.statFormatsLabel'),
    value: t('about.statFormatsValue'),
    isNumeric: false,
  },
  {
    iconName: 'globe',
    barClass: 'bg-success-fill',
    toneClass: 'border-success-border bg-success-bg text-success',
    label: t('about.statExperienceLabel'),
    value: t('about.statExperienceValue'),
    isNumeric: false,
  },
];

export const buildFormatItems = (t) => [
  {
    iconName: 'video',
    toneClass: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
    title: t('about.format1Title'),
    body: t('about.format1Body'),
  },
  {
    iconName: 'pdf',
    toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
    title: t('about.format2Title'),
    body: t('about.format2Body'),
  },
  {
    iconName: 'article',
    toneClass: 'border-success-border bg-success-bg text-success',
    title: t('about.format3Title'),
    body: t('about.format3Body'),
  },
  {
    iconName: 'images',
    toneClass: 'border-gold/40 bg-gold-soft text-gold-ink',
    title: t('about.format4Title'),
    body: t('about.format4Body'),
  },
  {
    iconName: 'timer',
    toneClass: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
    title: t('about.format5Title'),
    body: t('about.format5Body'),
  },
  {
    iconName: 'upload',
    toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
    title: t('about.format6Title'),
    body: t('about.format6Body'),
  },
];

const withRoleTones = (items) =>
  items.map((item, idx) => ({
    ...item,
    toneClass: ROLE_CARD_TONES[idx % ROLE_CARD_TONES.length],
  }));

export const buildRoleTabs = ({ userToken, currentUser, t }) => {
  const isStaff = Boolean(userToken && canAuthorCourses(currentUser));
  const isAdmin = Boolean(userToken && isAdminOrSuper(currentUser));

  return [
    {
      id: 'student',
      tabLabel: t('about.roleStudentTab'),
      iconName: 'graduation',
      ctaTo: '/courses',
      ctaLabel: t('about.roleStudentCta'),
      items: withRoleTones([
        { iconName: 'compass', title: t('about.roleStudent1Title'), body: t('about.roleStudent1Body') },
        { iconName: 'timer', title: t('about.roleStudent2Title'), body: t('about.roleStudent2Body') },
        { iconName: 'checks', title: t('about.roleStudent3Title'), body: t('about.roleStudent3Body') },
      ]),
    },
    {
      id: 'instructor',
      tabLabel: t('about.roleInstructorTab'),
      iconName: 'teacher',
      ctaTo: isStaff ? '/instructor' : '/login',
      ctaLabel: isStaff ? t('about.roleInstructorCtaAuthed') : t('about.roleInstructorCtaGuest'),
      items: withRoleTones([
        { iconName: 'bookOpen', title: t('about.roleInstructor1Title'), body: t('about.roleInstructor1Body') },
        { iconName: 'listChecks', title: t('about.roleInstructor2Title'), body: t('about.roleInstructor2Body') },
        { iconName: 'csv', title: t('about.roleInstructor3Title'), body: t('about.roleInstructor3Body') },
      ]),
    },
    {
      id: 'admin',
      tabLabel: t('about.roleAdminTab'),
      iconName: 'shield',
      ctaTo: isAdmin ? '/admin' : '/contact',
      ctaLabel: isAdmin ? t('about.roleAdminCtaAuthed') : t('about.roleAdminCtaGuest'),
      items: withRoleTones([
        { iconName: 'users', title: t('about.roleAdmin1Title'), body: t('about.roleAdmin1Body') },
        { iconName: 'path', title: t('about.roleAdmin2Title'), body: t('about.roleAdmin2Body') },
        { iconName: 'lock', title: t('about.roleAdmin3Title'), body: t('about.roleAdmin3Body') },
      ]),
    },
  ];
};

export const buildJourneySteps = (t) => [
  { number: '01', iconName: 'userPlus', title: t('about.guide1Title'), body: t('about.guide1Body') },
  { number: '02', iconName: 'compass', title: t('about.guide2Title'), body: t('about.guide2Body') },
  { number: '03', iconName: 'play', title: t('about.guide3Title'), body: t('about.guide3Body') },
  { number: '04', iconName: 'checkCircle', title: t('about.guide4Title'), body: t('about.guide4Body') },
];

export const buildArchitecturePillars = (t) => [
  {
    iconName: 'books',
    barClass: 'bg-cobalt',
    toneClass: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
    title: t('about.f1Title'),
    body: t('about.f1Body'),
  },
  {
    iconName: 'lock',
    barClass: 'bg-indigo',
    toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
    title: t('about.f2Title'),
    body: t('about.f2Body'),
  },
  {
    iconName: 'path',
    barClass: 'bg-success-fill',
    toneClass: 'border-success-border bg-success-bg text-success',
    title: t('about.f3Title'),
    body: t('about.f3Body'),
  },
];
