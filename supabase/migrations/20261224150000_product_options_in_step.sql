-- التعايش مع النسخ القديمة من التطبيقين، التي تكتب على القاعدة نفسها حتى تُحدَّث كل الأجهزة.
-- كل ما هنا يعدّل صف الكتابة نفسه قبل حفظه، ولا يحذف صنفاً ولا قيمة.

-- ═══════════════ 1) أسعار الأصناف ═══════════════

-- النسخ القديمة لا تعرف options وتكتب السعر والسعة والخيارات في الأعمدة القديمة وحدها، والجديدة تقرأ options أولاً.
-- ما يميّز كتابة النسخة الجديدة أنها ترسل options دائماً مع أي عمود بيع، حتى لو لم تتغيّر قيمتها؛
-- مُشغّل «update of options» يلتقط ذلك ويترك علامة للمُشغّل التالي (تعمل المُشغّلات بترتيب أسمائها).
create or replace function public.mark_product_options_written()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform set_config('app.product_options_written', new.id::text, true);
  return new;
end;
$$;

create or replace function public.sync_product_options_from_legacy()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_options jsonb := new.options;
  -- صنف جديد فارغ: لا تُنسخ إليه خصائص صنف آخر (اللون مثلاً) فتصبح خاطئة بصمت
  v_blank jsonb := '{"name": null, "values": [], "price": null, "compare_at": null, "stock_qty": null, "track_quantity": true, "sku": null, "unit": null, "unit_value": null}';
  v_old_price numeric := nullif(old.price, 0);
  v_new_price numeric := nullif(new.price, 0);
  v_was jsonb;
  v_item jsonb;
  v_at integer;
  v_label text;
begin
  if current_setting('app.product_options_written', true) = new.id::text then
    perform set_config('app.product_options_written', '', true);
    return new;
  end if;
  if old.options = '[]'::jsonb or new.options is distinct from old.options then
    return new;
  end if;

  -- السعر: الصنف الوحيد، أو كل صنف كان بالسعر السابق.
  -- مع تغيّر العملة يصبح سعر الأصناف الأخرى بلا معنى: يُفرَّغ ويُحفظ القديم بجانبه حتى يكتبه المستخدم من جديد.
  if new.price is distinct from old.price and new.price >= 0 then
    select jsonb_agg(
      case
        when jsonb_array_length(v_options) = 1 or (o ->> 'price')::numeric is not distinct from v_old_price then
          o || jsonb_build_object('price', v_new_price, 'compare_at',
            case when (o ->> 'compare_at')::numeric > coalesce(v_new_price, 0) and new.currency = old.currency then o -> 'compare_at' else 'null'::jsonb end)
        when new.currency is distinct from old.currency then
          o || jsonb_build_object('price', null, 'compare_at', null, 'price_before', o -> 'price', 'currency_before', old.currency)
        else o
      end order by n)
    into v_options
    from jsonb_array_elements(v_options) with ordinality as t(o, n);
  end if;

  -- السعة: الأعمدة القديمة تصف الصنف الأول
  if (new.unit, new.unit_value) is distinct from (old.unit, old.unit_value)
     and (new.unit is null) = (new.unit_value is null) and coalesce(new.unit_value, 1) > 0 then
    v_options := jsonb_set(v_options, '{0}', (v_options -> 0) || jsonb_build_object('unit', new.unit, 'unit_value', new.unit_value));
  end if;

  -- السعات الإضافية: تعديل سعر سعة موجودة يعدّل صنفها، والسعة الجديدة تصبح صنفاً
  if new.price_options is distinct from old.price_options and jsonb_typeof(new.price_options) = 'array' then
    for v_item in
      select e from jsonb_array_elements(new.price_options) as e
      where not old.price_options @> jsonb_build_array(e) and e ->> 'unit' is not null and (e ->> 'unit_value')::numeric > 0
    loop
      select e into v_was from jsonb_array_elements(old.price_options) as e
      where e ->> 'unit' = v_item ->> 'unit' and (e ->> 'unit_value')::numeric = (v_item ->> 'unit_value')::numeric limit 1;

      select n - 1 into v_at from jsonb_array_elements(v_options) with ordinality as t(o, n)
      where o ->> 'unit' = v_item ->> 'unit' and (o ->> 'unit_value')::numeric = (v_item ->> 'unit_value')::numeric
        and (o ->> 'price')::numeric is not distinct from nullif((coalesce(v_was, v_item) ->> 'price')::numeric, 0)
      order by n limit 1;

      if v_at is not null then
        v_options := jsonb_set(v_options, array[v_at::text], (v_options -> v_at) || jsonb_build_object(
          'price', nullif((v_item ->> 'price')::numeric, 0),
          'compare_at', case when (v_options -> v_at ->> 'compare_at')::numeric > (v_item ->> 'price')::numeric then v_options -> v_at -> 'compare_at' else 'null'::jsonb end));
      elsif v_was is null and jsonb_array_length(v_options) < 100 then
        v_options := v_options || jsonb_build_array(v_blank || jsonb_build_object(
          'key', gen_random_uuid(), 'price', nullif((v_item ->> 'price')::numeric, 0),
          'unit', v_item ->> 'unit', 'unit_value', (v_item ->> 'unit_value')::numeric));
      end if;
    end loop;
  end if;

  -- الخيارات النصية الجديدة: اسم للصنف الوحيد إن كان بلا اسم، وصنف لكل خيار آخر
  if new.variants is distinct from old.variants then
    for v_label in
      select btrim(l) from unnest(new.variants) with ordinality as t(l, n)
      where btrim(coalesce(l, '')) <> '' and char_length(btrim(l)) <= 200 and not (btrim(l) = any (old.variants))
      order by n
    loop
      continue when exists (select 1 from jsonb_array_elements(v_options) as o where o ->> 'name' = v_label);
      if jsonb_array_length(v_options) = 1 and coalesce(v_options -> 0 ->> 'name', '') = '' then
        v_options := jsonb_set(v_options, '{0,name}', to_jsonb(v_label));
      elsif jsonb_array_length(v_options) < 100 then
        v_options := v_options || jsonb_build_array(v_blank || jsonb_build_object(
          'key', gen_random_uuid(), 'name', v_label, 'price', v_new_price,
          'unit', v_options -> 0 -> 'unit', 'unit_value', v_options -> 0 -> 'unit_value'));
      end if;
    end loop;
  end if;

  new.options := v_options;
  return new;
