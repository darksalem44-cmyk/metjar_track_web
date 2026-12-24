-- ربط متجر تراك بتطبيق ترندسي: كل ما يطلبه ترندسي لإضافة منتج أو متجر.
-- نفّذ هذا الملف قبل نشر نسختي الويب والموبايل اللتين تقرآن الأعمدة الجديدة.
--
-- كل ما فيه إضافي: لا يحذف عموداً ولا صفاً، ولا يعدّل أي صف موجود (الأعمدة الجديدة لها
-- قيم افتراضية، فلا تنطلق مشغّلات سجل النشاط على المنتجات الحالية).
--
-- المحتوى:
--   1) جداول مرجعية منسوخة من واجهة ترندسي العامة (التصنيفات، الخصائص، الوحدات، الأسواق)
--   2) مزامنة يومية لها عبر pg_net + pg_cron (قراءات عامة بلا أي مفتاح سري)
--   3) أعمدة المنتجات، 4) أعمدة المتاجر
--   5) trendsy_missing: ما ينقص المنتج/المتجر ليقبله ترندسي — قاعدة واحدة للويب والموبايل
--   6) ربط تصنيفات التاجر بتصنيفات ترندسي دفعة واحدة

-- ═══════════════ 1) الجداول المرجعية ═══════════════

create table if not exists public.trendsy_categories (
  id uuid primary key,                              -- نفس المعرّف في ترندسي (categoryId)
  slug text not null,
  parent_id uuid references public.trendsy_categories(id),
  root_id uuid not null,                            -- التصنيف الرئيسي (المستوى الأول)
  name_ar text not null,
  name_en text,
  path_ar text not null,                            -- «المنزل والمطبخ › ديكور المنزل»
  depth smallint not null,
  sort integer not null,
  is_leaf boolean not null,                         -- ترندسي يقبل المنتج في تصنيف نهائي فقط
  is_active boolean not null default true,          -- يُعطَّل ولا يُحذف إن اختفى من ترندسي
  fields jsonb not null default '[]'::jsonb,        -- [{"code","level":"product|variant","required"}]
  fields_synced_at timestamptz,
  synced_at timestamptz not null default now()
);

create index if not exists trendsy_categories_parent_idx on public.trendsy_categories(parent_id);

create table if not exists public.trendsy_attributes (
  code text primary key,
  label_ar text not null,
  type text not null check (type in ('select', 'multi_select', 'number', 'text', 'boolean')),
  unit text,
  options jsonb not null default '[]'::jsonb,       -- [{"code","label","color"}]
  synced_at timestamptz not null default now()
);

create table if not exists public.trendsy_units (
  code text primary key,
  dimension text not null,
  symbol text not null,
  name_ar text not null,
  sort integer not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.trendsy_markets (
  id uuid primary key,
  code text not null,                               -- marketCode في طلب التاجر
  slug text not null,
  name_ar text not null,
  kind text not null,
  governorate text,
  sort integer not null,
  is_active boolean not null default true,
  synced_at timestamptz not null default now()
);

-- طلبات المزامنة المعلّقة (للخادم فقط: لا سياسة قراءة)
create table if not exists public.trendsy_sync_requests (
  request_id bigint primary key,
  kind text not null check (kind in ('categories', 'categories_en', 'units', 'markets', 'form')),
  category_id uuid,
  requested_at timestamptz not null default now()
);

alter table public.trendsy_categories enable row level security;
alter table public.trendsy_attributes enable row level security;
alter table public.trendsy_units enable row level security;
alter table public.trendsy_markets enable row level security;
alter table public.trendsy_sync_requests enable row level security;

drop policy if exists trendsy_categories_read on public.trendsy_categories;
create policy trendsy_categories_read on public.trendsy_categories for select to authenticated using (true);
drop policy if exists trendsy_attributes_read on public.trendsy_attributes;
create policy trendsy_attributes_read on public.trendsy_attributes for select to authenticated using (true);
drop policy if exists trendsy_units_read on public.trendsy_units;
create policy trendsy_units_read on public.trendsy_units for select to authenticated using (true);
drop policy if exists trendsy_markets_read on public.trendsy_markets;
create policy trendsy_markets_read on public.trendsy_markets for select to authenticated using (true);

-- ═══════════════ 2) المزامنة من ترندسي ═══════════════

