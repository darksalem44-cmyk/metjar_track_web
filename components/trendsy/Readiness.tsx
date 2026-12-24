import { AlertTriangle, CheckCircle2, Pencil } from 'lucide-react';
import { Button, Chip } from '@/components/ui/controls';
import { missingLabel, readinessBadge } from '@/lib/trendsy/missing';

const MISSING_TITLES = { product: 'ينقصه لترندسي', store: 'ينقص المتجر لترندسي' };

/** «جاهز لترندسي» */
export function ReadyChip() {
  return <Chip tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />} label="جاهز لترندسي" />;
}

/**
 * أعلى صفحة المنتج أو المتجر: ما ينقصه سطراً سطراً، أو شارة «جاهز لترندسي» حين لا ينقصه شيء.
 * لا تعرض شيئاً ما دامت الحالة غير معروفة (بعد الحفظ مباشرة).
 */
export function MissingCard({
  kind,
  missing,
  onEdit,
}: {
  kind: keyof typeof MISSING_TITLES;
  missing?: string[];
  /** زر «تعديل»؛ يُترك لمن لا يملك صلاحية التعديل. */
  onEdit?: () => void;
}) {
  if (!missing) return null;
  if (missing.length === 0) return <ReadyChip />;
  return (
    <section className="card border-[var(--warning)]/35 bg-[var(--warning-surface)] p-4">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 text-[14px] font-bold text-[var(--text)]">{MISSING_TITLES[kind]}</h3>
        {onEdit && (
          <Button type="button" variant="surface" size="sm" onClick={onEdit} icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}>
            تعديل
          </Button>
        )}
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {missing.map((code) => (
          <li key={code} className="flex items-start gap-2 text-[13px] text-[var(--text)]">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warning)]" aria-hidden="true" />
            {missingLabel(code)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** شارة صغيرة لبطاقات القوائم: «جاهز» أو «ينقصه n». لا تظهر إن لم تصل الحالة مع الصف. */
export function MissingDot({ missing }: { missing?: string[] }) {
  const badge = readinessBadge(missing);
  if (!badge) return null;
  return (
    <Chip
      tone={badge.ready ? 'success' : 'warning'}
      icon={<span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      label={badge.label}
    />
  );
}
