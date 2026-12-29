/**
 * @file Main lesson workspace panel composing video theater, header, markdown notes, attachments, and navigation.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle,
  Circle,
  FilmSlate,
  PencilSimple,
  Sparkle,
  Trash,
  VideoCameraSlash,
} from '@phosphor-icons/react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { VideoPlayer } from '../media/VideoPlayer';
import { MarkdownRenderer } from '../media/MarkdownRenderer';
import { LessonAttachmentsSection } from '../media/LessonAttachmentsSection';
import { getYouTubeEmbedUrl, isDemoPlaceholderVideo } from '../../utils/youtube';
import { getWorkspacePanelClass } from './courseStateHelpers';
import { LessonReadingProgress } from './LessonReadingProgress';

const useCompletionCelebration = (lessonId, completed) => {
  const [celebrating, setCelebrating] = useState(false);
  const prevRef = useRef({ lessonId, completed });

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { lessonId, completed };
    const justCompleted = prev.lessonId === lessonId && !prev.completed && completed;
    if (!justCompleted) return undefined;

    const startId = window.requestAnimationFrame(() => setCelebrating(true));
    const endTimer = window.setTimeout(() => setCelebrating(false), 1100);
    return () => {
      window.cancelAnimationFrame(startId);
      window.clearTimeout(endTimer);
    };
  }, [lessonId, completed]);

  return celebrating;
};

/**
 * Renders lesson video playback in source-priority order: uploaded stream,
 * demo placeholder notice, YouTube embed, or unsupported-URL fallback.
 */
const LessonVideoTheater = ({ lesson, courseId, mediaSession, t }) => {
  if (!lesson || lesson.videoSourceType === 'none') return null;

  if (lesson.videoSourceType === 'uploaded_video') {
    if (!lesson.videoFile) return null;
    return (
      <VideoPlayer
        file={lesson.videoFile}
        courseId={courseId}
        title={lesson.title}
        sessionReady={mediaSession.sessionReady}
        mediaError={mediaSession.mediaError}
        refreshNow={mediaSession.refreshNow}
      />
    );
  }

  const { videoUrl, title: lessonTitle } = lesson;
  if (!videoUrl) return null;

  if (isDemoPlaceholderVideo(videoUrl)) {
    return (
      <div className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]">
        <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-[#F8FAFC]">
          <FilmSlate size={36} weight="duotone" aria-hidden="true" className="text-gold" />
          <p className="mt-3 font-display text-base font-semibold">{t('player.placeholderTitle')}</p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#F8FAFC]/75">
            {t('player.placeholderBody', { url: videoUrl })}
          </p>
        </div>
      </div>
    );
  }

  const embedUrl = getYouTubeEmbedUrl(videoUrl);
  if (embedUrl) {
    return (
      <div className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]">
        <div className="aspect-video w-full">
          <iframe
            src={embedUrl}
            title={lessonTitle}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]">
      <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-[#F8FAFC]">
        <VideoCameraSlash size={34} weight="duotone" aria-hidden="true" className="text-[#F8FAFC]/70" />
        <p className="mt-3 text-sm font-medium">{t('player.unsupportedVideo')}</p>
        <p className="mt-1 text-xs text-[#F8FAFC]/70">{t('player.unsupportedVideoHint')}</p>
      </div>
    </div>
  );
};

const LessonHeaderBar = ({ activeEntry, canManage, onEditLesson, onDeleteLesson, t }) => (
  <div className="flex flex-col gap-3 border-b border-mountain pb-5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
    <div className="min-w-0 flex-1 text-start">
      <Badge variant="cobalt" dir="auto">
        {activeEntry.moduleTitle}
      </Badge>
      <h2 dir="auto" className="mt-2 text-start font-display text-2xl font-bold tracking-tight text-ink">
        {activeEntry.lesson.title}
      </h2>
      {activeEntry.lesson.description && (
        <p dir="auto" className="mt-1.5 text-start text-sm text-ink-secondary">
          {activeEntry.lesson.description}
        </p>
      )}
    </div>

    {canManage && (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onEditLesson(activeEntry.lesson)}
          className="min-h-11 sm:min-h-9"
        >
          <PencilSimple size={14} aria-hidden="true" />
          {t('player.editLesson')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onDeleteLesson(activeEntry)}
          className="min-h-11 border-danger-border bg-danger-bg text-danger hover:brightness-95 sm:min-h-9"
        >
          <Trash size={14} aria-hidden="true" />
          {t('common.delete')}
        </Button>
      </div>
    )}
  </div>
);

