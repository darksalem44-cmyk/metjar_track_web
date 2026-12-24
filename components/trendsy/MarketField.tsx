'use client';

import { SelectField } from '@/components/ui/fields';
import { marketKindLabels } from '@/lib/constants';
import { marketName } from '@/lib/trendsy/reference';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { ReferenceRetry } from './FieldParts';

/** «السوق»: أسواق ترندسي مجمّعة حسب النوع. null = خارج الأسواق. */
export function MarketField({
  value,
  onChange,
}: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
}) {
  const { index, error, retry } = useTrendsyReference();
  const groups = index?.marketGroups ?? [];
  const listed = groups.some((g) => g.markets.some((m) => m.id === value));
  return (
    <div>
      <SelectField label="السوق" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">خارج الأسواق</option>
        {/* سوق محفوظ أُوقف في ترندسي، أو لم تصل المراجع بعد: يبقى مختاراً كما هو */}
        {value && !listed && <option value={value}>{marketName(index, value)}</option>}
        {groups.map(({ kind, markets }) => (
          <optgroup key={kind} label={marketKindLabels[kind] ?? kind}>
            {markets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nameAr}
              </option>
            ))}
          </optgroup>
        ))}
      </SelectField>
      {error && <ReferenceRetry error={error} onRetry={retry} />}
    </div>
  );
}
