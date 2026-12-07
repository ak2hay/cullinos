import { useMemo } from 'react';
import { cn } from '../utils';
import { Field, useFieldId } from './Field';

export type DialCodeOption = {
  /** Digits only, e.g. "91" */
  dial: string;
  /** ISO-ish label, e.g. "IN" */
  iso: string;
  label: string;
};

/** Curated dial codes; India (+91) first / default. */
export const DIAL_CODES: DialCodeOption[] = [
  { dial: '91', iso: 'IN', label: 'India (+91)' },
  { dial: '971', iso: 'AE', label: 'UAE (+971)' },
  { dial: '65', iso: 'SG', label: 'Singapore (+65)' },
  { dial: '1', iso: 'US', label: 'US/CA (+1)' },
  { dial: '44', iso: 'GB', label: 'UK (+44)' },
  { dial: '61', iso: 'AU', label: 'Australia (+61)' },
  { dial: '966', iso: 'SA', label: 'Saudi (+966)' },
  { dial: '974', iso: 'QA', label: 'Qatar (+974)' },
  { dial: '968', iso: 'OM', label: 'Oman (+968)' },
  { dial: '973', iso: 'BH', label: 'Bahrain (+973)' },
  { dial: '60', iso: 'MY', label: 'Malaysia (+60)' },
  { dial: '94', iso: 'LK', label: 'Sri Lanka (+94)' },
  { dial: '977', iso: 'NP', label: 'Nepal (+977)' },
  { dial: '880', iso: 'BD', label: 'Bangladesh (+880)' },
];

export const DEFAULT_DIAL_CODE = '91';

/** Regional-indicator flag emoji for a 2-letter ISO code (falls back to letters where unsupported). */
export function isoToFlag(iso: string): string {
  if (!/^[A-Za-z]{2}$/.test(iso)) return iso;
  return String.fromCodePoint(
    ...iso.toUpperCase().split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Split a stored phone into dial code + national number. */
export function parsePhoneValue(
  value: string,
  defaultDial = DEFAULT_DIAL_CODE,
): { dial: string; national: string } {
  const digits = digitsOnly(value);
  if (!digits) return { dial: defaultDial, national: '' };
  // A bare 10-digit number is a national number even when it starts like a dial code (91…, 60…, 97…).
  if (!value.trim().startsWith('+') && digits.length === 10) return { dial: defaultDial, national: digits };

  const sorted = [...DIAL_CODES].sort((a, b) => b.dial.length - a.dial.length);
  for (const opt of sorted) {
    if (digits.startsWith(opt.dial) && digits.length > opt.dial.length) {
      return { dial: opt.dial, national: digits.slice(opt.dial.length) };
    }
  }
  if (digits.length <= 10) {
    return { dial: defaultDial, national: digits };
  }
  return { dial: defaultDial, national: digits };
}

/** Empty is allowed unless `required`. India must be a 10-digit mobile starting 6–9. */
export function phoneFieldError(value: string, opts?: { required?: boolean }): string | null {
  const { dial, national } = parsePhoneValue(value);
  if (!national) return opts?.required ? 'Enter your phone number' : null;
  if (dial === '91' && !/^[6-9]\d{9}$/.test(national)) return 'Enter a 10-digit mobile number';
  if (dial !== '91' && (national.length < 6 || national.length > 15)) return 'Enter a valid phone number';
  return null;
}

/** Compose E.164-style string with leading +. */
export function composePhone(dial: string, national: string): string {
  const d = digitsOnly(dial);
  const n = digitsOnly(national);
  if (!n) return '';
  return `+${d}${n}`;
}

export interface PhoneFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  /** Digits-only dial code without +, default "91". */
  defaultDialCode?: string;
  /** Short controls with a visually hidden label, for dense toolbars. */
  compact?: boolean;
}

export function PhoneField({
  label,
  value,
  onChange,
  error,
  id,
  disabled,
  required,
  placeholder = '9876543210',
  className,
  defaultDialCode = DEFAULT_DIAL_CODE,
  compact = false,
}: PhoneFieldProps) {
  const inputId = useFieldId(label, id);
  const { dial, national } = useMemo(
    () => parsePhoneValue(value, defaultDialCode),
    [value, defaultDialCode],
  );

  // shortcut: caret jumps to the end on mid-number edits of a grouped +91 number; track selection if users complain.
  const displayNational =
    dial === '91' && national.length > 5 ? `${national.slice(0, 5)} ${national.slice(5)}` : national;

  function emit(nextDial: string, nextNational: string) {
    const digits = digitsOnly(nextNational);
    onChange(composePhone(nextDial, nextDial === '91' ? digits.slice(0, 10) : digits));
  }

  const lengthError =
    error ??
    (national.length > 0 ? (phoneFieldError(value) ?? undefined) : undefined);

  return (
    <Field
      label={label}
      htmlFor={inputId}
      error={lengthError}
      required={required}
      className={cn(compact && 'space-y-0 [&>label]:sr-only', className)}
    >
      <div className={cn('flex w-full min-w-0 items-stretch', compact ? 'gap-1.5' : 'gap-2')}>
        <div
          className={cn(
            'relative flex-none shrink-0',
            compact ? 'w-[5.75rem] max-w-[5.75rem]' : 'w-[7.5rem] max-w-[7.5rem]',
          )}
        >
          <select
            aria-label={`${label} country code`}
            className={cn(
              'w-full appearance-none overflow-hidden rounded-lg border border-border bg-bg-card pl-2 pr-7 text-text-primary outline-none transition focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20',
              compact ? 'h-8 text-xs' : 'h-11 text-sm',
              lengthError && 'border-status-error',
            )}
            value={dial}
            disabled={disabled}
            onChange={(e) => emit(e.target.value, national)}
          >
            {DIAL_CODES.map((opt) => (
              <option key={opt.dial} value={opt.dial}>
                {isoToFlag(opt.iso)} +{opt.dial}
              </option>
            ))}
          </select>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
        <div className="relative min-w-0 flex-1">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.9a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <input
            id={inputId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={dial === '91' ? Math.max(11, displayNational.length) : 15}
            required={required}
            disabled={disabled}
            placeholder={placeholder}
            className={cn(
              'w-full min-w-0 rounded-lg border border-border bg-bg-card pl-10 pr-3 text-text-primary outline-none transition focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20',
              compact ? 'h-8 text-xs' : 'h-11 text-sm',
              lengthError && 'border-status-error',
            )}
            value={displayNational}
            onChange={(e) => emit(dial, e.target.value)}
          />
        </div>
      </div>
    </Field>
  );
}
