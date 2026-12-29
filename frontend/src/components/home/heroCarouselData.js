/**
 * @file Slide definitions and index stepping helpers for the Home hero carousel.
 */
import heroStudyImg from '@/assets/hero-slide-study.jpg';
import heroLabsImg from '@/assets/hero-slide-labs.jpg';
import heroProgressImg from '@/assets/hero-slide-progress.jpg';
import heroStudioImg from '@/assets/hero-slide-studio.jpg';

export const HERO_AUTOPLAY_MS = 5000;
export const HERO_SWIPE_THRESHOLD_PX = 40;

const HERO_SLIDE_SPECS = [
  {
    id: 'study',
    image: heroStudyImg,
    keys: {
      alt: 'home.heroSlide1Alt',
      badge: 'home.heroSlide1Badge',
      titleLead: 'home.heroSlide1TitleLead',
      titleAccent: 'home.heroSlide1TitleAccent',
      body: 'home.heroSlide1Body',
      topLabel: 'home.heroSlide1TopLabel',
      bottomLabel: 'home.heroSlide1BottomLabel',
      bottomValue: 'home.heroSlide1BottomValue',
    },
    useCatalogCount: true,
    topIcon: 'books',
    bottomIcon: 'stack',
    bottomTone: 'cobalt',
  },
  {
    id: 'labs',
    image: heroLabsImg,
    keys: {
      alt: 'home.heroSlide2Alt',
      badge: 'home.heroSlide2Badge',
      titleLead: 'home.heroSlide2TitleLead',
      titleAccent: 'home.heroSlide2TitleAccent',
      body: 'home.heroSlide2Body',
      topLabel: 'home.heroSlide2TopLabel',
      topValue: 'home.heroSlide2TopValue',
      bottomLabel: 'home.heroSlide2BottomLabel',
      bottomValue: 'home.heroSlide2BottomValue',
    },
    topIcon: 'code',
    bottomIcon: 'sparkle',
    bottomTone: 'gold',
  },
  {
    id: 'progress',
    image: heroProgressImg,
    keys: {
      alt: 'home.heroSlide3Alt',
      badge: 'home.heroSlide3Badge',
      titleLead: 'home.heroSlide3TitleLead',
      titleAccent: 'home.heroSlide3TitleAccent',
      body: 'home.heroSlide3Body',
      topLabel: 'home.heroSlide3TopLabel',
      topValue: 'home.heroSlide3TopValue',
      bottomLabel: 'home.heroSlide3BottomLabel',
      bottomValue: 'home.heroSlide3BottomValue',
    },
    topIcon: 'checks',
    bottomIcon: 'checkCircle',
    bottomTone: 'emerald',
  },
  {
    id: 'studio',
    image: heroStudioImg,
    keys: {
      alt: 'home.heroSlide4Alt',
      badge: 'home.heroSlide4Badge',
      titleLead: 'home.heroSlide4TitleLead',
      titleAccent: 'home.heroSlide4TitleAccent',
      body: 'home.heroSlide4Body',
      topLabel: 'home.heroSlide4TopLabel',
      topValue: 'home.heroSlide4TopValue',
      bottomLabel: 'home.heroSlide4BottomLabel',
      bottomValue: 'home.heroSlide4BottomValue',
    },
    topIcon: 'teacher',
    bottomIcon: 'shield',
    bottomTone: 'indigo',
  },
];

export const stepSlideIndex = (current, delta, total) => {
  if (total <= 0) return 0;
  return ((current + delta) % total + total) % total;
};

const resolveCatalogValue = (courseCount, formatCount, t) =>
  courseCount > 0 ? formatCount(courseCount, 'course') : t('home.specStructureValue');

const hydrateHeroSlide = (spec, catalogValue, t) => ({
  id: spec.id,
  image: spec.image,
  alt: t(spec.keys.alt),
  badge: t(spec.keys.badge),
  titleLead: t(spec.keys.titleLead),
  titleAccent: t(spec.keys.titleAccent),
  body: t(spec.keys.body),
  topPill: {
    label: t(spec.keys.topLabel),
    value: spec.useCatalogCount ? catalogValue : t(spec.keys.topValue),
    iconName: spec.topIcon,
  },
  bottomPill: {
    label: t(spec.keys.bottomLabel),
    value: t(spec.keys.bottomValue),
    tone: spec.bottomTone,
    iconName: spec.bottomIcon,
  },
});

export const buildHeroSlides = ({ courseCount, formatCount, t }) => {
  const catalogValue = resolveCatalogValue(courseCount, formatCount, t);
  return HERO_SLIDE_SPECS.map((spec) => hydrateHeroSlide(spec, catalogValue, t));
};
