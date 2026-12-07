import type { TextareaHTMLAttributes } from 'react';
import { cn } from '../utils';
import { Field, useFieldId } from './Field';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
}

export function Textarea({ label, error, id, className = '', ...props }: TextareaProps) {
  const textareaId = useFieldId(label, id);
  return (
    <Field label={label} htmlFor={textareaId} error={error} required={props.required}>
      <textarea
        id={textareaId}
        className={cn(
          'min-h-24 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-sm text-text-primary outline-none transition focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20',
          error && 'border-status-error',
          className,
        )}
        {...props}
      />
    </Field>
  );
}
