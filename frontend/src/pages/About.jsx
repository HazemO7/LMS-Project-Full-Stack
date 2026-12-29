/**
 * @file About page for route `/about` (public access).
 * Refined Academic Cobalt platform overview matching Home's rhythm:
 *  1. Split hero with framed studio visual + 4-tile live platform snapshot strip
 *  2. Six built-in learning formats grid
 *  3. Interactive 3-role workspace tabs (Student / Instructor / Admin)
 *  4. Four-step getting-started journey
 *  5. Platform architecture ledger
 *  6. Framed Academic Cobalt closing stage card
 */
import React, { useEffect, useState } from 'react';
import { coursesAPI } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { AboutHeroSection } from '@/components/about/AboutHeroSection';
import {
  AboutArchitectureSection,
  AboutClosingBand,
  AboutFormatsSection,
  AboutJourneySection,
  AboutRolesSection,
} from '@/components/about/AboutPlatformSections';

const extractCourseCount = (res) => {
  if (typeof res?.totalCourses === 'number') return res.totalCourses;
  if (Array.isArray(res)) return res.length;
  return Array.isArray(res?.courses) ? res.courses.length : 0;
};

export const About = () => {
  const { userToken, currentUser } = useAuth();
  const { t, formatCount } = useLanguage();
  const [courseCount, setCourseCount] = useState(0);

  useEffect(() => {
    let active = true;
    coursesAPI
      .getAll(1, 1, '')
      .then((res) => {
        if (active) setCourseCount(extractCourseCount(res));
      })
      .catch(() => {
        if (active) setCourseCount(0);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-canvas text-ink">
      <AboutHeroSection courseCount={courseCount} formatCount={formatCount} t={t} />
      <AboutFormatsSection t={t} />
      <AboutRolesSection userToken={userToken} currentUser={currentUser} t={t} />
      <AboutJourneySection t={t} />
      <AboutArchitectureSection t={t} />
      <AboutClosingBand userToken={userToken} t={t} />
    </div>
  );
};
