/**
 * @file Authenticated student continue-learning banner shown on the Home page.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from '@phosphor-icons/react';
import { coursesAPI, filesAPI, progressAPI } from '@/services/api';
import { CourseCoverArt } from '@/components/course/CourseCoverArt';
import { getAssetId } from '@/components/media/mediaFormatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

const parseTimestamp = (value) => {
  const ts = value ? Date.parse(value) : NaN;
  return Number.isFinite(ts) ? ts : 0;
};

const pickMostRecentEnrollment = (res) => {
  const enrollments = Array.isArray(res?.data)
    ? res.data.filter((item) => item?.course)
    : [];
  if (enrollments.length === 0) return { latest: null, count: 0 };

  const sorted = [...enrollments].sort((a, b) => {
    const aTs = parseTimestamp(a.updatedAt || a.createdAt || a.course.updatedAt || a.course.createdAt);
    const bTs = parseTimestamp(b.updatedAt || b.createdAt || b.course.updatedAt || b.course.createdAt);
    return bTs - aTs;
  });

  return { latest: sorted[0].course, count: enrollments.length };
};

const getInstructorName = (instructor) => {
  if (typeof instructor === 'string') return instructor;
  return instructor?.name || instructor?.fullName || '';
};

const ContinueLearningCover = ({ course, thumbId, failedThumbId, onThumbError }) => {
  if (!thumbId || failedThumbId === thumbId) {
    return (
      <CourseCoverArt
        seed={course._id || course.id || course.title}
        heightClass="h-44 lg:h-full"
      />
    );
  }
  return (
    <div className="h-44 w-full overflow-hidden border-b border-mountain bg-recessed lg:h-full lg:border-e lg:border-b-0">
      <img
        src={filesAPI.getFileUrl(thumbId)}
        alt={course.title || ''}
        loading="lazy"
        onError={() => onThumbError(thumbId)}
        className="h-full w-full object-cover"
      />
    </div>
  );
};

export const ContinueLearningSection = ({ userToken, currentUser, formatCount, t }) => {
  const isStudent = Boolean(userToken && currentUser?.role === 'student');
  const [state, setState] = useState({ ownerToken: null, course: null, enrolledCount: 0, progress: null });
  const [failedThumbId, setFailedThumbId] = useState('');

  useEffect(() => {
    if (!isStudent) return undefined;

    let active = true;
    coursesAPI
      .getMyCourses()
      .then(async (res) => {
        if (!active) return;
        const { latest, count } = pickMostRecentEnrollment(res);
        if (!latest) {
          setState({ ownerToken: userToken, course: null, enrolledCount: 0, progress: null });
          return;
        }
        const courseId = latest._id ?? latest.id;
        let progress = null;
        try {
          progress = await progressAPI.getCourseProgress(courseId);
        } catch {
          progress = null;
        }
        if (active) {
          setState({ ownerToken: userToken, course: latest, enrolledCount: count, progress });
        }
      })
      .catch(() => {
        if (active) setState({ ownerToken: userToken, course: null, enrolledCount: 0, progress: null });
      });

    return () => {
      active = false;
    };
  }, [isStudent, userToken]);

  if (!isStudent || state.ownerToken !== userToken || !state.course) return null;

  const { course, enrolledCount, progress } = state;
  const id = course._id ?? course.id;
  const thumbId = getAssetId(course.thumbnail);
  const instructorName = getInstructorName(course.instructor);
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const percentage =
    progress && typeof progress.percentage === 'number'
      ? Math.max(0, Math.min(100, Math.round(progress.percentage)))
      : null;

  return (
    <section className="mx-auto max-w-7xl px-4 pt-12 pb-2 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">
            {t('home.continueSectionTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('home.continueSectionSubtitle')}
          </p>
        </div>
        {enrolledCount > 1 && (
          <Link
            to="/courses?tab=enrolled"
            className="inline-flex min-h-10 items-center gap-1 rounded-xs px-2 text-sm font-semibold text-cobalt-ink transition-colors hover:text-cobalt hover:underline focus-visible:outline-2 focus-visible:outline-cobalt dark:hover:text-cobalt-ink"
          >
            {t('home.continueAllCourses', { count: enrolledCount })}
            <ArrowRight size={14} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        )}
      </div>

      <article className="card-lift overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
        <div className="grid lg:grid-cols-12">
          <div className="lg:col-span-4">
            <ContinueLearningCover
              course={course}
              thumbId={thumbId}
              failedThumbId={failedThumbId}
              onThumbError={setFailedThumbId}
            />
          </div>

          <div className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-8">
            <div className="space-y-2.5 text-start">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="cobalt">{t('courses.continueLearning')}</Badge>
                <span className="font-mono-tabular text-xs font-medium text-ink-muted">
                  {formatCount(moduleCount, 'module')}
                </span>
                {instructorName && (
                  <>
                    <span aria-hidden="true" className="text-xs text-ink-muted">·</span>
                    <span className="text-xs font-medium text-ink-muted">
                      {t('courses.byInstructor', { name: instructorName })}
                    </span>
                  </>
                )}
              </div>

              <h3
                dir="auto"
                className="font-display text-xl font-bold leading-snug text-ink ltr:text-left rtl:text-right sm:text-2xl"
              >
                {course.title || t('home.untitledCourse')}
              </h3>

              {course.description && (
                <p
                  dir="auto"
                  className="line-clamp-2 max-w-[62ch] text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
                >
                  {course.description}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-sm">
                {percentage !== null && (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">
                        {t('home.continueProgressLabel', { pct: percentage })}
                      </span>
                      {progress.completedCount != null && progress.totalLessons != null && (
                        <span dir="ltr" className="font-mono-tabular text-ink-muted">
                          {progress.completedCount}/{progress.totalLessons}
                        </span>
                      )}
                    </div>
                    <Progress
                      value={percentage}
                      className="h-2"
                      indicatorClassName="bg-success-fill"
                    />
                  </>
                )}
              </div>

              <Button asChild variant="default" className="w-full shrink-0 justify-center sm:w-auto">
                <Link to={`/course/${id}`}>
                  {t('home.resumeCourseCta')}
                  <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
};
