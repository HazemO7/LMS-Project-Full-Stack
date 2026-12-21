/**
 * @file Data-fetching and state hooks for the admin console tabs (stats, users, courses, staff pool, settings, audit logs).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminAPI } from '../../services/api';
import { buildSettingsPatch, DEFAULT_SETTINGS, normalizeSettingsData } from './adminConstants';

/**
 * Checks whether a request sequence ID still represents the latest in-flight fetch.
 *
 * @param {React.MutableRefObject<number>} reqIdRef - Monotonic request counter ref.
 * @param {number} reqId - Sequence ID captured when the request began.
 * @returns {boolean} True if no newer request has superseded this one.
 */
const isActiveReq = (reqIdRef, reqId) => reqId === reqIdRef.current;

/**
 * Executes an async fetch guarded by a monotonic request ID so stale out-of-order
 * responses cannot overwrite state from newer filters, pages, or mutations.
 *
 * @param {object} params - Fetch configuration.
 * @param {React.MutableRefObject<number>} params.reqIdRef - Sequence counter ref for the resource.
 * @param {(busy: boolean) => void} params.setLoading - Loading state setter.
 * @param {() => void} [params.onStart] - Optional reset hook run before awaiting `task`.
 * @param {(isCurrent: () => boolean, reqId: number) => Promise<void>} params.task - Async fetch body.
 * @param {(message: string) => void} params.onError - Error callback invoked only for the latest request.
 * @param {string} params.fallbackError - Default message when the thrown error has no message.
 * @returns {Promise<void>} Resolves when the guarded task finishes.
 */
const runGuardedFetch = async ({ reqIdRef, setLoading, onStart, task, onError, fallbackError }) => {
  const reqId = ++reqIdRef.current;
  onStart?.();
  setLoading(true);
  try {
    await task(() => isActiveReq(reqIdRef, reqId), reqId);
  } catch (err) {
    if (isActiveReq(reqIdRef, reqId)) onError(err.message || fallbackError);
  } finally {
    if (isActiveReq(reqIdRef, reqId)) setLoading(false);
  }
};

/**
 * Pages through all active users of a single role using cursor pagination (`cursorMode: true`).
 * Avoids offset drift (skipped/duplicated accounts) if users change while loading the full pool.
 *
 * @param {string} role - Target role (`instructor`, `admin`, or `super_admin`).
 * @param {number} reqId - Calling fetch's sequence ID for cancellation checks.
 * @param {React.MutableRefObject<number>} reqIdRef - Shared sequence counter ref.
 * @returns {Promise<object[]>} All fetched active users for the role, or `[]` if superseded.
 */
const fetchAllActiveByRole = async (role, reqId, reqIdRef) => {
  const all = [];
  let cursor = '';
  do {
    const res = await adminAPI.getUsers({ limit: 100, role, status: 'active', cursor, cursorMode: true });
    // Abort early if a newer staff pool refresh superseded this loop.
    if (reqId !== reqIdRef.current) return [];
    all.push(...(res.data || []));
    cursor = res.nextCursor || '';
  } while (cursor);
  return all;
};

/**
 * Merges multiple user lists while preserving first-seen order and deduplicating by `_id`.
 *
 * @param {object[][]} lists - Arrays of user records returned by parallel role queries.
 * @returns {object[]} Unique user records.
 */
const deduplicateUsersById = (lists) => {
  const merged = [];
  const seenIds = new Set();
  for (const list of lists) {
    for (const user of list) {
      if (!seenIds.has(user._id)) {
        seenIds.add(user._id);
        merged.push(user);
      }
    }
  }
  return merged;
};

/**
 * Applies a paginated list response and clamps `currentPage` if deletions shrank `totalPages`.
 *
 * @param {object} res - API list response containing `data` and `totalPages`.
 * @param {number} currentPage - Page number that was requested.
 * @param {{ setTotalPages: (n: number) => void, setPage: (n: number) => void, onItems: (items: object[]) => void }} handlers - State updaters.
 */
const applyPagedListResult = (res, currentPage, handlers) => {
  const totalPages = Math.max(1, res.totalPages || 1);
  handlers.setTotalPages(totalPages);
  // Skip stale page items when clamping triggers an immediate refetch of the last valid page.
  if (currentPage > totalPages) {
    handlers.setPage(totalPages);
    return;
  }
  handlers.onItems(res.data || []);
};

/**
 * Returns a cloned Set with `id` toggled in or out.
 *
 * @param {Set<string>} prev - Previous expanded-ID set.
 * @param {string} id - Identifier to toggle.
 * @returns {Set<string>} Updated Set copy.
 */
