'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface FieldShellProps {
  id: string;
  label: ReactNode;
  error?: string | undefined;
  hint?: ReactNode;
  /** Visually hide the label (it stays available to screen readers). */
  hideLabel?: boolean;
  className?: string | undefined;
  children: ReactNode;
}

function FieldShell({ id, label, error, hint, hideLabel, className, children }: FieldShellProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className={cn('field-label', hideLabel && 'sr-only')}>
        {label}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: ReactNode): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export interface InputProps extends Omit<ComponentPropsWithRef<'input'>, 'size'> {
  label: ReactNode;
  /** Error text: 12 px rose below the field; sets aria-invalid. */
  error?: string | undefined;
  hint?: ReactNode;
  hideLabel?: boolean;
  wrapperClassName?: string;
}

/**
 * 48 px pill input on paper with a line border; label 13 px above; error 12 px rose below.
 * Password inputs get an eye button that shows or hides what was typed.
 */
export function Input({
  label,
  error,
  hint,
  hideLabel,
  wrapperClassName,
  id,
  className,
  type,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const input = (
    <input
      id={inputId}
      type={isPassword && shown ? 'text' : type}
      className={cn('input', isPassword && 'pr-12', className)}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(inputId, error, hint)}
      {...props}
    />
  );
  return (
    <FieldShell
      id={inputId}
      label={label}
      error={error}
      hint={hint}
      hideLabel={hideLabel}
      className={wrapperClassName}
    >
      {isPassword ? (
        <div className="relative">
          {input}
          <button
            type="button"
            className="ico absolute top-1/2 right-1 -translate-y-1/2 text-cocoa-700"
            aria-controls={inputId}
            aria-pressed={shown}
            aria-label="Show password"
            disabled={props.disabled}
            onClick={() => {
              setShown((v) => !v);
            }}
          >
            {shown ? (
              <EyeOff aria-hidden size={20} strokeWidth={1.6} />
            ) : (
              <Eye aria-hidden size={20} strokeWidth={1.6} />
            )}
          </button>
        </div>
      ) : (
        input
      )}
    </FieldShell>
  );
}

export interface TextareaProps extends ComponentPropsWithRef<'textarea'> {
  label: ReactNode;
  error?: string | undefined;
  hint?: ReactNode;
  hideLabel?: boolean;
  wrapperClassName?: string;
}

export function Textarea({
  label,
  error,
  hint,
  hideLabel,
  wrapperClassName,
  id,
  className,
  ...props
}: TextareaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldShell
      id={inputId}
      label={label}
      error={error}
      hint={hint}
      hideLabel={hideLabel}
      className={wrapperClassName}
    >
      <textarea
        id={inputId}
        className={cn('input', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        {...props}
      />
    </FieldShell>
  );
}
