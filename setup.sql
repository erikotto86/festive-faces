-- Festive Faces: run once in the Supabase dashboard (SQL Editor).
-- Makes a public bucket guests can add pictures to and the gallery can list.
-- Nobody can change or delete pictures from the page; do that in the dashboard.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('festive-faces', 'festive-faces', true, 2097152, array['image/jpeg', 'application/json'])
on conflict (id) do nothing;

create policy "festive faces: anyone can view"
  on storage.objects for select to anon
  using (bucket_id = 'festive-faces');

create policy "festive faces: anyone can add"
  on storage.objects for insert to anon
  with check (bucket_id = 'festive-faces');
