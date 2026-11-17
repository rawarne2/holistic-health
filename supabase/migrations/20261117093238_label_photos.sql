-- Milestone 1, slice 2: private storage for nutrition label photos.
-- Photos live at labels/<user id>/<food id>.jpg; each user can only touch their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('labels', 'labels', false, 2097152, array['image/jpeg']);

create policy "labels_read_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'labels' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "labels_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'labels' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "labels_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'labels' and (storage.foldername(name))[1] = (select auth.uid())::text);