-- يطلب المراجع (الشجرة والوحدات والأسواق) ونماذج خصائص أقدم p_forms تصنيف نهائي.
-- حدّ ترندسي للقراءات العامة 60 طلباً في الدقيقة، لذلك تُوزَّع النماذج على دفعات.
create or replace function public.trendsy_request_sync(p_reference boolean default true, p_forms integer default 45)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base constant text := 'https://api.trend-sy.com/api/v1/public/';
  v_count integer := 0;
  r record;
begin
  if p_reference then
    for r in
      select * from (values
        ('categories', 'categories', 'ar'),
        ('categories_en', 'categories', 'en'),
        ('units', 'units', 'ar'),
        ('markets', 'markets', 'ar')
      ) as t(kind, path, lang)
    loop
      insert into trendsy_sync_requests (request_id, kind)
      values (
        net.http_get(v_base || r.path, headers := jsonb_build_object('Accept-Language', r.lang), timeout_milliseconds := 25000),
        r.kind
      );
      v_count := v_count + 1;
    end loop;
  end if;

  for r in
    select id from trendsy_categories
    where is_active and is_leaf
    order by fields_synced_at nulls first, sort
    limit greatest(p_forms, 0)
  loop
    insert into trendsy_sync_requests (request_id, kind, category_id)
    values (
      net.http_get(
        v_base || 'categories/' || r.id || '/form-schema',
        headers := jsonb_build_object('Accept-Language', 'ar'),
        timeout_milliseconds := 25000
      ),
      'form', r.id
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- يكتب شجرة التصنيفات. يرفض شجرة أصغر من نصف الحالية حتى لا يعطّل رد ناقص تصنيفات حيّة.
create or replace function public.trendsy_apply_categories(p_doc jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new integer;
  v_active integer;
begin
  create temporary table if not exists trendsy_tree_tmp (
    id uuid, slug text, parent_id uuid, root_id uuid, name_ar text, path_ar text,
    depth integer, sort integer, is_leaf boolean
  ) on commit drop;
  truncate trendsy_tree_tmp;

  insert into trendsy_tree_tmp
  with recursive tree as (
    select n.value as node, null::uuid as parent_id, (n.value ->> 'id')::uuid as root_id,
           n.value ->> 'name' as path, 0 as depth, array[n.ordinality] as ord
    from jsonb_array_elements(p_doc -> 'categories') with ordinality as n
    union all
    select c.value, (t.node ->> 'id')::uuid, t.root_id,
           t.path || ' › ' || (c.value ->> 'name'), t.depth + 1, t.ord || c.ordinality
    from tree t
    cross join lateral jsonb_array_elements(coalesce(t.node -> 'children', '[]'::jsonb)) with ordinality as c
  )
  select (node ->> 'id')::uuid, node ->> 'slug', parent_id, root_id, node ->> 'name', path, depth,
         (row_number() over (order by ord))::integer,
         jsonb_array_length(coalesce(node -> 'children', '[]'::jsonb)) = 0
  from tree;

  select count(*) into v_new from trendsy_tree_tmp;
  select count(*) into v_active from trendsy_categories where is_active;
  if v_new = 0 or v_new * 2 < v_active then
    raise warning 'trendsy sync: tree of % nodes ignored (% active)', v_new, v_active;
    return 0;
  end if;

  insert into trendsy_categories (id, slug, parent_id, root_id, name_ar, path_ar, depth, sort, is_leaf, is_active, synced_at)
  select id, slug, parent_id, root_id, name_ar, path_ar, depth, sort, is_leaf, true, now() from trendsy_tree_tmp
  on conflict (id) do update set
    slug = excluded.slug, parent_id = excluded.parent_id, root_id = excluded.root_id,
    name_ar = excluded.name_ar, path_ar = excluded.path_ar, depth = excluded.depth,
    sort = excluded.sort, is_leaf = excluded.is_leaf, is_active = true, synced_at = now();

  update trendsy_categories c set is_active = false, synced_at = now()
  where c.is_active and not exists (select 1 from trendsy_tree_tmp t where t.id = c.id);

  return v_new;
end;
$$;

-- يطبّق الردود الواصلة ثم يزيل طلباتها من جدول المتابعة. الرد الفاشل يُعاد في الدورة التالية.
create or replace function public.trendsy_apply_sync()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_applied integer := 0;
  v_doc jsonb;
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
      v_doc := r.content::jsonb;

      case r.kind
        when 'categories' then
          perform trendsy_apply_categories(v_doc);

        when 'categories_en' then
          with recursive tree as (
            select n.value as node from jsonb_array_elements(v_doc -> 'categories') as n
            union all
            select c.value from tree t
            cross join lateral jsonb_array_elements(coalesce(t.node -> 'children', '[]'::jsonb)) as c
          )
          update trendsy_categories c set name_en = t.node ->> 'name'
          from tree t where c.id = (t.node ->> 'id')::uuid;

        when 'units' then
          insert into trendsy_units (code, dimension, symbol, name_ar, sort, synced_at)
          select u.value ->> 'code', u.value ->> 'dimension', u.value ->> 'symbol', u.value ->> 'name', u.ordinality::integer, now()
          from jsonb_array_elements(v_doc -> 'units') with ordinality as u
          on conflict (code) do update set
            dimension = excluded.dimension, symbol = excluded.symbol, name_ar = excluded.name_ar,
            sort = excluded.sort, synced_at = now();

        when 'markets' then
          insert into trendsy_markets (id, code, slug, name_ar, kind, governorate, sort, is_active, synced_at)
          select (m.value ->> 'id')::uuid, m.value ->> 'code', m.value ->> 'slug', m.value ->> 'name',
                 m.value ->> 'kind', m.value -> 'governorate' ->> 'name', m.ordinality::integer, true, now()
          from jsonb_array_elements(v_doc -> 'markets') with ordinality as m
          on conflict (id) do update set
            code = excluded.code, slug = excluded.slug, name_ar = excluded.name_ar, kind = excluded.kind,
            governorate = excluded.governorate, sort = excluded.sort, is_active = true, synced_at = now();
          if jsonb_array_length(v_doc -> 'markets') > 0 then
            update trendsy_markets k set is_active = false, synced_at = now()
            where k.is_active and not exists (
              select 1 from jsonb_array_elements(v_doc -> 'markets') m where (m ->> 'id')::uuid = k.id
            );
          end if;

        when 'form' then
          insert into trendsy_attributes (code, label_ar, type, unit, options, synced_at)
          select f ->> 'code', f ->> 'label', f ->> 'type', f ->> 'unit',
                 coalesce((
                   select jsonb_agg(jsonb_build_object('code', o.value ->> 'code', 'label', o.value ->> 'label', 'color', o.value ->> 'color') order by o.ordinality)
                   from jsonb_array_elements(coalesce(f -> 'options', '[]'::jsonb)) with ordinality as o
                 ), '[]'::jsonb),
                 now()
          from jsonb_array_elements(v_doc -> 'fields') as f
          on conflict (code) do update set
            label_ar = excluded.label_ar, type = excluded.type, unit = excluded.unit,
            options = excluded.options, synced_at = now();

          update trendsy_categories c set
            fields = coalesce((
              select jsonb_agg(jsonb_build_object('code', f ->> 'code', 'level', f ->> 'level', 'required', coalesce((f ->> 'isRequired')::boolean, false))
                               order by (f ->> 'sortOrder')::numeric)
              from jsonb_array_elements(v_doc -> 'fields') as f
            ), '[]'::jsonb),
            fields_synced_at = now()
          where c.id = r.category_id;
      end case;

      v_applied := v_applied + 1;
    end if;

    delete from trendsy_sync_requests where request_id = r.request_id;
  end loop;

  -- ردود لم تصل خلال يوم (pg_net يحتفظ بالرد 6 ساعات)
  delete from trendsy_sync_requests where requested_at < now() - interval '1 day';
  return v_applied;
end;
$$;

revoke all on function public.trendsy_request_sync(boolean, integer) from public, anon, authenticated;
revoke all on function public.trendsy_apply_categories(jsonb) from public, anon, authenticated;
revoke all on function public.trendsy_apply_sync() from public, anon, authenticated;

-- كل ليلة: 04:10 بتوقيت دمشق تُطلب المراجع ودفعة نماذج، و04:16 الدفعة الثانية.
select cron.schedule('trendsy-sync-request', '10,16 1 * * *',
  $$select public.trendsy_request_sync(extract(minute from now()) < 15, 45)$$);
select cron.schedule('trendsy-sync-apply', '13,19 1 * * *',
  $$select public.trendsy_apply_sync()$$);

-- ═══════════════ 3) المنتجات ═══════════════

-- قيم الخصائص كما يستقبلها ترندسي (AttributeValueInputDto):
-- [{"code":"brand","option_codes":["zara"]}, {"code":"model_number","text":"X1"},
--  {"code":"power_watt","number":"500"}, {"code":"…","boolean":true}]
create or replace function public.trendsy_values_valid(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(p) = 'array' and not exists (
    select 1 from jsonb_array_elements(p) as v
    where (
      jsonb_typeof(v) = 'object'
      and coalesce(v ->> 'code', '') <> ''
      and case
        when v ? 'option_codes' then jsonb_typeof(v -> 'option_codes') = 'array' and v -> 'option_codes' <> '[]'::jsonb
        when v ? 'text' then jsonb_typeof(v -> 'text') = 'string' and btrim(v ->> 'text') <> '' and length(v ->> 'text') <= 200
        when v ? 'number' then jsonb_typeof(v -> 'number') = 'string' and v ->> 'number' ~ '^-?\d{1,12}(\.\d{1,3})?$'
        when v ? 'boolean' then jsonb_typeof(v -> 'boolean') = 'boolean'
        else false
      end
    ) is not true
  );
$$;

-- أصناف المنتج (DraftVariantDto): كل عنصر صنف يُباع بسعره وكميته وقيمه.
-- {"key": uuid, "name": نص|null, "values": [...], "price": رقم|null, "compare_at": رقم|null,
--  "stock_qty": عدد|null, "track_quantity": bool, "sku": نص|null, "unit": رمز|null, "unit_value": رقم|null}
create or replace function public.product_options_valid(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 100 and not exists (
    select 1 from jsonb_array_elements(p) as o
    where (
      jsonb_typeof(o) = 'object'
      and coalesce(o ->> 'key', '') <> ''
      and coalesce(jsonb_typeof(o -> 'price'), 'null') in ('null', 'number')
      and coalesce((o ->> 'price')::numeric, 0) >= 0
      and coalesce(jsonb_typeof(o -> 'compare_at'), 'null') in ('null', 'number')
      and (o ->> 'compare_at' is null or (o ->> 'compare_at')::numeric > coalesce((o ->> 'price')::numeric, 0))
      and coalesce(jsonb_typeof(o -> 'stock_qty'), 'null') in ('null', 'number')
      and coalesce((o ->> 'stock_qty')::numeric, 0) between 0 and 1000000
      and coalesce((o ->> 'stock_qty')::numeric, 0) = trunc(coalesce((o ->> 'stock_qty')::numeric, 0))
      and (o ->> 'sku' is null or o ->> 'sku' ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,49}$')
      and ((o ->> 'unit') is null) = ((o ->> 'unit_value') is null)
      and coalesce((o ->> 'unit_value')::numeric, 1) > 0
      and public.trendsy_values_valid(coalesce(o -> 'values', '[]'::jsonb))
    ) is not true
  );
$$;

alter table public.products
  add column if not exists name_en text,
  add column if not exists description_en text,
  add column if not exists trendsy_category_id uuid references public.trendsy_categories(id),
  add column if not exists extra_category_ids uuid[] not null default '{}',
  add column if not exists attributes jsonb not null default '[]'::jsonb,
  add column if not exists options jsonb not null default '[]'::jsonb;

create index if not exists idx_products_trendsy_category_id on public.products(trendsy_category_id);

alter table public.products drop constraint if exists products_extra_categories_check;
alter table public.products add constraint products_extra_categories_check
  check (cardinality(extra_category_ids) <= 3);
alter table public.products drop constraint if exists products_attributes_check;
alter table public.products add constraint products_attributes_check
  check (public.trendsy_values_valid(attributes));
alter table public.products drop constraint if exists products_options_check;
alter table public.products add constraint products_options_check
  check (public.product_options_valid(options));

-- ═══════════════ 4) المتاجر ═══════════════

alter table public.stores
  add column if not exists name_en text,
  add column if not exists description text,
  add column if not exists contact_name text,
  add column if not exists logo_image_url text,
  add column if not exists trendsy_category_ids uuid[] not null default '{}',
  add column if not exists trendsy_market_id uuid references public.trendsy_markets(id),
  add column if not exists closed_days text[] not null default '{}';

alter table public.stores drop constraint if exists stores_trendsy_categories_check;
alter table public.stores add constraint stores_trendsy_categories_check
  check (cardinality(trendsy_category_ids) <= 3);
alter table public.stores drop constraint if exists stores_closed_days_check;
alter table public.stores add constraint stores_closed_days_check
  check (closed_days <@ array['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']);

-- حذف المتجر نهائياً ينظّف صورة الشعار أيضاً (بقية الدالة كما كانت)
create or replace function public.queue_store_storage_cleanup()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  collected_paths text[];
begin
  select coalesce(array_agg(path), '{}'::text[])
    into collected_paths
  from (
    select unnest(coalesce(old.cover_image_urls, '{}'::text[])) as path
    union all
    select old.signage_image_url where old.signage_image_url is not null
    union all
    select old.logo_image_url where old.logo_image_url is not null
    union all
    select old.shamcash_qr_image_url where old.shamcash_qr_image_url is not null
    union all
    select old.paymera_qr_image_url where old.paymera_qr_image_url is not null
    union all
    select unnest(coalesce(p.images_url, '{}'::text[])) as path
    from public.products p
    where p.store_id = old.id
  ) collected
  where path is not null and btrim(path) <> '';

  insert into public.storage_cleanup_queue (store_id, paths)
  values (old.id, collected_paths);

  return old;
end;
$function$;

-- ═══════════════ 5) النواقص بحسب قواعد ترندسي ═══════════════

-- حقل محسوب في PostgREST: products?select=*,trendsy_missing&trendsy_missing=eq.{}
-- القيم: name, description, category, store_category, attributes, images, price, currency, unit
-- security definer للسرعة فقط: لا تقرأ إلا التصنيفات الرئيسية لمتجر صفٍّ يراه المستخدم أصلاً،
-- وبدونها تُعاد سياسات stores مع كل منتج (3 ثوانٍ بدل أقل من ثانية على 12 ألف منتج).
create or replace function public.trendsy_missing(p public.products)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    case when btrim(p.name) = '' or length(p.name) > 200 then 'name' end,
    case when coalesce(btrim(p.description), '') = '' or length(p.description) > 5000 then 'description' end,
    case when c.id is null then 'category' end,
    case when c.id is not null and cardinality(s.trendsy_category_ids) > 0
              and c.root_id <> all (s.trendsy_category_ids) then 'store_category' end,
    case when exists (
      select 1 from jsonb_array_elements(c.fields) as f
      where (f ->> 'required')::boolean
        and case f ->> 'level'
          when 'product' then not p.attributes @> jsonb_build_array(jsonb_build_object('code', f ->> 'code'))
          else p.options = '[]'::jsonb or exists (
            select 1 from jsonb_array_elements(p.options) as o
            where not coalesce(o -> 'values', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('code', f ->> 'code'))
          )
        end
    ) then 'attributes' end,
    case when cardinality(p.images_url) = 0 then 'images' end,
    case when case
        when p.options = '[]'::jsonb then p.price <= 0 or (p.currency = 'SYP' and p.price <> trunc(p.price))
        else exists (
          select 1 from jsonb_array_elements(p.options) as o
          where coalesce((o ->> 'price')::numeric, 0) <= 0
             or (p.currency = 'SYP' and (o ->> 'price')::numeric <> trunc((o ->> 'price')::numeric))
        )
      end then 'price' end,
    case when p.currency <> 'SYP' then 'currency' end,
    case when case
        when p.options = '[]'::jsonb then p.unit is not null and not exists (select 1 from trendsy_units u where u.code = p.unit)
        else exists (
          select 1 from jsonb_array_elements(p.options) as o
          where o ->> 'unit' is not null and not exists (select 1 from trendsy_units u where u.code = o ->> 'unit')
        )
      end then 'unit' end
  ], null)
  from (select 1) as one
  left join trendsy_categories c on c.id = p.trendsy_category_id and c.is_active and c.is_leaf
  left join stores s on s.id = p.store_id;
