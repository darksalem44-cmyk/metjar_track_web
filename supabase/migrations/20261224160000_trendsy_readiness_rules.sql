-- تشديد ما بُني في 20261224100000 بعد مراجعته مقابل عقد ترندسي: لا يُسمّى منتج «جاهزاً» إن كان ترندسي سيرفضه،
-- ولا يوقف رد واحد معطوب المزامنة الليلية.

-- ═══════════════ 1) المزامنة ═══════════════

alter table public.trendsy_units add column if not exists is_active boolean not null default true;

-- يطبّق رداً واحداً. أي رد ناقص أو مشوّه يرفع خطأ، والبيانات المحفوظة تبقى كما هي.
create or replace function public.trendsy_apply_reply(p_kind text, p_category_id uuid, p_doc jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_items jsonb;
begin
  v_items := p_doc -> case p_kind when 'units' then 'units' when 'markets' then 'markets' when 'form' then 'fields' else 'categories' end;
  if jsonb_typeof(v_items) is distinct from 'array' then
    raise exception 'unexpected body';
  end if;

  case p_kind
    when 'categories' then
      perform trendsy_apply_categories(p_doc);

    when 'categories_en' then
      with recursive tree as (
        select n.value as node from jsonb_array_elements(v_items) as n
        union all
        select c.value from tree t
        cross join lateral jsonb_array_elements(coalesce(t.node -> 'children', '[]'::jsonb)) as c
      )
      update trendsy_categories c set name_en = t.node ->> 'name'
      from tree t where c.id = (t.node ->> 'id')::uuid;

    when 'units' then
      -- قائمة أصغر من نصف الحالية رد ناقص لا سحب وحدات (كذلك الأسواق والشجرة)
      if jsonb_array_length(v_items) * 2 < (select count(*) from trendsy_units where is_active) then
        raise exception 'only % units', jsonb_array_length(v_items);
      end if;
      insert into trendsy_units (code, dimension, symbol, name_ar, sort, is_active, synced_at)
      select u.value ->> 'code', u.value ->> 'dimension', u.value ->> 'symbol', u.value ->> 'name', u.ordinality::integer, true, now()
      from jsonb_array_elements(v_items) with ordinality as u
      on conflict (code) do update set
        dimension = excluded.dimension, symbol = excluded.symbol, name_ar = excluded.name_ar,
        sort = excluded.sort, is_active = true, synced_at = now();
      update trendsy_units k set is_active = false, synced_at = now()
      where k.is_active and not exists (select 1 from jsonb_array_elements(v_items) u where u ->> 'code' = k.code);

    when 'markets' then
      if jsonb_array_length(v_items) * 2 < (select count(*) from trendsy_markets where is_active) then
        raise exception 'only % markets', jsonb_array_length(v_items);
      end if;
      insert into trendsy_markets (id, code, slug, name_ar, kind, governorate, sort, is_active, synced_at)
      select (m.value ->> 'id')::uuid, m.value ->> 'code', m.value ->> 'slug', m.value ->> 'name',
             m.value ->> 'kind', m.value -> 'governorate' ->> 'name', m.ordinality::integer, true, now()
      from jsonb_array_elements(v_items) with ordinality as m
      on conflict (id) do update set
        code = excluded.code, slug = excluded.slug, name_ar = excluded.name_ar, kind = excluded.kind,
        governorate = excluded.governorate, sort = excluded.sort, is_active = true, synced_at = now();
      update trendsy_markets k set is_active = false, synced_at = now()
      where k.is_active and not exists (select 1 from jsonb_array_elements(v_items) m where (m ->> 'id')::uuid = k.id);

    when 'form' then
      if p_doc ->> 'categoryId' is distinct from p_category_id::text then
        raise exception 'form of another category';
      end if;
      insert into trendsy_attributes (code, label_ar, type, unit, options, synced_at)
      select f ->> 'code', f ->> 'label', f ->> 'type', f ->> 'unit',
             coalesce((
               select jsonb_agg(jsonb_build_object('code', o.value ->> 'code', 'label', o.value ->> 'label', 'color', o.value ->> 'color') order by o.ordinality)
               from jsonb_array_elements(coalesce(f -> 'options', '[]'::jsonb)) with ordinality as o
             ), '[]'::jsonb),
             now()
      from jsonb_array_elements(v_items) as f
      on conflict (code) do update set
        label_ar = excluded.label_ar, type = excluded.type, unit = excluded.unit,
        options = excluded.options, synced_at = now();

      update trendsy_categories c set
        fields = coalesce((
          select jsonb_agg(jsonb_build_object('code', f ->> 'code', 'level', f ->> 'level', 'required', coalesce((f ->> 'isRequired')::boolean, false))
                           order by (f ->> 'sortOrder')::numeric)
          from jsonb_array_elements(v_items) as f
        ), '[]'::jsonb),
        fields_synced_at = now()
      where c.id = p_category_id;
  end case;
end;
$$;

-- يطبّق الردود الواصلة، كل رد وحده: المعطوب يُسجَّل تحذيراً ولا يلغي غيره.
create or replace function public.trendsy_apply_sync()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_applied integer := 0;
  r record;
begin
  for r in
    select q.request_id, q.kind, q.category_id, resp.status_code, resp.content
    from trendsy_sync_requests q
    join net._http_response resp on resp.id = q.request_id
    -- الشجرة قبل الأسماء الإنجليزية وقبل النماذج التي تشير إليها
    order by case q.kind when 'categories' then 0 when 'categories_en' then 1 else 2 end, q.request_id
  loop
    if r.status_code = 200 then
      begin
        perform trendsy_apply_reply(r.kind, r.category_id, r.content::jsonb);
        v_applied := v_applied + 1;
      exception when others then
        raise warning 'trendsy sync: % % ignored: %', r.kind, coalesce(r.category_id::text, ''), sqlerrm;
        -- نموذج معطوب دائماً لا يحتل أول الدفعة كل ليلة
        update trendsy_categories set fields_synced_at = now() where r.kind = 'form' and id = r.category_id;
      end;
    end if;

    delete from trendsy_sync_requests where request_id = r.request_id;
  end loop;

  -- ردود لم تصل خلال يوم (pg_net يحتفظ بالرد 6 ساعات)
  delete from trendsy_sync_requests where requested_at < now() - interval '1 day';
  return v_applied;
end;
$$;

revoke all on function public.trendsy_apply_reply(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.trendsy_apply_sync() from public, anon, authenticated;

-- ═══════════════ 2) النواقص ═══════════════

-- رموز خيارات الخاصية وحدها، حتى لا يُفكّ جدول الخيارات كاملاً (الماركات بالمئات) مع كل منتج.
create or replace function public.trendsy_option_codes(p_options jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(o ->> 'code'), '{}') from jsonb_array_elements(p_options) as o;
$$;

alter table public.trendsy_attributes
  add column if not exists option_codes text[] generated always as (public.trendsy_option_codes(options)) stored;

-- هل ينقص القيم خاصية إلزامية لهذا المستوى، أو فيها قيمة لم يعد ترندسي يقبلها
-- (خيار سُحب، أو نوع لا يطابق الخاصية، أو أكثر من خيار حيث يُقبل واحد).
create or replace function public.trendsy_values_incomplete(p_values jsonb, p_fields jsonb, p_level text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_fields @> '[{"required": true}]' and exists (
    select 1 from jsonb_array_elements(p_fields) as f
    where (f ->> 'required')::boolean and f ->> 'level' = p_level
      and not p_values @> jsonb_build_array(jsonb_build_object('code', f ->> 'code'))
  ) then
    return true;
  end if;

  if p_values = '[]'::jsonb then
    return false;
  end if;

  return exists (
    select 1 from jsonb_array_elements(p_values) as v
    left join trendsy_attributes a on a.code = v ->> 'code'
    where p_fields @> jsonb_build_array(jsonb_build_object('code', v ->> 'code', 'level', p_level))
      and case a.type
        when 'text' then v ? 'text'
        when 'number' then v ? 'number'
        when 'boolean' then v ? 'boolean'
        else v ? 'option_codes'
          and (a.type <> 'select' or jsonb_array_length(v -> 'option_codes') = 1)
          and not exists (select 1 from jsonb_array_elements_text(v -> 'option_codes') as c(code) where c.code <> all (a.option_codes))
      end is not true
  );
end;
$$;

-- حقل محسوب في PostgREST: products?select=*,trendsy_missing&trendsy_missing=eq.{}
-- القيم: name, description, category, store_category, attributes, images, price, currency, unit
-- تُحسب لكل منتج في كل قائمة، لذلك plpgsql (خطط محفوظة وخروج مبكر) و security definer
-- (بدونها تُعاد سياسات stores مع كل منتج). الثمن أن من يعرف معرّف متجر يستطيع استنتاج تصنيفاته الرئيسية، ولا شيء غيرها.
create or replace function public.trendsy_missing(p public.products)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_missing text[] := '{}';
  v_root uuid;
  v_fields jsonb;
  v_roots uuid[];
  v_sold jsonb := p.options;
begin
  if btrim(p.name) = '' or length(p.name) > 200 then
    v_missing := v_missing || 'name'::text;
  end if;
  if coalesce(btrim(p.description), '') = '' or length(p.description) > 5000 then
    v_missing := v_missing || 'description'::text;
  end if;

  if p.trendsy_category_id is not null then
    select root_id, fields into v_root, v_fields from trendsy_categories
    where id = p.trendsy_category_id and is_active and is_leaf;
  end if;
  if v_root is null or p.trendsy_category_id = any (p.extra_category_ids) or (
    p.extra_category_ids <> '{}' and exists (
      select 1 from unnest(p.extra_category_ids) as e(id)
      where not exists (select 1 from trendsy_categories x where x.id = e.id and x.is_active and x.is_leaf)
    )
  ) then
    v_missing := v_missing || 'category'::text;
  end if;

  if v_root is not null then
    select trendsy_category_ids into v_roots from stores where id = p.store_id;
    if cardinality(v_roots) > 0 and (v_root <> all (v_roots) or (
      p.extra_category_ids <> '{}' and exists (
        select 1 from trendsy_categories x where x.id = any (p.extra_category_ids) and x.root_id <> all (v_roots)
      )
    )) then
      v_missing := v_missing || 'store_category'::text;
    end if;
  end if;

  -- الصف الذي لم يُحفظ بعد من النسخة الجديدة يُباع بأعمدته القديمة: السعر الأساسي ثم السعات الإضافية
  if v_sold = '[]'::jsonb then
    v_sold := jsonb_build_array(jsonb_build_object('price', p.price, 'unit', p.unit, 'unit_value', p.unit_value)) || p.price_options;
  end if;

  if v_root is not null and v_fields <> '[]'::jsonb and (
    trendsy_values_incomplete(p.attributes, v_fields, 'product')
    or exists (
      select 1 from jsonb_array_elements(v_sold) as o
      where trendsy_values_incomplete(coalesce(o -> 'values', '[]'::jsonb), v_fields, 'variant')
    )
  ) then
    v_missing := v_missing || 'attributes'::text;
  end if;

  if cardinality(p.images_url) = 0 then
    v_missing := v_missing || 'images'::text;
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_sold) as o
    where coalesce((o ->> 'price')::numeric, 0) <= 0
       or (p.currency = 'SYP' and ((o ->> 'price')::numeric % 1 <> 0 or (o ->> 'compare_at')::numeric % 1 <> 0))
  ) then
    v_missing := v_missing || 'price'::text;
  end if;

  if p.currency <> 'SYP' then
    v_missing := v_missing || 'currency'::text;
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_sold) as o
    where o ->> 'unit' is not null and (
      (o ->> 'unit_value')::numeric > 1000000
      or (o ->> 'unit_value')::numeric <> round((o ->> 'unit_value')::numeric, 3)
      or not exists (select 1 from trendsy_units u where u.code = o ->> 'unit' and u.is_active)
    )
  ) then
    v_missing := v_missing || 'unit'::text;
  end if;

  return v_missing;
