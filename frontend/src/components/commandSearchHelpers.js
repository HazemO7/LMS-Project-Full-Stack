/**
 * @file Pure shortcut, result-normalization, and quick-action helpers for CommandSearchModal.
 */

export const isCommandSearchShortcut = (event) => {
  if (!event.ctrlKey && !event.metaKey) return false;
  return String(event.key || '').toLowerCase() === 'k';
};

export const normalizeSearchCourses = (res) => {
  if (Array.isArray(res)) return res;
  return res?.courses ?? res?.data ?? [];
};

const getBaseActions = (userToken, t) => [
  { id: 'go-home', label: t('nav.home'), to: '/', iconName: 'home' },
  { id: 'go-courses', label: t('nav.courses'), to: '/courses', iconName: 'courses' },
  userToken
    ? { id: 'go-profile', label: t('nav.profile'), to: '/profile', iconName: 'profile' }
    : { id: 'go-login', label: t('nav.signIn'), to: '/login', iconName: 'login' },
];

const getStaffActions = (permissions, t) => {
  const items = [];
  if (permissions?.canCreateCourse) {
    items.push({ id: 'go-instructor', label: t('nav.instructorStudio'), to: '/instructor', iconName: 'instructor' });
    items.push({ id: 'go-create-course', label: t('nav.createCourse'), to: '/course/new', iconName: 'create' });
  }
  if (permissions?.canAccessAdmin) {
    items.push({ id: 'go-admin', label: t('nav.adminConsole'), to: '/admin', iconName: 'admin' });
  }
  return items;
};

const getUtilityActions = (t) => [
  { id: 'toggle-theme', label: t('search.actionToggleTheme'), action: 'theme', iconName: 'theme' },
  { id: 'toggle-lang', label: t('search.actionToggleLang'), action: 'lang', iconName: 'lang' },
];

export const buildQuickActions = ({ userToken, permissions, t }) => [
  ...getBaseActions(userToken, t),
  ...getStaffActions(permissions, t),
  ...getUtilityActions(t),
];

export const filterQuickActions = (actions, query) => {
  const trimmed = String(query || '').trim().toLowerCase();
  if (!trimmed) return actions;
  return actions.filter((item) => item.label.toLowerCase().includes(trimmed));
};

export const clampActiveIndex = (nextIndex, length) => {
  if (length <= 0) return 0;
  if (nextIndex < 0) return length - 1;
  if (nextIndex >= length) return 0;
  return nextIndex;
};
