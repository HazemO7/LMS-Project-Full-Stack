/**
 * @file Slide definitions and index stepping helpers for the Home hero carousel.
 */
import heroStudyImg from '@/assets/hero-slide-study.jpg';
import heroLabsImg from '@/assets/hero-slide-labs.jpg';
import heroProgressImg from '@/assets/hero-slide-progress.jpg';
import heroStudioImg from '@/assets/hero-slide-studio.jpg';

export const HERO_AUTOPLAY_MS = 5000;
export const HERO_SWIPE_THRESHOLD_PX = 40;

export const stepSlideIndex = (current, delta, total) => {
  if (total <= 0) return 0;
  return ((current + delta) % total + total) % total;
};

const resolveCatalogValue = (courseCount, formatCount, t) =>
  courseCount > 0 ? formatCount(courseCount, 'course') : t('home.specStructureValue');

export const buildHeroSlides = ({ courseCount, formatCount, t }) => [
  {
    id: 'study',
    image: heroStudyImg,
    alt: t('home.heroSlide1Alt'),
    badge: t('home.heroSlide1Badge'),
    titleLead: t('home.heroSlide1TitleLead'),
    titleAccent: t('home.heroSlide1TitleAccent'),
    body: t('home.heroSlide1Body'),
    topPill: {
      label: t('home.heroSlide1TopLabel'),
      value: resolveCatalogValue(courseCount, formatCount, t),
      iconName: 'books',
    },
    bottomPill: {
      label: t('home.heroSlide1BottomLabel'),
      value: t('home.heroSlide1BottomValue'),
      tone: 'cobalt',
      iconName: 'stack',
    },
  },
  {
    id: 'labs',
    image: heroLabsImg,
    alt: t('home.heroSlide2Alt'),
    badge: t('home.heroSlide2Badge'),
    titleLead: t('home.heroSlide2TitleLead'),
    titleAccent: t('home.heroSlide2TitleAccent'),
    body: t('home.heroSlide2Body'),
    topPill: {
      label: t('home.heroSlide2TopLabel'),
      value: t('home.heroSlide2TopValue'),
      iconName: 'code',
    },
    bottomPill: {
      label: t('home.heroSlide2BottomLabel'),
      value: t('home.heroSlide2BottomValue'),
      tone: 'gold',
      iconName: 'sparkle',
    },
  },
  {
    id: 'progress',
    image: heroProgressImg,
    alt: t('home.heroSlide3Alt'),
    badge: t('home.heroSlide3Badge'),
    titleLead: t('home.heroSlide3TitleLead'),
    titleAccent: t('home.heroSlide3TitleAccent'),
    body: t('home.heroSlide3Body'),
    topPill: {
      label: t('home.heroSlide3TopLabel'),
      value: t('home.heroSlide3TopValue'),
      iconName: 'checks',
    },
    bottomPill: {
      label: t('home.heroSlide3BottomLabel'),
      value: t('home.heroSlide3BottomValue'),
      tone: 'emerald',
      iconName: 'checkCircle',
    },
  },
  {
    id: 'studio',
    image: heroStudioImg,
    alt: t('home.heroSlide4Alt'),
    badge: t('home.heroSlide4Badge'),
    titleLead: t('home.heroSlide4TitleLead'),
    titleAccent: t('home.heroSlide4TitleAccent'),
    body: t('home.heroSlide4Body'),
    topPill: {
      label: t('home.heroSlide4TopLabel'),
      value: t('home.heroSlide4TopValue'),
      iconName: 'teacher',
    },
    bottomPill: {
      label: t('home.heroSlide4BottomLabel'),
      value: t('home.heroSlide4BottomValue'),
      tone: 'indigo',
      iconName: 'shield',
    },
  },
];
