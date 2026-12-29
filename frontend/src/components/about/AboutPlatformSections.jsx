/**
 * @file Modular content sections for the About page: learning formats, 3-role tabs,
 * getting-started journey, platform architecture ledger, and closing Cobalt stage CTA.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Article,
  BookOpen,
  Books,
  ChalkboardTeacher,
  CheckCircle,
  CheckSquareOffset,
  Compass,
  FileCsv,
  FilePdf,
  GraduationCap,
  Images,
  ListChecks,
  LockKey,
  Path,
  PlayCircle,
  ShieldCheck,
  Timer,
  UploadSimple,
  UserPlus,
  UsersThree,
  VideoCamera,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getPrefetchProps } from '@/routes/routeLoaders';
import {
  buildArchitecturePillars,
  buildFormatItems,
  buildJourneySteps,
  buildRoleTabs,
} from './aboutData';

const SECTION_ICONS = {
  article: Article,
  bookOpen: BookOpen,
  books: Books,
  checkCircle: CheckCircle,
  checks: CheckSquareOffset,
  compass: Compass,
  csv: FileCsv,
  graduation: GraduationCap,
  images: Images,
  listChecks: ListChecks,
  lock: LockKey,
  path: Path,
  pdf: FilePdf,
  play: PlayCircle,
  shield: ShieldCheck,
  teacher: ChalkboardTeacher,
  timer: Timer,
  upload: UploadSimple,
  userPlus: UserPlus,
  users: UsersThree,
  video: VideoCamera,
};

export const AboutFormatsSection = ({ t }) => {
  const formats = buildFormatItems(t);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wider text-cobalt-ink uppercase">
          {t('about.formatsEyebrow')}
        </p>
        <h2 className="mt-2 font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
          {t('about.formatsTitle')}
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
          {t('about.formatsSubtitle')}
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {formats.map((item) => {
          const Icon = SECTION_ICONS[item.iconName] || Books;
          return (
            <article
              key={item.title}
              className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] transition-colors hover:border-strong sm:p-6"
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-sm border ${item.toneClass}`}
              >
                <Icon size={20} weight="duotone" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-base font-bold text-ink">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary text-pretty">
                {item.body}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
};

const RoleCapabilityCards = ({ role }) => (
  <div className="content-reveal space-y-4">
    {role.items.map((item) => {
      const Icon = SECTION_ICONS[item.iconName] || Books;
      return (
        <article
          key={item.title}
          className="flex items-start gap-4 rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] sm:p-6"
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${item.toneClass}`}
          >
            <Icon size={20} weight="duotone" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-ink">{item.title}</h3>
            <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-ink-secondary text-pretty">
              {item.body}
            </p>
          </div>
        </article>
      );
    })}
    <div className="pt-1 lg:hidden">
      <Button asChild variant="default" className="w-full justify-center sm:w-auto">
        <Link to={role.ctaTo} {...getPrefetchProps(role.ctaTo)}>
          {role.ctaLabel}
        </Link>
      </Button>
    </div>
  </div>
);

export const AboutRolesSection = ({ userToken, currentUser, t }) => {
  const [roleTab, setRoleTab] = useState('student');
  const roles = buildRoleTabs({ userToken, currentUser, t });
  const activeRole = roles.find((role) => role.id === roleTab) || roles[0];

  return (
    <section className="border-y border-mountain bg-recessed/55">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <Tabs
          value={roleTab}
          onValueChange={setRoleTab}
          className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10"
        >
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
              {t('about.rolesTitle')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {t('about.rolesSubtitle')}
            </p>
            <TabsList className="mt-6 grid w-full grid-cols-3 border border-strong bg-surface p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              {roles.map((role) => {
                const TabIcon = SECTION_ICONS[role.iconName] || UsersThree;
                return (
                  <TabsTrigger
                    key={role.id}
                    value={role.id}
                    className="cursor-pointer gap-1.5 px-2 text-xs sm:px-3 sm:text-sm"
                  >
                    <TabIcon
                      size={15}
                      weight="duotone"
                      aria-hidden="true"
                      className="hidden sm:inline"
                    />
                    <span>{role.tabLabel}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
            <div className="mt-6 hidden lg:block">
              <Button asChild variant="default">
                <Link to={activeRole.ctaTo} {...getPrefetchProps(activeRole.ctaTo)}>
                  {activeRole.ctaLabel}
                </Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-8">
            {roles.map((role) => (
              <TabsContent key={role.id} value={role.id} className="mt-0">
                <RoleCapabilityCards role={role} />
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </section>
  );
};

export const AboutJourneySection = ({ t }) => {
  const steps = buildJourneySteps(t);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
      <div className="max-w-2xl">
        <h2 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
          {t('about.guideTitle')}
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
          {t('about.guideSubtitle')}
        </p>
      </div>

      <ol className="relative mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-9 hidden border-t border-dashed border-strong/70 lg:block"
        />
        {steps.map((step) => {
          const StepIcon = SECTION_ICONS[step.iconName] || Compass;
          return (
            <li
              key={step.number}
              className="relative flex flex-col rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft font-mono-tabular text-xs font-bold text-cobalt-ink">
                  {step.number}
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-mountain bg-recessed text-ink-secondary">
                  <StepIcon size={18} weight="duotone" aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary text-pretty">
                {step.body}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export const AboutArchitectureSection = ({ t }) => {
  const pillars = buildArchitecturePillars(t);

  return (
    <section className="border-y border-mountain bg-recessed/45">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-cobalt-ink uppercase">
            {t('about.architectureEyebrow')}
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold text-ink text-balance sm:text-3xl">
            {t('about.architectureTitle')}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
            {t('about.architectureSubtitle')}
          </p>
        </div>

        <div className="mt-7 divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
          {pillars.map((pillar) => {
            const PillarIcon = SECTION_ICONS[pillar.iconName] || Books;
            return (
              <div
                key={pillar.title}
                className="relative grid items-start gap-4 p-5 sm:px-8 sm:py-7 lg:grid-cols-12 lg:items-center lg:gap-8"
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 start-0 w-[3px] ${pillar.barClass}`}
                />
                <div className="flex items-center gap-4 lg:col-span-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border ${pillar.toneClass}`}
                  >
                    <PillarIcon size={22} weight="duotone" aria-hidden="true" />
                  </span>
                  <h3 className="font-display text-lg font-bold text-ink">{pillar.title}</h3>
                </div>
                <p className="max-w-[65ch] text-sm leading-relaxed text-ink-secondary sm:text-base lg:col-span-8">
                  {pillar.body}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const AboutClosingBand = ({ userToken, t }) => {
  const secondaryTo = userToken ? '/profile' : '/register';
  const secondaryLabel = userToken
    ? t('about.closingSecondaryAuthed')
    : t('about.closingSecondaryGuest');

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
      <div className="cobalt-stage flex flex-col items-start justify-between gap-6 rounded-lg px-5 py-8 shadow-[var(--shadow-sheet-md)] sm:px-10 sm:py-12 md:flex-row md:items-center">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold text-white text-balance sm:text-3xl">
            {t('about.closingTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-blue-100 sm:text-base">
            {t('about.closingBody')}
          </p>
        </div>

        <div className="grid w-full shrink-0 grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 md:w-auto">
          <Button
            asChild
            variant="accent"
            size="lg"
            className="w-full justify-center focus-visible:outline-white sm:w-auto"
          >
            <Link to="/courses" {...getPrefetchProps('/courses')}>
              {t('about.browse')}
              <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full justify-center border-white/30 bg-white/15 text-white shadow-none hover:bg-white/25 hover:text-white focus-visible:outline-white sm:w-auto"
          >
            <Link to={secondaryTo} {...getPrefetchProps(secondaryTo)}>
              {secondaryLabel}
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
};
