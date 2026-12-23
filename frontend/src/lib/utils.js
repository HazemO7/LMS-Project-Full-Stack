import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges conditional Tailwind CSS class names without conflicting utility duplicates.
 * @param {...import('clsx').ClassValue} inputs - Class values to join and deduplicate.
 * @returns {string} Merged class string.
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