end;
$$;

-- القيم: contact_name, phone, categories, place
create or replace function public.trendsy_missing(s public.stores)
returns text[]
language sql
stable
set search_path = public
as $$
  select array_remove(array[
    case when coalesce(btrim(s.contact_name), '') = '' or length(s.contact_name) > 120 then 'contact_name' end,
    case when regexp_replace(translate(coalesce(s.phone, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[\s().-]', '', 'g') !~ '^\+?\d{7,15}$' then 'phone' end,
    case when cardinality(s.trendsy_category_ids) = 0 then 'categories' end,
    case when s.trendsy_market_id is null and length(coalesce(btrim(s.address), '')) not between 1 and 200 then 'place' end
  ], null);
$$;

revoke all on function public.trendsy_values_incomplete(jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.trendsy_missing(public.products) from public, anon;
revoke all on function public.trendsy_missing(public.stores) from public, anon;
grant execute on function public.trendsy_missing(public.products) to authenticated, service_role;
grant execute on function public.trendsy_missing(public.stores) to authenticated, service_role;

-- ═══════════════ 3) ربط التصنيفات ═══════════════

-- المربوط هو المرتبط بتصنيف ما زال حيّاً ونهائياً في ترندسي؛ غيره يظهر غير مربوط.
create or replace function public.trendsy_category_map(p_store_id uuid)
returns table (category text, total integer, assigned integer, targets uuid[])
language sql
stable
set search_path = public
as $$
  select coalesce(btrim(p.category), ''), count(*)::integer, count(c.id)::integer,
         coalesce(array_agg(distinct c.id) filter (where c.id is not null), '{}')
  from products p
  left join trendsy_categories c on c.id = p.trendsy_category_id and c.is_active and c.is_leaf
  where p.store_id = p_store_id
  group by 1
  order by 2 desc, 1;
$$;

-- يربط كل منتجات المتجر ذات تصنيف التاجر p_category بتصنيف ترندسي نهائي ويعيد عدد ما تغيّر.
-- الصلاحية كسياسات products: المدير، أو صاحب المتجر الذي يملك can_edit.
create or replace function public.assign_trendsy_category(
  p_store_id uuid,
  p_category text,
  p_trendsy_category_id uuid,
  p_overwrite boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile profiles%rowtype;
  v_store stores%rowtype;
  v_target trendsy_categories%rowtype;
  v_count integer;
begin
  select * into v_profile from profiles where id = auth.uid();
  if not found then
    raise exception 'UNAUTHORIZED: يجب تسجيل الدخول أولاً';
  end if;
  if v_profile.is_active is not true then
    raise exception 'ACCOUNT_DISABLED: الحساب معطّل';
  end if;

  select * into v_store from stores where id = p_store_id and deleted_at is null;
  if not found then
    raise exception 'STORE_NOT_FOUND: المتجر غير موجود';
  end if;
  -- «is not true»: قيمة فارغة في can_edit أو created_by تعني رفضاً لا سماحاً
  if (v_profile.role = 'manager' or (v_profile.can_edit and v_store.created_by = v_profile.id)) is not true then
    raise exception 'EDIT_NOT_ALLOWED: لا تملك صلاحية تعديل منتجات هذا المتجر';
  end if;

  select * into v_target from trendsy_categories where id = p_trendsy_category_id and is_active and is_leaf;
  if not found then
    raise exception 'INVALID_CATEGORY: اختر تصنيفاً نهائياً من تصنيفات ترندسي';
  end if;
  if cardinality(v_store.trendsy_category_ids) > 0 and v_target.root_id <> all (v_store.trendsy_category_ids) then
    raise exception 'CATEGORY_OUTSIDE_STORE: التصنيف خارج التصنيفات الرئيسية للمتجر';
  end if;

  perform set_config('app.quiet_product_updates', 'on', true);
  update products p set
    trendsy_category_id = v_target.id,
    -- ترندسي يرفض أن يتكرر التصنيف الأساسي بين الإضافية
    extra_category_ids = array_remove(p.extra_category_ids, v_target.id)
  where p.store_id = p_store_id
    and coalesce(btrim(p.category), '') = coalesce(btrim(p_category), '')
    and p.trendsy_category_id is distinct from v_target.id
    and (p_overwrite or not exists (
      select 1 from trendsy_categories c where c.id = p.trendsy_category_id and c.is_active and c.is_leaf
    ));
  get diagnostics v_count = row_count;
  perform set_config('app.quiet_product_updates', 'off', true);

  if v_count > 0 then
    insert into activity_events (actor_id, actor_role, event_action, entity_type, entity_id, entity_name, event_at, details)
    values (
      v_profile.id, v_profile.role::text, 'updated', 'store', v_store.id, v_store.name, now(),
      to_jsonb(v_store) || jsonb_build_object(
        'actor_name', coalesce(nullif(btrim(v_profile.full_name), ''), v_profile.email),
        'soft_delete', false,
        'bulk_action', 'assign_trendsy_category',
        'bulk_category', coalesce(p_category, ''),
        'bulk_target', v_target.path_ar,
        'bulk_count', v_count
      )
    );
  end if;

  return v_count;
end;
$$;

revoke all on function public.trendsy_category_map(uuid) from public, anon;
revoke all on function public.assign_trendsy_category(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.trendsy_category_map(uuid) to authenticated, service_role;
grant execute on function public.assign_trendsy_category(uuid, text, uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
