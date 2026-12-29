/**
 * @file Global Ctrl+K / Cmd+K quick search palette and navbar trigger button.
 */
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ChalkboardTeacher,
  Globe,
  House,
  MagnifyingGlass,
  Moon,
  Plus,
  ShieldCheck,
  SignIn,
  UserCircle,
} from '@phosphor-icons/react';
import { coursesAPI } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  buildQuickActions,
  clampActiveIndex,
  filterQuickActions,
  isCommandSearchShortcut,
  normalizeSearchCourses,
} from './commandSearchHelpers';

const ACTION_ICONS = {
  home: House,
  courses: BookOpen,
  profile: UserCircle,
  login: SignIn,
  instructor: ChalkboardTeacher,
  create: Plus,
  admin: ShieldCheck,
  theme: Moon,
  lang: Globe,
};

const EMPTY_SEARCH_STATE = { query: '', courses: [], loading: false };

const useCommandCourses = (open, query) => {
  const [state, setState] = useState(EMPTY_SEARCH_STATE);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    const trimmed = query.trim();
    const timer = setTimeout(() => {
      setState((prev) => ({ ...prev, query: trimmed, loading: true }));
      coursesAPI
        .getAll(1, 6, trimmed)
        .then((res) => {
          if (!active) return;
          setState({ query: trimmed, courses: normalizeSearchCourses(res), loading: false });
        })
        .catch(() => {
          if (active) setState({ query: trimmed, courses: [], loading: false });
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  return state;
};

const useShortcutListener = (open, onOpenChange) => {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!isCommandSearchShortcut(event)) return;
      event.preventDefault();
      onOpenChange(!open);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);
};

export const NavbarSearchTrigger = ({ onOpen, compact = false, t }) => {
  if (compact) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('search.triggerAria')}
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-strong bg-recessed/60 text-ink transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-valley-ink sm:h-10 sm:w-10"
      >
        <MagnifyingGlass size={18} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('search.triggerAria')}
      className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-sm border border-mountain bg-recessed/70 px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-strong hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
    >
      <MagnifyingGlass size={15} aria-hidden="true" className="text-ink-muted" />
      <span>{t('search.triggerLabel')}</span>
      <kbd
        dir="ltr"
        className="hidden rounded-xs border border-mountain bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted xl:inline-block"
      >
        Ctrl K
      </kbd>
    </button>
  );
};

const CommandSearchInput = ({ query, onChange, onKeyDown, t }) => (
  <div className="flex items-center gap-2.5 border-b border-mountain bg-surface px-4 py-3">
    <MagnifyingGlass size={18} aria-hidden="true" className="shrink-0 text-cobalt-ink" />
    <input
      type="text"
      autoFocus
      value={query}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={t('search.inputPlaceholder')}
      aria-label={t('search.dialogTitle')}
      className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
    />
    <kbd
      dir="ltr"
      className="shrink-0 rounded-xs border border-mountain bg-recessed px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted"
    >
      Esc
    </kbd>
  </div>
);