$$;

-- القيم: contact_name, phone, categories, place
create or replace function public.trendsy_missing(s public.stores)
returns text[]
language sql
stable
set search_path = public
as $$
  select array_remove(array[
    case when coalesce(btrim(s.contact_name), '') = '' then 'contact_name' end,
    case when coalesce(btrim(s.phone), '') = '' then 'phone' end,
    case when cardinality(s.trendsy_category_ids) = 0 then 'categories' end,
    case when s.trendsy_market_id is null and coalesce(btrim(s.address), '') = '' then 'place' end
  ], null);
$$;

-- ملخص الجاهزية لكل متجر حي (أو لمتجر واحد)، ضمن ما تسمح به سياسات القراءة للمستخدم.
create or replace function public.trendsy_readiness(p_store_id uuid default null)
returns table (store_id uuid, total integer, ready integer, missing jsonb)
language sql
stable
set search_path = public
as $$
  with m as materialized (
    select p.store_id, public.trendsy_missing(p) as miss
    from products p
    join stores s on s.id = p.store_id and s.deleted_at is null
    where p_store_id is null or p.store_id = p_store_id
  ),
  codes as (
    select m.store_id, code, count(*) as n from m cross join lateral unnest(m.miss) as code group by 1, 2
  )
  select m.store_id, count(*)::integer, (count(*) filter (where m.miss = '{}'))::integer,
         coalesce((select jsonb_object_agg(k.code, k.n) from codes k where k.store_id = m.store_id), '{}'::jsonb)
  from m group by m.store_id;
