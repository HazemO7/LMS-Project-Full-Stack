/**
 * @file Visual password strength meter and requirement checklist using Refined Academic Cobalt tokens.
 */
import React from 'react';
import { CheckCircle, Circle } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { getPasswordChecks } from '@/utils/passwordRules';
import { cn } from '@/lib/utils';

export const PasswordStrengthMeter = ({ password = '', showChecklist = true }) => {
  const { t } = useLanguage();
  const checks = getPasswordChecks(password, t);
  const score = checks.filter((c) => c.check).length;

  const getStrengthMeta = () => {
    if (score <= 2) return { bar: 'bg-danger', text: 'text-danger', label: t('pw.weak') };
    if (score === 3) return { bar: 'bg-warning', text: 'text-warning', label: t('pw.fair') };
    if (score === 4) return { bar: 'bg-valley-ink', text: 'text-valley-ink', label: t('pw.good') };
    return { bar: 'bg-success', text: 'text-success', label: t('pw.strong') };
  };

  const strength = getStrengthMeta();

  return (
    <div className="space-y-3">
      {password.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
            <span className="text-ink-secondary">{t('pw.strength')}</span>
            <span aria-live="polite" className={cn('font-semibold', strength.text)}>
              {strength.label}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((step) => (
              <div
                key={step}
                className={cn(
                  'h-1.5 rounded-xs transition-colors',
                  step <= score ? strength.bar : 'bg-recessed'
                )}
              />
            ))}
          </div>
        </div>
      )}

      {showChecklist && (
        <div className="rounded-sm border border-mountain bg-recessed/60 p-3.5">
          <p className="mb-2 text-xs font-semibold text-ink">{t('pw.reqsTitle')}</p>
          <ul className="space-y-1.5">
            {checks.map(({ key, check, label }) => (
              <li key={key} className="flex items-center gap-2 text-xs">
                {check ? (
                  <CheckCircle
                    size={15}
                    weight="fill"
                    aria-hidden="true"
                    className="shrink-0 text-success"
                  />
                ) : (
                  <Circle
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 text-strong"
                  />
                )}
                <span className={check ? 'font-medium text-success' : 'text-ink-secondary'}>
                  {label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