const toggleSetItem = (prev, id) => {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

/**
 * Hydrates normalized platform settings and snapshots the baseline for minimal PATCH diffs.
 *
 * @param {object|null} data - Settings payload from the API.
 * @param {React.MutableRefObject<object|null>} baselineRef - Ref holding the last synced settings.
 * @param {object} setters - State setter callbacks.
 */
const applyLoadedSettings = (data, baselineRef, setters) => {
  if (!data) {
    setters.setSettingsLoaded(false);
    setters.setSettingsLoadError('Failed to load platform settings');
    return;
  }
  const normalized = normalizeSettingsData(data);
  baselineRef.current = normalized;
  setters.setSettingsForm(normalized);
  setters.setSettingsLoaded(true);
};

/**
 * Persists a settings PATCH and bumps `reqIdRef` so any overlapping GET cannot clobber the saved values.
 *
 * @param {object} params - Update parameters.
 * @param {object} params.patch - Minimal changed-fields settings patch.
 * @param {React.MutableRefObject<number>} params.reqIdRef - Settings fetch sequence counter ref.
 * @param {React.MutableRefObject<object|null>} params.baselineRef - Baseline settings snapshot ref.
 * @param {object} params.setters - Settings state setters.
 * @param {() => void} params.onSaved - Callback invoked after successful save.
 * @returns {Promise<void>} Resolves once saved state is applied.
 */
const persistSettingsUpdate = async ({ patch, reqIdRef, baselineRef, setters, onSaved }) => {
  const res = await adminAPI.updateSettings(patch);
  // Invalidate any in-flight GET started before this PATCH resolved to avoid stale overwrite.
  reqIdRef.current += 1;
  setters.setSettingsLoading(false);
  if (res?.data) {
    const normalized = normalizeSettingsData(res.data);
    baselineRef.current = normalized;
    setters.setSettingsForm(normalized);
    setters.setSettingsLoadError('');
    setters.setSettingsLoaded(true);
  }
  onSaved();
};

/**
 * Fetches and manages aggregated platform KPI statistics for the admin Overview tab.
 *
 * @param {(message: string) => void} onError - Callback invoked with fetch error messages.
 * @returns {{ stats: object|null, statsLoading: boolean, fetchStats: () => Promise<void> }} Stats state and refresher.
 */
export const useAdminStats = (onError) => {
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const reqIdRef = useRef(0);

  const fetchStats = useCallback(() => runGuardedFetch({
    reqIdRef,
    setLoading: setStatsLoading,
    onError,
    fallbackError: 'Failed to load platform stats',
    task: async (isCurrent) => {
      const res = await adminAPI.getStats();
      if (isCurrent()) setStats(res.data);
    },
  }), [onError]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, statsLoading, fetchStats };
};

/**
 * Computes milliseconds until the next active account lockout expires in the current page.
 * Adds a 50ms cushion so the timer fires strictly after `lockUntil` has elapsed.
 *
 * @param {object[]} users - Loaded user records.
 * @param {number} fetchedAt - Last snapshot timestamp used to filter already-expired locks.
 * @returns {number|null} Delay in ms, or null if no locks are pending expiry.
 */
const findSoonestLockExpiryMs = (users, fetchedAt) => {
  let soonest = Infinity;
  for (const u of users) {
    if (!u.lockUntil) continue;
    const ts = new Date(u.lockUntil).getTime();
    if (ts > fetchedAt && ts < soonest) soonest = ts;
  }
  // +50ms buffer avoids firing early due to clock/timer jitter before the lock expires.
  return soonest === Infinity ? null : Math.max(0, soonest - Date.now() + 50);
};

/**
 * Manages paginated admin user listings, debounced search, role/status filters,
 * and automatic one-shot lock-badge expiry updates without background polling.
 *
 * @param {string} activeTab - Active admin tab ID; fetches run only when `'users'`.
 * @param {(message: string) => void} onError - Error callback.
 * @returns {object} Users state, pagination, filters, and refresh helpers.
 */
export const useAdminUsers = (activeTab, onError) => {
  const [users, setUsers] = useState([]);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [userSearchInput, setUserSearchInput] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [usersRefreshTick, setUsersRefreshTick] = useState(0);
  const reqIdRef = useRef(0);

  const fetchUsers = useCallback(() => runGuardedFetch({
    reqIdRef,
    setLoading: setUsersLoading,
    onError,
    fallbackError: 'Failed to load users',
    task: async (isCurrent) => {
      const res = await adminAPI.getUsers({
        page: usersPage, limit: 10, role: roleFilter, status: statusFilter, search: userSearch,
      });
      if (isCurrent()) {
        applyPagedListResult(res, usersPage, {
          setTotalPages: setUsersTotalPages,
          setPage: setUsersPage,
          onItems: (data) => {
            setFetchedAt(Date.now());
            setUsers(data);
          },
        });
      }
    },
  }), [usersPage, roleFilter, statusFilter, userSearch, onError]);

  useEffect(() => {
    if (activeTab !== 'users') return undefined;
    const trimmed = userSearchInput.trim();
    if (trimmed === userSearch) return undefined;
    const timer = window.setTimeout(() => {
      setUsersPage(1);
      setUserSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activeTab, userSearchInput, userSearch]);

  useEffect(() => {
    if (activeTab === 'users' && usersRefreshTick >= 0) fetchUsers();
  }, [activeTab, fetchUsers, usersRefreshTick]);

  useEffect(() => {
    // Schedule one wake-up for the soonest lock expiry so badges clear without polling.
    const delay = findSoonestLockExpiryMs(users, fetchedAt);
    if (delay === null) return undefined;
    const timer = window.setTimeout(() => setFetchedAt(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [users, fetchedAt]);

  const refreshUsers = useCallback(() => setUsersRefreshTick((n) => n + 1), []);

  return {
    users, fetchedAt, usersLoading, usersPage, usersTotalPages, userSearchInput, userSearch, roleFilter, statusFilter,
    setUsersPage, setUserSearchInput, setUserSearch, setRoleFilter, setStatusFilter, fetchUsers, refreshUsers,
  };
};

/**
 * Manages paginated admin course listings with 300ms debounced search filtering.
 *
 * @param {string} activeTab - Active admin tab ID; fetches run only when `'courses'`.
 * @param {(message: string) => void} onError - Error callback.
 * @returns {object} Courses state, search/pagination setters, and refresh helpers.
 */
export const useAdminCourses = (activeTab, onError) => {
  const [courses, setCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [coursesPage, setCoursesPage] = useState(1);
  const [coursesTotalPages, setCoursesTotalPages] = useState(1);
  const [courseSearchInput, setCourseSearchInput] = useState('');
  const [courseSearch, setCourseSearch] = useState('');
  const [coursesRefreshTick, setCoursesRefreshTick] = useState(0);
  const reqIdRef = useRef(0);

  const fetchCourses = useCallback(() => runGuardedFetch({
    reqIdRef,
    setLoading: setCoursesLoading,
    onError,
    fallbackError: 'Failed to load courses',
    task: async (isCurrent) => {
      const res = await adminAPI.getCourses({ page: coursesPage, limit: 10, search: courseSearch });
      if (isCurrent()) {
        applyPagedListResult(res, coursesPage, {
          setTotalPages: setCoursesTotalPages,
          setPage: setCoursesPage,
          onItems: setCourses,
        });
      }
    },
  }), [coursesPage, courseSearch, onError]);

  useEffect(() => {
    if (activeTab !== 'courses') return undefined;
    const trimmed = courseSearchInput.trim();
    if (trimmed === courseSearch) return undefined;
    const timer = window.setTimeout(() => {
      setCoursesPage(1);
      setCourseSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activeTab, courseSearchInput, courseSearch]);

  useEffect(() => {
    if (activeTab === 'courses' && coursesRefreshTick >= 0) fetchCourses();
  }, [activeTab, fetchCourses, coursesRefreshTick]);

  const refreshCourses = useCallback(() => setCoursesRefreshTick((n) => n + 1), []);

  return {
    courses, setCourses, coursesLoading, coursesPage, coursesTotalPages,
    courseSearchInput, courseSearch, setCoursesPage, setCourseSearchInput, setCourseSearch, fetchCourses, refreshCourses,
  };
};

/**
 * Loads all active instructors, admins, and super-admins via parallel cursor pagination
 * to populate the course ownership transfer dropdown (`super_admin` only).
 *
 * @param {string} activeTab - Active admin tab ID; fetches when `'courses'`.
 * @param {boolean} isSuperAdmin - Skips network calls when false.
 * @returns {{ staffPool: object[], staffPoolLoading: boolean, staffPoolError: string, fetchStaffPool: () => Promise<void> }} Staff pool state.
 */
export const useAdminStaffPool = (activeTab, isSuperAdmin) => {
  const [staffPool, setStaffPool] = useState([]);
  const [staffPoolLoading, setStaffPoolLoading] = useState(false);
  const [staffPoolError, setStaffPoolError] = useState('');
  const reqIdRef = useRef(0);

  const fetchStaffPool = useCallback(() => {
    if (!isSuperAdmin) return Promise.resolve();
    return runGuardedFetch({
      reqIdRef,
      setLoading: setStaffPoolLoading,
      onStart: () => setStaffPoolError(''),
      fallbackError: 'Failed to load eligible owners',
      onError: (msg) => {
        setStaffPool([]);
        setStaffPoolError(msg);
      },
      task: async (isCurrent, reqId) => {
        const lists = await Promise.all([
          fetchAllActiveByRole('instructor', reqId, reqIdRef),
          fetchAllActiveByRole('admin', reqId, reqIdRef),
          fetchAllActiveByRole('super_admin', reqId, reqIdRef),
        ]);
        if (isCurrent()) setStaffPool(deduplicateUsersById(lists));
      },
    });
  }, [isSuperAdmin]);

  useEffect(() => {
    if (activeTab === 'courses') fetchStaffPool();
  }, [activeTab, fetchStaffPool]);

  return { staffPool, staffPoolLoading, staffPoolError, fetchStaffPool };
};

/**
 * Loads, tracks dirty diffs for, and saves global platform settings (`super_admin` only).
 *
 * @param {string} activeTab - Active admin tab ID; fetches when `'settings'`.
 * @param {boolean} isSuperAdmin - Skips fetching for non-super admins.
 * @param {(msg: string) => void} setError - Error banner setter.
 * @param {(msg: string) => void} setSuccessMsg - Success banner setter.
 * @param {(key: string) => string} t - Translation helper.
 * @returns {object} Settings form state, load status, and fetch/submit handlers.
 */
export const useAdminSettings = (activeTab, isSuperAdmin, setError, setSuccessMsg, t) => {
  const [settingsForm, setSettingsForm] = useState(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsLoadError, setSettingsLoadError] = useState('');
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const reqIdRef = useRef(0);
  const baselineRef = useRef(null);

  const fetchSettings = useCallback(() => {
    if (!isSuperAdmin) return Promise.resolve();
    return runGuardedFetch({
      reqIdRef,
      setLoading: setSettingsLoading,
      onStart: () => setSettingsLoadError(''),
      fallbackError: 'Failed to load platform settings',
      onError: (msg) => {
        setSettingsLoaded(false);
        setSettingsLoadError(msg);
      },
      task: async (isCurrent) => {
        const res = await adminAPI.getSettings();
        if (isCurrent()) applyLoadedSettings(res.data, baselineRef, { setSettingsForm, setSettingsLoaded, setSettingsLoadError });
      },
    });
  }, [isSuperAdmin]);

  useEffect(() => {
    if (activeTab === 'settings') fetchSettings();
  }, [activeTab, fetchSettings]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settingsLoaded || settingsSaving) return;
    const patch = buildSettingsPatch(baselineRef.current, settingsForm);
    if (Object.keys(patch).length === 0) {
      setSuccessMsg(t('admin.settingsSavedMsg'));
      return;
    }
    setSettingsSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      await persistSettingsUpdate({
        patch, reqIdRef, baselineRef,
        setters: { setSettingsLoading, setSettingsForm, setSettingsLoaded, setSettingsLoadError },
        onSaved: () => setSuccessMsg(t('admin.settingsSavedMsg')),
      });
    } catch (err) {
      setError(err.message || 'Failed to update settings');
    } finally {
      setSettingsSaving(false);
    }
  };

  return {
    settingsForm, setSettingsForm, settingsLoaded, settingsLoadError,
    settingsLoading, settingsSaving, fetchSettings, handleSaveSettings,
  };
};

/**
 * Manages paginated, action-filtered audit logs and expandable JSON detail rows (`super_admin` only).
 *
 * @param {string} activeTab - Active admin tab ID; fetches when `'audit'`.
 * @param {boolean} isSuperAdmin - Skips fetching for non-super admins.
 * @param {(message: string) => void} onError - Error callback.
 * @returns {object} Audit log state, filter/page setters, and row expansion toggle.
 */
export const useAdminAuditLogs = (activeTab, isSuperAdmin, onError) => {
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [expandedAuditIds, setExpandedAuditIds] = useState(() => new Set());
  const reqIdRef = useRef(0);

  const fetchAuditLogs = useCallback(() => {
    if (!isSuperAdmin) return Promise.resolve();
    return runGuardedFetch({
      reqIdRef,
      setLoading: setAuditLoading,
      onError,
      fallbackError: 'Failed to load audit logs',
      task: async (isCurrent) => {
        const res = await adminAPI.getAuditLogs({ page: auditPage, limit: 15, action: auditActionFilter });
        if (!isCurrent()) return;
        setAuditLogs(res.data || []);
        setAuditTotalPages(res.totalPages || 1);
      },
    });
  }, [isSuperAdmin, auditPage, auditActionFilter, onError]);

  useEffect(() => {
    if (activeTab === 'audit') fetchAuditLogs();
  }, [activeTab, fetchAuditLogs]);

  const toggleAuditDetails = (logId) => setExpandedAuditIds((prev) => toggleSetItem(prev, logId));

  return {
    auditLogs, auditLoading, auditPage, auditTotalPages, auditActionFilter, expandedAuditIds,
    setAuditPage, setAuditActionFilter, toggleAuditDetails,
  };
};