$$;

-- ═══════════════ 6) ربط التصنيفات دفعة واحدة ═══════════════

-- تصنيفات التاجر كما كُتبت في متجر واحد، مع عدد منتجات كل منها وما رُبط منها.
create or replace function public.trendsy_category_map(p_store_id uuid)
returns table (category text, total integer, assigned integer, targets uuid[])
language sql
stable
set search_path = public
as $$
  select coalesce(btrim(p.category), ''), count(*)::integer, count(p.trendsy_category_id)::integer,
         coalesce(array_agg(distinct p.trendsy_category_id) filter (where p.trendsy_category_id is not null), '{}')
  from products p
  where p.store_id = p_store_id
  group by 1
  order by 2 desc, 1;
$$;

-- سجل النشاط: التحديث الجماعي يسجّل حدثاً واحداً على المتجر بدل حدث لكل منتج.
-- الإضافة الوحيدة على الدالة هي شرط app.quiet_product_updates في أولها.
create or replace function public.record_activity_event()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
DECLARE
  v_actor_id uuid;
  v_actor_role text;
  v_actor_name text;
  v_entity_type text;
  v_entity_id uuid;
  v_entity_name text;
  v_action text;
  v_details jsonb;
  v_old_json jsonb;
  v_new_json jsonb;
  v_is_soft_delete boolean := false;
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purge_deleted_stores', true) = 'on' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'products'
     AND current_setting('app.quiet_product_updates', true) = 'on' THEN
    RETURN NEW;
  END IF;

  v_old_json := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  v_new_json := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE '{}'::jsonb END;

  v_actor_id := COALESCE(
    (SELECT auth.uid()),
    CASE WHEN TG_OP = 'DELETE' THEN OLD.created_by ELSE NEW.created_by END
  );

  SELECT p.role::text, COALESCE(NULLIF(btrim(p.full_name), ''), p.email, v_actor_id::text)
    INTO v_actor_role, v_actor_name
  FROM public.profiles AS p
  WHERE p.id = v_actor_id;

  v_actor_name := COALESCE(v_actor_name, v_actor_id::text, 'غير معروف');

  v_entity_type := CASE TG_TABLE_NAME
    WHEN 'stores' THEN 'store'
    WHEN 'branches' THEN 'branch'
    WHEN 'products' THEN 'product'
  END;

  v_is_soft_delete := TG_OP = 'UPDATE'
    AND TG_TABLE_NAME IN ('stores', 'branches', 'products')
    AND (v_old_json ->> 'deleted_at') IS NULL
    AND (v_new_json ->> 'deleted_at') IS NOT NULL;

  v_action := CASE
    WHEN v_is_soft_delete THEN 'deleted'
    WHEN TG_OP = 'INSERT' THEN 'created'
    WHEN TG_OP = 'UPDATE' THEN 'updated'
    WHEN TG_OP = 'DELETE' THEN 'deleted'
  END;

  v_entity_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  v_entity_name := CASE WHEN TG_OP = 'DELETE' THEN OLD.name ELSE NEW.name END;

  v_details := (
    CASE
      WHEN TG_OP = 'DELETE' THEN v_old_json
      ELSE v_new_json
    END
  ) || jsonb_build_object(
    'actor_name', v_actor_name,
    'soft_delete', v_is_soft_delete
  );

  INSERT INTO public.activity_events (
    actor_id, actor_role, event_action, entity_type, entity_id,
    entity_name, event_at, details
  ) VALUES (
    v_actor_id, v_actor_role, v_action, v_entity_type, v_entity_id,
    v_entity_name, now(), v_details
  );

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;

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
  if not (v_profile.role = 'manager' or (v_profile.can_edit and v_store.created_by = v_profile.id)) then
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
  update products set trendsy_category_id = v_target.id
  where store_id = p_store_id
    and coalesce(btrim(category), '') = coalesce(btrim(p_category), '')
    and trendsy_category_id is distinct from v_target.id
    and (p_overwrite or trendsy_category_id is null);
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

revoke all on function public.trendsy_missing(public.products) from public, anon;
revoke all on function public.trendsy_missing(public.stores) from public, anon;
revoke all on function public.trendsy_readiness(uuid) from public, anon;
revoke all on function public.trendsy_category_map(uuid) from public, anon;
revoke all on function public.assign_trendsy_category(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.trendsy_missing(public.products) to authenticated, service_role;
grant execute on function public.trendsy_missing(public.stores) to authenticated, service_role;
grant execute on function public.trendsy_readiness(uuid) to authenticated, service_role;
grant execute on function public.trendsy_category_map(uuid) to authenticated, service_role;
grant execute on function public.assign_trendsy_category(uuid, text, uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