const CompletionToggleButton = ({ completed, celebrating, markingComplete, onClick, t }) => {
  const baseClass = completed
    ? 'border-success-border bg-success-bg text-success hover:brightness-95'
    : '';
  const burstClass = celebrating ? 'completion-celebrate' : '';

  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
      {celebrating && (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2.5 py-1 text-xs font-semibold text-success"
        >
          <Sparkle size={13} weight="fill" aria-hidden="true" />
          {t('player.lessonCompletedBurst')}
        </span>
      )}
      <Button
        type="button"
        variant={completed ? 'outline' : 'default'}
        aria-pressed={completed}
        disabled={markingComplete}
        onClick={onClick}
        className={`w-full justify-center sm:w-auto ${baseClass} ${burstClass}`.trim()}
      >
        {completed ? (
          <>
            <CheckCircle size={17} weight="fill" aria-hidden="true" />
            {t('player.completed')}
          </>
        ) : (
          <>
            <Circle size={17} aria-hidden="true" />
            {markingComplete ? t('common.saving') : t('player.markComplete')}
          </>
        )}
      </Button>
    </div>
  );
};

const LessonNavigationBar = ({
  prevItem,
  nextItem,
  onSelectItem,
  showCompletion,
  completed,
  celebrating,
  markingComplete,
  onToggleComplete,
  t,
}) => (
  <div className="sticky bottom-0 z-30 -mx-4 -mb-4 mt-8 flex flex-col-reverse gap-3 border-t border-mountain bg-surface/95 px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur-sm sm:static sm:mx-0 sm:mb-0 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:bg-transparent sm:px-0 sm:pt-6 sm:pb-0 sm:shadow-none sm:backdrop-blur-none">
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="flex-1 justify-center sm:flex-initial"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="group/cta flex-1 justify-center sm:flex-initial"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="cta-arrow-glide rtl:rotate-180" />
      </Button>
    </div>

    {showCompletion && (
      <CompletionToggleButton
        completed={completed}
        celebrating={celebrating}
        markingComplete={markingComplete}
        onClick={onToggleComplete}
        t={t}
      />
    )}
  </div>
);

const LessonEmptySelection = ({ modulesEmpty, t }) => (
  <div className="py-12 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-lg font-semibold text-ink">
      {t('player.noSelectionTitle')}
    </h2>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
      {modulesEmpty ? t('player.noSelectionModulesEmpty') : t('player.noSelectionLessonsEmpty')}
    </p>
  </div>
);

/**
 * Main lesson workspace card composing video, header, markdown body, attachments, and navigation.
 * @param {Object} props
 * @returns {JSX.Element} Lesson workspace panel.
 */
export const CourseLessonPanel = ({
  courseId,
  mediaSession,
  focusMode,
  activeEntry,
  prevItem,
  nextItem,
  modulesEmpty,
  canManage,
  showCompletion,
  completed,
  markingComplete,
  onSelectItem,
  onEditLesson,
  onDeleteLesson,
  onToggleComplete,
  t,
}) => {
  const panelRef = useRef(null);
  const lessonId = activeEntry?.lessonId || '';
  const celebrating = useCompletionCelebration(lessonId, completed);

  return (
    <section
      ref={panelRef}
      aria-label={t('player.activeLessonAria')}
      className={getWorkspacePanelClass(focusMode)}
    >
      {activeEntry && (
        <LessonReadingProgress targetRef={panelRef} lessonKey={lessonId} t={t} />
      )}
      <div className="p-4 sm:p-6 lg:p-8">
        {!activeEntry ? (
          <LessonEmptySelection modulesEmpty={modulesEmpty} t={t} />
        ) : (
          <div>
            <LessonVideoTheater
              lesson={activeEntry.lesson}
              courseId={courseId}
              mediaSession={mediaSession}
              t={t}
            />
            <LessonHeaderBar
              activeEntry={activeEntry}
              canManage={canManage}
              onEditLesson={onEditLesson}
              onDeleteLesson={onDeleteLesson}
              t={t}
            />
            <MarkdownRenderer
              content={activeEntry.lesson.content}
              sessionReady={mediaSession.sessionReady}
              className="mt-6"
            />
            <LessonAttachmentsSection
              attachments={activeEntry.lesson.attachments}
              externalLinks={activeEntry.lesson.externalLinks}
              sessionReady={mediaSession.sessionReady}
              mediaError={mediaSession.mediaError}
            />
            <LessonNavigationBar
              prevItem={prevItem}
              nextItem={nextItem}
              onSelectItem={onSelectItem}
              showCompletion={showCompletion}
              completed={completed}
              celebrating={celebrating}
              markingComplete={markingComplete}
              onToggleComplete={onToggleComplete}
              t={t}
            />
          </div>
        )}
      </div>
    </section>
  );
};