end;
$$;

revoke all on function public.mark_product_options_written() from public, anon, authenticated;
revoke all on function public.sync_product_options_from_legacy() from public, anon, authenticated;

drop trigger if exists products_options_1_written on public.products;
create trigger products_options_1_written
before update of options on public.products
for each row execute function public.mark_product_options_written();

-- options ضمن الأعمدة هنا حتى تُستهلك العلامة في كل مرة ولا تبقى لتعديل لاحق في المعاملة نفسها
drop trigger if exists products_options_2_from_legacy on public.products;
create trigger products_options_2_from_legacy
before update of price, unit, unit_value, variants, price_options, options on public.products
for each row execute function public.sync_product_options_from_legacy();

-- ═══════════════ 2) الحقول الإضافية ═══════════════

-- تطبيق الموبايل القديم يحوّل كل حقل إضافي إلى رقم عند أي تعديل: «0933123456» تصبح 933123456.
-- إن كان الجديد هو النص القديم نفسه بعد التحويل يبقى النص كما كُتب، وأي تغيير حقيقي يمر.
create or replace function public.keep_custom_field_text()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if json_typeof(new.custom_fields) = 'object' and json_typeof(old.custom_fields) = 'object' then
    select json_object_agg(n.key, case
        when json_typeof(o.value) = 'string' and case json_typeof(n.value)
            when 'number' then btrim(o.value #>> '{}') ~ '^[+-]?(\d+\.?\d*|\.\d+)$' and (btrim(o.value #>> '{}'))::numeric = (n.value #>> '{}')::numeric
            when 'boolean' then lower(btrim(o.value #>> '{}')) = n.value #>> '{}'
            else false
          end
        then o.value else n.value end order by n.ord)
    into new.custom_fields
    from json_each(new.custom_fields) with ordinality as n(key, value, ord)
    left join lateral (select e.value from json_each(old.custom_fields) as e where e.key = n.key limit 1) as o on true;
    new.custom_fields := coalesce(new.custom_fields, '{}'::json);
  end if;
  return new;
end;
$$;

revoke all on function public.keep_custom_field_text() from public, anon, authenticated;

drop trigger if exists stores_keep_custom_field_text on public.stores;
create trigger stores_keep_custom_field_text
before update of custom_fields on public.stores
for each row execute function public.keep_custom_field_text();

drop trigger if exists branches_keep_custom_field_text on public.branches;
create trigger branches_keep_custom_field_text
before update of custom_fields on public.branches
for each row execute function public.keep_custom_field_text();
