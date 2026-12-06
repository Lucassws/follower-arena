-- Apagar os dados de TESTE (participantes fictícios) junto com as partidas de teste.
--
-- O pódio é permanente: o banco não deixa apagar um participante que está num pódio. Por isso
-- "npm run db:seed:reset" falhava depois de rodar uma partida de teste. Esta função apaga primeiro
-- as partidas que tiveram algum participante fictício (participantes, pódio, vídeo e tarefas
-- caem junto) e depois os dados fictícios. Partidas só com participantes reais nunca são tocadas.
--
-- Só o servidor (service_role) pode executar. Devolve os caminhos dos vídeos para apagar do Storage.

create function public.reset_seed_data(p_social_account_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_matches uuid[];
  v_videos  text[];
begin
  select coalesce(array_agg(distinct mp.match_id), '{}')
    into v_matches
    from match_participants mp
    join followers f on f.social_account_id = mp.social_account_id and f.id = mp.follower_id
   where mp.social_account_id = p_social_account_id
     and f.source = 'seed';

  select coalesce(array_agg(video_path), '{}')
    into v_videos
    from render_jobs
   where match_id = any (v_matches) and video_path is not null;

  delete from jobs where match_id = any (v_matches);
  delete from matches where social_account_id = p_social_account_id and id = any (v_matches);

  delete from entry_requests where social_account_id = p_social_account_id and platform_user_id like 'seed\_%';
  delete from followers where social_account_id = p_social_account_id and source = 'seed';
  delete from follower_snapshots where social_account_id = p_social_account_id and source = 'seed';
  delete from sync_runs where social_account_id = p_social_account_id and kind = 'seed';
  delete from automation_logs where social_account_id = p_social_account_id and source = 'seed';

  return v_videos;
end;
$$;

revoke all on function public.reset_seed_data(uuid) from public, anon, authenticated;
grant execute on function public.reset_seed_data(uuid) to service_role;
