/**
 * @file Static registry mapping courses without uploaded thumbnails to bundled Nano Banana cover photos
 * via exact seeded-title match, topic keyword rules, and a deterministic fallback hash.
 */
import webDevCover from '@/assets/course-web-development.jpg';
import reactPatternsCover from '@/assets/course-react-patterns.jpg';
import pythonDataScienceCover from '@/assets/course-python-data-science.jpg';
import uiUxDesignCover from '@/assets/course-ui-ux-design.jpg';
import nodejsExpressCover from '@/assets/course-nodejs-express.jpg';
import machineLearningCover from '@/assets/course-machine-learning.jpg';
import devopsBeginnersCover from '@/assets/course-devops-beginners.jpg';

const ALL_COURSE_COVERS = [
  webDevCover,
  reactPatternsCover,
  pythonDataScienceCover,
  uiUxDesignCover,
  nodejsExpressCover,
  machineLearningCover,
  devopsBeginnersCover,
];

const SEEDED_COURSE_COVERS = {
  'complete web development bootcamp': webDevCover,
  'advanced react patterns': reactPatternsCover,
  'python for data science': pythonDataScienceCover,
  'ui/ux design fundamentals': uiUxDesignCover,
  'mastering node.js and express': nodejsExpressCover,
  'introduction to machine learning': machineLearningCover,
  'devops for beginners': devopsBeginnersCover,
};

const TOPIC_COVER_RULES = [
  {
    pattern: /\b(react|front[\s-]?end|vue|angular|next\.?js|svelte|tailwind|css|html)\b/,
    cover: reactPatternsCover,
  },
  {
    pattern: /\b(ui\/?ux|ux|ui\s+design|design|figma|wireframe|project\s+management|product\s+management|agile|scrum)\b/,
    cover: uiUxDesignCover,
  },
  {
    pattern: /\b(back[\s-]?end|node\.?js|express|rest|graphql|api|server|database|mongodb|sql|postgres)\b/,
    cover: nodejsExpressCover,
  },
  {
    pattern: /\b(devops|cloud|docker|kubernetes|k8s|ci\/?cd|terraform|aws|azure|gcp|linux|deploy)\b/,
    cover: devopsBeginnersCover,
  },
  {
    pattern: /\b(machine\s+learning|deep\s+learning|neural|artificial\s+intelligence|ai|ml|nlp|llm)\b/,
    cover: machineLearningCover,
  },
  {
    pattern: /\b(python|data\s+science|data\s+analysis|analytics|statistics|pandas|visualization)\b/,
    cover: pythonDataScienceCover,
  },
  {
    pattern: /\b(web\s+dev|full[\s-]?stack|bootcamp|software|javascript|typescript|programming|algorithms)\b/,
    cover: webDevCover,
  },
];

/**
 * Normalizes a course title for case- and whitespace-insensitive cover lookup.
 *
 * @param {string} [title=''] - Raw course title string.
 * @returns {string} Trimmed, lowercased title with collapsed internal whitespace.
 */
export const normalizeCourseCoverTitle = (title = '') =>
  String(title).trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Resolves the bundled Nano Banana default cover asset URL for an exact seeded course title.
 *
 * @param {string} [title=''] - Course title to match against seeded demo courses.
 * @returns {string|null} Bundled image URL when matched, otherwise `null`.
 */
export const resolveSeededCourseCover = (title = '') => {
  const key = normalizeCourseCoverTitle(title);
  if (!key || !Object.hasOwn(SEEDED_COURSE_COVERS, key)) return null;
  return SEEDED_COURSE_COVERS[key];
};

const matchTopicCourseCover = (normalizedTitle) => {
  if (!normalizedTitle) return null;
  for (const rule of TOPIC_COVER_RULES) {
    if (rule.pattern.test(normalizedTitle)) return rule.cover;
  }
  return null;
};

const pickFallbackCourseCover = (seed = '') => {
  const str = String(seed || 'foundry');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return ALL_COURSE_COVERS[hash % ALL_COURSE_COVERS.length];
};

/**
 * Resolves a bundled Nano Banana default cover photo for any course without an uploaded thumbnail.
 * Resolution order: exact seeded title match -> topic keyword match -> deterministic fallback hash.
 *
 * @param {object} [params={}] - Lookup inputs.
 * @param {string} [params.title=''] - Course title.
 * @param {string} [params.seed=''] - Stable identifier (typically MongoDB `_id`) for fallback hashing.
 * @returns {string} Bundled cover image URL.
 */
export const resolveCourseCover = ({ title = '', seed = '' } = {}) => {
  const exact = resolveSeededCourseCover(title);
  if (exact) return exact;

  const byTopic = matchTopicCourseCover(normalizeCourseCoverTitle(title));
  if (byTopic) return byTopic;

  return pickFallbackCourseCover(seed || title);
};
