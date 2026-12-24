/**
 * @file Access gate shown when a viewer opens a course without access to its curriculum.
 */

import React from 'react';
import { ArrowRight, BookOpen, LockKey } from '@phosphor-icons/react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

/**
 * Renders an enrollment prompt for students or an informational staff-only notice when access is denied.
 *
 * @param {object} props Component props.
 * @param {boolean} props.isStudent Whether the current user has the student role.
 * @param {boolean} props.enrolling Whether enrollment submission is in progress.
 * @param {Function} props.onEnroll Click handler triggered to enroll the student.
 * @param {number} [props.moduleCount=0] Optional module count badge displayed before enrolling.
 * @param {Function} [props.formatCount] Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Enrollment gate card.
 */
export const CourseEnrollmentGate = ({
  isStudent,
  enrolling,
  onEnroll,
  moduleCount = 0,
  formatCount,
  t,
}) => (
  <div className="rounded-md border border-mountain bg-surface p-8 text-center shadow-[var(--shadow-sheet-sm)] sm:p-12">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
      <LockKey size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-2xl font-bold text-ink">
      {isStudent ? t('player.enrollGateTitle') : t('player.staffGateTitle')}
    </h2>
    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-secondary">
      {isStudent ? t('player.enrollGateBody') : t('player.enrollStudentOnly')}
    </p>
    {moduleCount > 0 && formatCount && (
      <div className="mt-4">
        <Badge variant="default" className="px-3 py-1 tabular-nums">
          <BookOpen size={14} weight="duotone" aria-hidden="true" />
          {formatCount(moduleCount, 'module')}
        </Badge>
      </div>
    )}
    {isStudent && (
      <Button
        type="button"
        size="lg"
        onClick={onEnroll}
        disabled={enrolling}
        className="mt-6"
      >
        {enrolling ? t('player.enrolling') : t('player.enrollBtn')}
        <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
      </Button>
    )}
  </div>
);
