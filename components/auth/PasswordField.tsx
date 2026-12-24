'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/** حقل كلمة مرور جديدة مع زر الإظهار، ورسالة خطئه تحته. */
export default function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  error,
  disabled,
  autoFocus,
  onEnter,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور';

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block ps-0.5 text-[12px] font-semibold text-[var(--text-secondary)]">
        {label} <span className="text-[var(--error)]">*</span>
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onEnter?.();
          }}
          placeholder={placeholder}
          dir="ltr"
          autoComplete="new-password"
          disabled={disabled}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(
            'w-full field px-10 py-2.5 rounded-[12px] text-[13px] text-[var(--text)] text-left disabled:opacity-50 disabled:cursor-not-allowed',
            error && 'border-[var(--error)]',
          )}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-label={toggleLabel}
          aria-pressed={visible}
          className="absolute end-2.5 top-1/2 -translate-y-1/2 grid place-items-center w-7 h-7 rounded-full text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="anim-fade text-[11px] font-medium text-[var(--error)]">
          {error}
        </p>
      )}
    </div>
  );
}
