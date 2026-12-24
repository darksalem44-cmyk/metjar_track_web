-- اختبار مُشغّلات 20261224150000_product_options_in_step.sql و20261224170000: من يكتب options ومن يكتب الأعمدة القديمة وحدها.
-- يُنفَّذ في محرر SQL على قاعدة فيها منتج واحد على الأقل، ويقف عند أول خطأ. ينتهي بـ rollback فلا يغيّر شيئاً.
begin;

do $$
declare
  v_id uuid;
  v_options jsonb;
  v_before jsonb;
  v_kilo constant jsonb := '{"key": "11111111-1111-4111-8111-111111111111", "name": null, "values": [], "price": 100, "compare_at": 150, "stock_qty": 5, "track_quantity": true, "sku": "A-1", "unit": "kg", "unit_value": 1, "future": "x"}';
  v_red constant jsonb := '{"key": "22222222-2222-4222-8222-222222222222", "name": null, "values": [{"code": "colour", "option_codes": ["red"]}], "price": 100, "compare_at": null, "stock_qty": null, "track_quantity": true, "sku": null, "unit": null, "unit_value": null}';
  v_blue constant jsonb := '{"key": "33333333-3333-4333-8333-333333333333", "name": null, "values": [{"code": "colour", "option_codes": ["blue"]}], "price": 120, "compare_at": null, "stock_qty": null, "track_quantity": true, "sku": null, "unit": null, "unit_value": null}';
begin
  select id into strict v_id from public.products limit 1;

  -- نموذج جديد: صنف واحد
  update public.products set currency = 'SYP', price = 100, unit = 'kg', unit_value = 1, variants = '{}', price_options = '[]',
    options = jsonb_build_array(v_kilo) where id = v_id;

  -- نسخة قديمة تغيّر السعر: يتبعه الصنف وحده، وما لا نعرفه يبقى
  update public.products set price = 110 where id = v_id returning options into v_options;
  assert v_options = jsonb_build_array(v_kilo || '{"price": 110}'), 'سعر نسخة قديمة: ' || v_options::text;
  update public.products set price = 100 where id = v_id;

  -- نسخة قديمة تضيف 500 غ بسعر أرخص
  update public.products set price = 100, unit = 'kg', unit_value = 1, variants = '{}',
    price_options = '[{"price": 60, "unit": "g", "unit_value": 500}]' where id = v_id returning options into v_before;
  assert jsonb_array_length(v_before) = 2 and v_before -> 0 = v_kilo and (v_before -> 1 ->> 'price')::numeric = 60,
    'سعة من نسخة قديمة: ' || v_before::text;

  -- نموذج جديد يعدّل الوصف: يرسل options كما هي، والسعر المشتق منها هو الأدنى
  update public.products set description = 'وصف', options = v_before, price = 60, unit = 'kg', unit_value = 1,
    variants = '{1 كغ,500 غ}', price_options = '[]' where id = v_id returning options into v_options;
  assert v_options = v_before, 'حفظ من نموذج جديد غيّر الأصناف: ' || v_options::text;

  -- وبعده في المعاملة نفسها يعود أثر النسخة القديمة
  update public.products set price = 70 where id = v_id returning options into v_options;
  assert v_options = jsonb_set(v_before, '{1,price}', '70'), 'سعر نسخة قديمة بعد حفظ جديد: ' || v_options::text;

  -- نسخة قديمة كانت مفتوحة قبل الحفظ الجديد ترسل الصف كله كما قرأته: لكل سعة سعرها، ولا سعة مكررة
  update public.products set price = 60, price_options = '[]', options = v_before where id = v_id;
  update public.products set description = 'من نسخة قديمة', price = 100, unit = 'kg', unit_value = 1, variants = '{}',
    price_options = '[{"price": 60, "unit": "g", "unit_value": 500}]' where id = v_id returning options into v_options;
  assert v_options = v_before, 'صف قديم كامل بعد حفظ جديد: ' || v_options::text;

  -- المراجع لم تصل: variants تُكتب بالرموز بدل الأسماء، ولا يصبح الرمز صنفاً
  update public.products set price = 100, unit = null, unit_value = null, variants = '{أحمر,أزرق}', price_options = '[]',
    options = jsonb_build_array(v_red, v_blue) where id = v_id;
  update public.products set description = 'وصف آخر', options = jsonb_build_array(v_red, v_blue), price = 100, variants = '{red,blue}'
    where id = v_id returning options into v_options;
  assert v_options = jsonb_build_array(v_red, v_blue), 'رموز الخيارات أصبحت أصنافاً: ' || v_options::text;

  -- نسخة قديمة تضيف خياراً
  update public.products set variants = '{red,blue,وردي}' where id = v_id returning options into v_options;
  assert jsonb_array_length(v_options) = 3 and v_options -> 2 ->> 'name' = 'وردي', 'خيار من نسخة قديمة: ' || v_options::text;

  -- منتج لم يُحفظ من نموذج جديد بعد يبقى على أعمدته القديمة
  update public.products set options = '[]' where id = v_id;
  update public.products set price = 77 where id = v_id returning options into v_options;
  assert v_options = '[]', 'منتج قديم: ' || v_options::text;
end;
$$;

rollback;
