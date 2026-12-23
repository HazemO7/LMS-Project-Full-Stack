/**
 * @file Ordered list of lessons rendered inside a course syllabus module card.
 */

import React from 'react';
import { CheckCircle, Circle, FilmSlate, Play } from '@phosphor-icons/react';

const LessonStatusIcon = ({ done, active }) => {
  if (done) {
    return (
      <CheckCircle
        size={17}
        weight="fill"
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-success"
      />
    );
  }
  if (active) {
    return (
      <Play
        size={16}
        weight="fill"
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-valley-ink"
      />
    );
  }
  return (
    <Circle
      size={16}
      aria-hidden="true"
      className="mt-0.5 shrink-0 text-ink-muted"
    />
  );
};

const LessonListItem = ({ lessonObj, selectedLessonId, isLessonCompleted, onSelectLesson, t }) => {
  // Keep unpopulated lesson ID references visible instead of omitting them from the module list.
  if (typeof lessonObj === 'string') {
    return (
      <li className="px-4 py-2.5 text-xs text-ink-muted">
        Lesson ID: {lessonObj}
      </li>
    );
  }

  const lId = lessonObj._id || lessonObj.id;
  const active = lId === selectedLessonId;
  const done = isLessonCompleted(lId);
  const hasVideo =
    lessonObj.videoSourceType === 'uploaded_video'
      ? Boolean(lessonObj.videoFile)
      : Boolean(lessonObj.videoUrl);
  const buttonStyle = active
    ? 'bg-valley text-valley-ink ring-1 ring-inset ring-valley-line'
    : 'bg-surface text-ink-secondary hover:bg-recessed hover:text-ink';

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelectLesson(lId)}
        className={`flex min-h-12 w-full items-start gap-2.5 px-4 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-valley-ink ${buttonStyle}`}
      >
        <LessonStatusIcon done={done} active={active} />
        <div className="min-w-0 flex-1 text-start">
          <p
            dir="auto"
            className={`text-sm leading-snug ltr:text-left rtl:text-right ${active ? 'font-semibold text-valley-ink' : 'font-medium text-ink'}`}
          >
            {lessonObj.title}
          </p>
          {hasVideo && (
            <span className={`mt-1 inline-flex items-center gap-1 text-xs ${active ? 'text-valley-ink/85' : 'text-ink-muted'}`}>
              <FilmSlate size={12} aria-hidden="true" className={active ? 'text-valley-ink' : 'text-ink-muted'} />
              {t('player.videoIncluded')}
            </span>
          )}
        </div>
      </button>
    </li>
  );
};

/**
 * Renders the selectable lesson rows inside a syllabus module card, or an empty placeholder.
 *
 * @param {object} props Component props.
 * @param {Array<object|string>} props.lessons Ordered lesson objects or unpopulated lesson ID strings.
 * @param {string|null} props.selectedLessonId Currently selected lesson ID.
 * @param {Function} props.isLessonCompleted Predicate checking completion state by lesson ID.
 * @param {Function} props.onSelectLesson Callback invoked with the clicked lesson ID.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Lesson list element or empty-module message.
 */
export const ModuleLessonsList = ({
  lessons,
  selectedLessonId,
  isLessonCompleted,
  onSelectLesson,
  t,
}) => {
  if (lessons.length === 0) {
    return (
      <p className="px-4 py-3 text-xs text-ink-muted">
        {t('player.noLessonsInModule')}
      </p>
    );
  }

  return (
    <ul className="divide-y divide-mountain">
      {lessons.map((lessonObj, lIdx) => {
        const key = typeof lessonObj === 'string'
          ? lessonObj
          : lessonObj._id || lessonObj.id || lIdx;
        return (
          <LessonListItem
            key={key}
            lessonObj={lessonObj}
            selectedLessonId={selectedLessonId}
            isLessonCompleted={isLessonCompleted}
            onSelectLesson={onSelectLesson}
            t={t}
          />
        );
      })}
    </ul>
  );
};
