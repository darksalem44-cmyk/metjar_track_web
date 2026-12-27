-- صور المتاجر والمنتجات: الإضافة والتعديل والحذف للحسابات الفعّالة وحدها.
-- سياسات storage.objects القديمة تكتفي بتسجيل الدخول، والتسجيل في Supabase مفتوح، فكان أي حساب غريب بلا ملف
-- في profiles يستطيع تغيير صور الجميع أو حذفها. السياسات هنا restrictive كمثيلاتها على stores وproducts:
-- تُضاف إلى القديمة ولا تستبدلها، ولا تمس القراءة ولا أي ملف محفوظ. دوال الخادم (service_role) لا تتأثر.
create policy "inactive_users_cannot_add_store_images" on storage.objects
  as restrictive for insert to authenticated
  with check (
    bucket_id <> 'store-images'
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active = true)
  );

create policy "inactive_users_cannot_change_store_images" on storage.objects
  as restrictive for update to authenticated
  using (
    bucket_id <> 'store-images'
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active = true)
  )
  with check (
    bucket_id <> 'store-images'
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active = true)
  );

create policy "inactive_users_cannot_delete_store_images" on storage.objects
  as restrictive for delete to authenticated
  using (
    bucket_id <> 'store-images'
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active = true)
  );
