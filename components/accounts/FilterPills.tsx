import { cn } from '@/lib/utils';

/** صف أزرار اختيار واحد (فترة، دور، حالة...). */
export default function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
  small,
  className,
}: {
  /** اسم المجموعة لقارئ الشاشة. */
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  small?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex items-center gap-1.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={cn('pill', small && 'pill-sm', option.value === value && 'pill-on')}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
