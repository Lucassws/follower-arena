-- Arena 2.0: vida nas bolinhas (nocaute), eventos aleatórios e multidões de até 1 milhão.
--   * Nova causa de eliminação: 'knockout' (a vida acabou: batidas ou bomba)
--   * Máximo de participantes por partida: 20.000 → 1.000.000 (acima de 3.000 o vídeo começa
--     com "poeira" e as fotos aparecem quando a arena esvazia)

alter table public.match_participants drop constraint if exists match_participants_elimination_cause_check;
alter table public.match_participants
  add constraint match_participants_elimination_cause_check
  check (elimination_cause in ('fell', 'spike', 'knockout'));


-- -----------------------------------------------------------------------------
-- Partidas gigantes (acima de 20.000 participantes, até 1.000.000)
--   Uma linha por participante por dia lotaria o banco (1 milhão de linhas/dia). Então:
--   * a lista congelada e a classificação completa vão para arquivos compactados no
--     Storage (bucket privado "match-data");
--   * o banco guarda só os primeiros colocados (para o painel e o pódio).
-- -----------------------------------------------------------------------------
alter table public.application_settings drop constraint if exists application_settings_max_participants_check;
alter table public.application_settings
  add constraint application_settings_max_participants_check
  check (max_participants between 2 and 1000000);

alter table public.matches
  add column roster_path    text,
  add column standings_path text;

comment on column public.matches.roster_path is 'Partida gigante: lista congelada (Storage match-data, JSON gzip)';
comment on column public.matches.standings_path is 'Partida gigante: classificação completa (Storage match-data, JSON gzip)';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('match-data', 'match-data', false, 524288000, array['application/gzip'])
on conflict (id) do nothing;

-- Congela uma partida gigante: a lista já está no Storage
create function public.start_match_large(p_match_id uuid, p_count integer, p_roster_path text, p_engine_version text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  active integer;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'partida % não encontrada', p_match_id using errcode = 'P0002';
  end if;
  if m.status <> 'scheduled' then
    return m.participant_count; -- já começou (idempotente)
  end if;
  if p_count < 2 or coalesce(p_roster_path, '') = '' then
    raise exception 'lista de participantes inválida' using errcode = 'P0001';
  end if;
  select count(*) into active from public.followers
   where social_account_id = m.social_account_id and status = 'active';
  if p_count > active then
    raise exception 'lista com % participantes, mas só % estão ativos', p_count, active using errcode = 'P0001';
  end if;

  update public.matches
  set status = 'running', participant_count = p_count, engine_version = p_engine_version,
      roster_path = p_roster_path, started_at = now(), error = null
  where id = p_match_id;
  return p_count;
end;
$$;

-- Grava o resultado de uma partida gigante: os primeiros colocados no banco, o resto no Storage.
-- p_top: [{ "follower_id", "slot", "username", "avatar_path", "position", "order", "tick", "cause" }]
create function public.record_match_outcome_large(
  p_match_id uuid,
  p_engine_version text,
  p_ticks integer,
  p_duration_ms integer,
  p_fingerprint bigint,
  p_top jsonb,
  p_standings_path text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  k integer := jsonb_array_length(p_top);
  ok integer;
  job uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'partida % não encontrada', p_match_id using errcode = 'P0002';
  end if;
  if m.status in ('simulated', 'rendering', 'completed') then
    if m.result_fingerprint is distinct from p_fingerprint then
      raise exception 'a partida % já tem outro resultado gravado', p_match_id using errcode = 'P0001';
    end if;
    select id into job from public.render_jobs where match_id = p_match_id;
    return job;
  end if;
  if m.status <> 'running' or m.roster_path is null then
    raise exception 'a partida % não está em andamento como partida gigante', p_match_id using errcode = 'P0001';
  end if;
  if m.engine_version is distinct from p_engine_version then
    raise exception 'versão do motor diferente da usada ao iniciar (% ≠ %)', p_engine_version, m.engine_version
      using errcode = 'P0001';
  end if;

  -- Os primeiros colocados: posições 1..k, seguidores desta arena, sem repetição
  select count(distinct f.id) into ok
  from jsonb_to_recordset(p_top) as s(follower_id uuid, position integer)
  join public.followers f on f.id = s.follower_id and f.social_account_id = m.social_account_id
  where s.position between 1 and k;
  if k < 1 or ok <> k
     or (select count(distinct (e->>'position')) from jsonb_array_elements(p_top) e) <> k
     or (select count(distinct (e->>'slot')) from jsonb_array_elements(p_top) e) <> k then
    raise exception 'classificação inválida para a partida %', p_match_id using errcode = 'P0001';
  end if;

  delete from public.match_participants where match_id = p_match_id;
  insert into public.match_participants
    (match_id, social_account_id, follower_id, slot, username_at_match, avatar_path_at_match,
     final_position, eliminated_order, eliminated_at_ms, elimination_cause)
  select p_match_id, m.social_account_id, s.follower_id, s.slot, s.username, s.avatar_path,
         s.position, s."order",
         case when s.tick is null then null else round(s.tick * 1000.0 / 60)::integer end, s.cause
  from jsonb_to_recordset(p_top)
    as s(follower_id uuid, slot integer, username text, avatar_path text, position integer, "order" integer, tick integer, cause text);

  insert into public.match_results (match_id, social_account_id, position, follower_id, username)
  select p_match_id, m.social_account_id, mp.final_position, mp.follower_id, mp.username_at_match
  from public.match_participants mp
  where mp.match_id = p_match_id and mp.final_position <= 3;

  update public.matches
  set status = 'simulated', simulated_at = now(), ticks = p_ticks, duration_ms = p_duration_ms,
      result_fingerprint = p_fingerprint, standings_path = p_standings_path
  where id = p_match_id;

  insert into public.render_jobs (social_account_id, match_id)
  values (m.social_account_id, p_match_id)
  on conflict (match_id) do nothing;
  select id into job from public.render_jobs where match_id = p_match_id;
  return job;
end;
$$;

revoke execute on function public.start_match_large(uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function public.record_match_outcome_large(uuid, text, integer, integer, bigint, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.start_match_large(uuid, integer, text, text) to service_role;
grant execute on function public.record_match_outcome_large(uuid, text, integer, integer, bigint, jsonb, text) to service_role;