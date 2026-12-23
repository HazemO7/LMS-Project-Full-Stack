/**
 * @file Public syllabus overview drawer shown from the Home (`/`) course index.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

const getInstructorName = (course) => {
  if (!course?.instructor) return '';
  if (typeof course.instructor === 'string') return course.instructor;
  return course.instructor.name || course.instructor.fullName || '';
};

const isPopulatedModule = (mod) => {
  if (!mod || typeof mod !== 'object') return false;
  return Boolean(mod.title);
};

const getSyllabusOverviewMeta = (course, userToken, t) => {
  const id = course._id || course.id;
  const modules = Array.isArray(course.modules) ? course.modules : [];
  const isAuthed = Boolean(userToken);

  return {
    title: course.title || t('home.untitledCourse'),
    modules,
    populatedModules: modules.filter(isPopulatedModule),
    instructorName: getInstructorName(course),
    ctaTo: isAuthed ? `/course/${id}` : '/login',
    ctaState: isAuthed ? undefined : { from: { pathname: `/course/${id}` } },
    ctaLabel: isAuthed ? t('home.openCourse') : t('home.signInToEnroll'),
  };
};

const SyllabusModuleRow = ({ mod, index, formatCount }) => {
  const lessonCount = Array.isArray(mod.lessons) ? mod.lessons.length : null;

  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="font-mono-tabular text-xs font-semibold text-ink-muted">
          {index + 1}.
        </span>
        <span dir="auto" className="truncate text-sm font-medium text-ink ltr:text-left rtl:text-right">
          {mod.title}
        </span>
      </span>
      {lessonCount !== null && (
        <span className="shrink-0 tabular-nums text-xs text-ink-muted">
          {formatCount(lessonCount, 'lesson')}
        </span>
      )}
    </li>
  );
};

const SyllabusModulesBody = ({ modules, populatedModules, formatCount, t }) => {
  if (modules.length === 0) {
    return (
      <div className="mt-2.5 rounded-sm border border-mountain bg-recessed p-4">
        <p className="text-sm font-semibold text-ink">{t('home.upcomingSyllabus')}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          {t('home.upcomingSyllabusNote')}
        </p>
      </div>
    );
  }
  if (populatedModules.length === 0) {
    return (
      <div className="mt-2.5 rounded-sm border border-mountain bg-recessed p-4">
        <p className="tabular-nums text-sm font-semibold text-ink">
          {formatCount(modules.length, 'module')}
        </p>
      </div>
    );
  }
  return (
    <ol className="mt-2.5 divide-y divide-mountain rounded-sm border border-mountain bg-surface">
      {populatedModules.map((mod, index) => (
        <SyllabusModuleRow
          key={mod._id || mod.id || index}
          mod={mod}
          index={index}
          formatCount={formatCount}
        />
      ))}
    </ol>
  );
};

const SyllabusDrawerHeader = ({ meta, formatCount, t }) => (
  <SheetHeader className="border-b border-mountain pb-4">
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={meta.modules.length > 0 ? 'gold' : 'default'}>
        <span className="tabular-nums">{formatCount(meta.modules.length, 'module')}</span>
      </Badge>
      {meta.instructorName && (
        <span className="text-xs text-ink-muted">
          {t('home.instructorLabel')}:{' '}
          <span dir="auto" className="font-medium text-ink">
            {meta.instructorName}
          </span>
        </span>
      )}
    </div>
    <SheetTitle dir="auto" className="break-words pt-2 text-lg leading-snug ltr:text-left rtl:text-right">
      {meta.title}
    </SheetTitle>
    <SheetDescription className="sr-only">{t('home.syllabusOverview')}</SheetDescription>
  </SheetHeader>
);

export const SyllabusOverviewDrawer = ({
  course,
  open,
  onOpenChange,
  userToken,
  isRtl,
  formatCount,
  t,
}) => {
  if (!course) return null;
  const meta = getSyllabusOverviewMeta(course, userToken, t);
  const closeDrawer = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isRtl ? 'start' : 'end'}
        closeLabel={t('home.closeOverview')}
        className="w-[min(30rem,94vw)] justify-between overflow-y-auto p-6"
      >
        <div className="space-y-5">
          <SyllabusDrawerHeader meta={meta} formatCount={formatCount} t={t} />
          {course.description && (
            <p
              dir="auto"
              className="break-words text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
            >
              {course.description}
            </p>
          )}
          <div>
            <h3 className="text-xs font-semibold text-ink">{t('home.modulesIncluded')}</h3>
            <SyllabusModulesBody
              modules={meta.modules}
              populatedModules={meta.populatedModules}
              formatCount={formatCount}
              t={t}
            />
          </div>
        </div>

        <div className="border-t border-mountain pt-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button asChild className="flex-1">
              <Link to={meta.ctaTo} state={meta.ctaState} onClick={closeDrawer}>
                {meta.ctaLabel}
                <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
              </Link>
            </Button>
            <Button type="button" variant="outline" onClick={closeDrawer}>
              {t('home.closeOverview')}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
