-- اختبار 20261227110000_store_images_active_accounts.sql: من يستطيع إضافة صور المتاجر وتعديلها وحذفها.
-- يُنفَّذ في محرر SQL ويقف عند أول خطأ. يعمل على حسابات وصورة ينشئها بنفسه، وينتهي بـ rollback فلا يغيّر شيئاً.
begin;

do $$
declare
  v_case record;
  v_user uuid;
  v_image text;
  v_rows integer;
begin
  -- الحذف المباشر من SQL محجوب في Supabase إلا بهذا الإعداد، وهو لهذه المعاملة وحدها
  perform set_config('storage.allow_delete_query', 'true', true);

  for v_case in
    select * from (values
      ('manager', true, true), ('employee', true, true), ('merchant', true, true),
      ('employee', false, false), (null, null, false)
    ) as c(role, is_active, allowed)
  loop
    v_user := gen_random_uuid();
    v_image := 'test/' || v_user || '.jpg';
    insert into auth.users (id, aud, role, email)
    values (v_user, 'authenticated', 'authenticated', 'test-' || v_user || '@example.invalid');
    if v_case.role is not null then
      insert into public.profiles (id, email, full_name, role, is_active)
      values (v_user, 'test-' || v_user || '@example.invalid', 'test', v_case.role::public.user_role, v_case.is_active);
    end if;
    insert into storage.objects (bucket_id, name) values ('store-images', v_image);

    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    set local role authenticated;

    begin
      insert into storage.objects (bucket_id, name, owner) values ('store-images', 'test/new-' || v_user || '.jpg', v_user);
      assert v_case.allowed, 'أضاف صورة وهو ممنوع: ' || v_case::text;
    exception when insufficient_privilege then
      assert not v_case.allowed, 'مُنع من إضافة صورة: ' || v_case::text;
    end;

    update storage.objects set updated_at = now() where bucket_id = 'store-images' and name = v_image;
    get diagnostics v_rows = row_count;
    assert v_rows = v_case.allowed::int, 'تعديل صورة: ' || v_case::text;

    delete from storage.objects where bucket_id = 'store-images' and name = v_image;
    get diagnostics v_rows = row_count;
    assert v_rows = v_case.allowed::int, 'حذف صورة: ' || v_case::text;

    -- القراءة كما كانت
    select count(*) into v_rows from storage.objects where bucket_id = 'store-images';
    assert v_rows > 0, 'القراءة تغيّرت: ' || v_case::text;

    reset role;
  end loop;
end $$;

rollback;
