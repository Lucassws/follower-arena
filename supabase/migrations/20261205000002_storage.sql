-- Buckets do Supabase Storage
--   avatars: miniaturas otimizadas das fotos (públicas; as fotos já aparecem nos vídeos publicados)
--   videos:  vídeos renderizados (privados; o painel gera URLs assinadas no servidor)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 524288, array['image/webp', 'image/png', 'image/jpeg']),
  ('videos', 'videos', false, 524288000, array['video/mp4'])
on conflict (id) do nothing;

-- Admins do painel podem gerar URLs assinadas dos vídeos. Upload/remoção: só a service role (workers).
create policy videos_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'videos' and public.is_admin());
