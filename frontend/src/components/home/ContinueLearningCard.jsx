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
import { SmoothImage } from '@/components/ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';

const EMPTY_STATE = { ownerToken: null, course: null, enrolledCount: 0, progress: null };

const parseTimestamp = (value) => {
  const ts = value ? Date.parse(value) : NaN;
  return Number.isFinite(ts) ? ts : 0;
};

const getEnrollmentTimestamp = (item) => {
  const candidates = [
    item.updatedAt,
    item.createdAt,
    item.course?.updatedAt,
    item.course?.createdAt,
  ];
  for (const raw of candidates) {
    const ts = parseTimestamp(raw);
    if (ts > 0) return ts;
  }
  return 0;
};

const extractValidEnrollments = (res) =>
  Array.isArray(res?.data) ? res.data.filter((item) => item?.course) : [];

const pickMostRecentEnrollment = (res) => {
  const enrollments = extractValidEnrollments(res);
  if (enrollments.length === 0) return { latest: null, count: 0 };

  const sorted = [...enrollments].sort(
    (a, b) => getEnrollmentTimestamp(b) - getEnrollmentTimestamp(a)
  );
  return { latest: sorted[0].course, count: enrollments.length };
};

const fetchProgressSafely = async (courseId) => {
  try {
    return await progressAPI.getCourseProgress(courseId);
  } catch {
    return null;
  }
};

const fetchLatestEnrollmentState = async (userToken) => {
  try {
    const res = await coursesAPI.getMyCourses();
    const { latest, count } = pickMostRecentEnrollment(res);
    if (!latest) return { ...EMPTY_STATE, ownerToken: userToken };
    const progress = await fetchProgressSafely(latest._id ?? latest.id);
    return { ownerToken: userToken, course: latest, enrolledCount: count, progress };
  } catch {
    return { ...EMPTY_STATE, ownerToken: userToken };
  }
};

const useContinueLearning = (isStudent, userToken) => {
  const [state, setState] = useState(EMPTY_STATE);

  useEffect(() => {
    if (!isStudent) return undefined;
    let active = true;
    fetchLatestEnrollmentState(userToken).then((nextState) => {
      if (active) setState(nextState);
    });
    return () => {
      active = false;
    };
  }, [isStudent, userToken]);

  if (!isStudent || !state.course) return null;
  if (state.ownerToken !== userToken) return null;
  return state;
};

const getInstructorName = (instructor) => {
  if (typeof instructor === 'string') return instructor;
  return instructor?.name || instructor?.fullName || '';
};

const resolveProgressPercentage = (progress) => {
  if (!progress || typeof progress.percentage !== 'number') return null;
  return Math.max(0, Math.min(100, Math.round(progress.percentage)));
};

const hasLessonCounts = (progress) =>
  progress.completedCount != null && progress.totalLessons != null;

const ContinueLearningCover = ({ course, thumbId, failedThumbId, onThumbError }) => {
  if (!thumbId || failedThumbId === thumbId) {
    return (
      <CourseCoverArt
        seed={course._id || course.id || course.title}
        title={course.title}
        heightClass="h-44 lg:h-full"
        className="lg:border-e lg:border-b-0"
      />
    );
  }
  return (
    <div className="h-44 w-full overflow-hidden border-b border-mountain bg-recessed lg:h-full lg:border-e lg:border-b-0">
      <SmoothImage
        src={filesAPI.getFileUrl(thumbId)}
        alt={course.title || ''}
        loading="lazy"
        onError={() => onThumbError(thumbId)}
        wrapperClassName="h-full w-full"
        className="h-full w-full object-cover"
      />
    </div>
  );
};

const ContinueSectionHeader = ({ enrolledCount, t }) => (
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
);

const ContinueCourseMeta = ({ moduleCount, instructorName, formatCount, t }) => (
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
);

const ContinueCourseProgress = ({ progress, t }) => {
  const percentage = resolveProgressPercentage(progress);
  if (percentage === null) return <div className="min-w-0 flex-1 sm:max-w-sm" />;

  return (
    <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-sm">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink">
          {t('home.continueProgressLabel', { pct: percentage })}
        </span>
        {hasLessonCounts(progress) && (
          <span dir="ltr" className="font-mono-tabular text-ink-muted">
            {progress.completedCount}/{progress.totalLessons}
          </span>
        )}
      </div>
      <Progress value={percentage} className="h-2" indicatorClassName="bg-success-fill" />
    </div>
  );
};

const ContinueLearningBody = ({ course, progress, formatCount, t }) => {
  const id = course._id ?? course.id;
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const instructorName = getInstructorName(course.instructor);

  return (
    <div className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-8">
      <div className="space-y-2.5 text-start">
        <ContinueCourseMeta
          moduleCount={moduleCount}
          instructorName={instructorName}
          formatCount={formatCount}
          t={t}
        />
        <h3
          dir="auto"
          className="text-start font-display text-xl font-bold leading-snug text-ink sm:text-2xl"
        >
          {course.title || t('home.untitledCourse')}
        </h3>
        {course.description && (
          <p
            dir="auto"
            className="line-clamp-2 max-w-[62ch] text-start text-sm leading-relaxed text-ink-secondary"
          >
            {course.description}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <ContinueCourseProgress progress={progress} t={t} />
        <Button asChild variant="default" className="w-full shrink-0 justify-center sm:w-auto">
          <Link to={`/course/${id}`} {...getPrefetchProps(`/course/${id}`)}>
            {t('home.resumeCourseCta')}
            <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        </Button>
      </div>
    </div>
  );
};

export const ContinueLearningSection = ({ userToken, currentUser, formatCount, t }) => {
  const isStudent = Boolean(userToken && currentUser?.role === 'student');
  const data = useContinueLearning(isStudent, userToken);
  const [failedThumbId, setFailedThumbId] = useState('');

  if (!data) return null;

  const { course, enrolledCount, progress } = data;
  const thumbId = getAssetId(course.thumbnail);

  return (
    <section className="content-reveal mx-auto max-w-7xl px-4 pt-12 pb-2 sm:px-6 lg:px-8">
      <ContinueSectionHeader enrolledCount={enrolledCount} t={t} />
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
          <ContinueLearningBody
            course={course}
            progress={progress}
            formatCount={formatCount}
            t={t}
          />
        </div>
      </article>
    </section>
  );
};