const CommandCourseRow = ({ course, active, onHover, onSelect, formatCount }) => {
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const rowClass = active
    ? 'bg-cobalt-soft text-cobalt-ink'
    : 'text-ink hover:bg-recessed/70';

  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onClick={onSelect}
      className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-sm px-3 py-2 text-start transition-colors ${rowClass}`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <BookOpen size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
        <span className="min-w-0">
          <span dir="auto" className="block truncate text-sm font-semibold ltr:text-left rtl:text-right">
            {course.title}
          </span>
          {course.instructor?.name && (
            <span className="block truncate text-xs text-ink-muted">
              {course.instructor.name}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <Badge variant={active ? 'cobalt' : 'default'} className="font-mono-tabular">
          {formatCount(moduleCount, 'module')}
        </Badge>
        <ArrowRight size={14} aria-hidden="true" className="text-ink-muted rtl:rotate-180" />
      </span>
    </button>
  );
};

const CommandActionRow = ({ item, active, onHover, onSelect }) => {
  const Icon = ACTION_ICONS[item.iconName] || ArrowRight;
  const rowClass = active
    ? 'bg-cobalt-soft text-cobalt-ink'
    : 'text-ink-secondary hover:bg-recessed/70 hover:text-ink';

  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onClick={onSelect}
      className={`flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-3 py-2 text-start text-sm font-medium transition-colors ${rowClass}`}
    >
      <span className="flex items-center gap-2.5">
        <Icon size={16} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
        <span>{item.label}</span>
      </span>
      <ArrowRight size={13} aria-hidden="true" className="text-ink-muted rtl:rotate-180" />
    </button>
  );
};

const CommandCourseSection = ({ loading, courses, activeIndex, onHover, onSelect, formatCount, t }) => {
  if (!loading && courses.length === 0) return null;
  return (
    <div className="mb-3">
      <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
        {t('search.coursesHeading')}
      </p>
      {loading && courses.length === 0 ? (
        <p className="px-3 py-2 text-xs text-ink-muted">{t('search.loading')}</p>
      ) : (
        <div className="space-y-0.5">
          {courses.map((course, idx) => (
            <CommandCourseRow
              key={course._id || course.id}
              course={course}
              active={activeIndex === idx}
              onHover={() => onHover(idx)}
              onSelect={() => onSelect(course)}
              formatCount={formatCount}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const CommandActionSection = ({ actions, offset, activeIndex, onHover, onSelect, t }) => {
  if (actions.length === 0) return null;
  return (
    <div>
      <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
        {t('search.actionsHeading')}
      </p>
      <div className="space-y-0.5">
        {actions.map((item, idx) => (
          <CommandActionRow
            key={item.id}
            item={item}
            active={activeIndex === offset + idx}
            onHover={() => onHover(offset + idx)}
            onSelect={() => onSelect(item)}
          />
        ))}
      </div>
    </div>
  );
};

const CommandFooterBar = ({ t }) => (
  <div className="hidden flex-wrap items-center gap-4 border-t border-mountain bg-recessed/60 px-4 py-2 text-[11px] text-ink-muted sm:flex">
    <span className="inline-flex items-center gap-1.5">
      <kbd dir="ltr" className="rounded-xs border border-mountain bg-surface px-1 py-0.5 font-mono text-[10px]">↑↓</kbd>
      {t('search.hintNavigate')}
    </span>
    <span className="inline-flex items-center gap-1.5">
      <kbd dir="ltr" className="rounded-xs border border-mountain bg-surface px-1 py-0.5 font-mono text-[10px]">↵</kbd>
      {t('search.hintOpen')}
    </span>
    <span className="inline-flex items-center gap-1.5">
      <kbd dir="ltr" className="rounded-xs border border-mountain bg-surface px-1 py-0.5 font-mono text-[10px]">Esc</kbd>
      {t('search.hintClose')}
    </span>
  </div>
);

const executeCommandSelection = ({ item, navigate, onToggleTheme, onToggleLanguage, close }) => {
  close();
  if (item.kind === 'course') {
    navigate(`/course/${item.value._id || item.value.id}`);
    return;
  }
  const action = item.value;
  if (action.to) navigate(action.to);
  if (action.action === 'theme') onToggleTheme();
  if (action.action === 'lang') onToggleLanguage();
};

export const CommandSearchModal = ({
  open,
  onOpenChange,
  userToken,
  permissions,
  onToggleTheme,
  onToggleLanguage,
  formatCount,
  t,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const { courses, loading } = useCommandCourses(open, query);

  useShortcutListener(open, onOpenChange);

  const actions = filterQuickActions(
    buildQuickActions({ userToken, permissions, t }),
    query
  );
  const combined = [
    ...courses.map((value) => ({ kind: 'course', value })),
    ...actions.map((value) => ({ kind: 'action', value })),
  ];
  const safeIndex = clampActiveIndex(activeIndex, combined.length);
  const closePalette = () => {
    onOpenChange(false);
    setQuery('');
    setActiveIndex(0);
  };
  const selectItem = (item) =>
    executeCommandSelection({ item, navigate, onToggleTheme, onToggleLanguage, close: closePalette });

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(clampActiveIndex(safeIndex + 1, combined.length));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(clampActiveIndex(safeIndex - 1, combined.length));
      return;
    }
    if (event.key === 'Enter' && combined[safeIndex]) {
      event.preventDefault();
      selectItem(combined[safeIndex]);
    }
  };

  const handleDialogOpenChange = (nextOpen) => {
    if (!nextOpen) {
      closePalette();
      return;
    }
    onOpenChange(true);
  };

  const showEmpty = !loading && combined.length === 0;

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        showClose={false}
        className="top-[8%] max-w-xl translate-y-0 gap-0 p-0 sm:top-[14%]"
      >
        <DialogTitle className="sr-only">{t('search.dialogTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('search.dialogDescription')}</DialogDescription>

        <CommandSearchInput
          query={query}
          onChange={(val) => {
            setQuery(val);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          t={t}
        />

        <div className="max-h-[min(60vh,24rem)] overflow-y-auto p-2.5">
          {showEmpty ? (
            <p className="py-8 text-center text-sm text-ink-muted">{t('search.noResults')}</p>
          ) : (
            <>
              <CommandCourseSection
                loading={loading}
                courses={courses}
                activeIndex={safeIndex}
                onHover={setActiveIndex}
                onSelect={(course) => selectItem({ kind: 'course', value: course })}
                formatCount={formatCount}
                t={t}
              />
              <CommandActionSection
                actions={actions}
                offset={courses.length}
                activeIndex={safeIndex}
                onHover={setActiveIndex}
                onSelect={(action) => selectItem({ kind: 'action', value: action })}
                t={t}
              />
            </>
          )}
        </div>

        <CommandFooterBar t={t} />
      </DialogContent>
    </Dialog>
  );
};
