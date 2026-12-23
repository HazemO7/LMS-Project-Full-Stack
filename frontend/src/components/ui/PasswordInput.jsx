/**
 * @file Accessible password input with visibility toggle and RTL-safe placeholder alignment.
 */
import React, { useState } from 'react';
import { Eye, EyeSlash } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { Input } from './input';
import { Label } from './label';

export const PasswordInput = ({
  id,
  label,
  labelExtra = null,
  autoComplete,
  placeholder,
  disabled = false,
  error,
  registration,
  showLabel,
  hideLabel,
}) => {
  const { isRtl } = useLanguage();
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelExtra}
      </div>

      <div className="relative">
        <Input
          id={id}
          dir="ltr"
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          {...registration}
          className={isRtl ? 'pl-12 pr-3.5 text-left placeholder:text-right' : 'pl-3.5 pr-12 text-left'}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          className="absolute inset-y-0 end-0 flex w-11 cursor-pointer items-center justify-center rounded-e-sm text-ink-secondary transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          {visible ? <EyeSlash size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>

      {error?.message && (
        <p id={errorId} className="mt-1.5 text-xs font-medium text-danger">
          {error.message}
        </p>
      )}
    </div>
  );
};
