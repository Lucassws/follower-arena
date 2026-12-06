-- =============================================================================
-- Fase 3: registro das partidas
--   start_match()          congela a lista de participantes (de uma vez, ou nada)
--   record_match_outcome() grava a classificação, o pódio e cria o job do vídeo
-- Ambas são idempotentes e só o servidor (service_role) pode executá-las.
-- =============================================================================

alter table public.matches
  add column ticks              integer check (ticks >= 0),
  add column result_fingerprint bigint check (result_fingerprint between 0 and 4294967295);

alter table public.match_participants
  add column elimination_cause text check (elimination_cause in ('fell', 'spike'));

alter table public.application_settings
  add column label_threshold integer not null default 250 check (label_threshold between 0 and 5000);

grant update (label_threshold) on public.application_settings to authenticated;

-- -----------------------------------------------------------------------------
-- Congela os participantes da partida.
-- p_participants: [{ "follower_id", "slot", "username", "avatar_path" }] (slots 0..n-1)
-- -----------------------------------------------------------------------------
create function public.start_match(p_match_id uuid, p_participants jsonb, p_engine_version text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  n integer := jsonb_array_length(p_participants);
  valid integer;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'partida % não encontrada', p_match_id using errcode = 'P0002';
  end if;
  if m.status <> 'scheduled' then
    -- Já começou: a lista congelada vale (idempotente)
    return m.participant_count;
  end if;
  if n < 1 then
    raise exception 'partida sem participantes' using errcode = 'P0001';
  end if;

  -- Todos precisam ser participantes ativos desta arena, sem repetição, com slots 0..n-1
  select count(distinct f.id) into valid
  from jsonb_to_recordset(p_participants) as p(follower_id uuid, slot integer)
  join public.followers f
    on f.id = p.follower_id and f.social_account_id = m.social_account_id and f.status = 'active'
  where p.slot between 0 and n - 1;
  if valid <> n then
    raise exception 'lista de participantes inválida (% de % válidos)', valid, n using errcode = 'P0001';
  end if;

  delete from public.match_participants where match_id = p_match_id;
  insert into public.match_participants
    (match_id, social_account_id, follower_id, slot, username_at_match, avatar_path_at_match)
  select p_match_id, m.social_account_id, p.follower_id, p.slot, p.username, p.avatar_path
  from jsonb_to_recordset(p_participants) as p(follower_id uuid, slot integer, username text, avatar_path text);

  update public.matches
  set status = 'running', participant_count = n, engine_version = p_engine_version,
      started_at = now(), error = null
  where id = p_match_id;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- Grava o resultado calculado pelo motor.
-- p_standings: [{ "slot", "position", "order", "tick", "cause" }] (um por participante)
-- -----------------------------------------------------------------------------
create function public.record_match_outcome(
  p_match_id uuid,
  p_engine_version text,
  p_ticks integer,
  p_duration_ms integer,
  p_fingerprint bigint,
  p_standings jsonb
)
returns uuid  -- id do render job
language plpgsql
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  n integer := jsonb_array_length(p_standings);
  ok integer;
  job uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'partida % não encontrada', p_match_id using errcode = 'P0002';
  end if;

  if m.status in ('simulated', 'rendering', 'completed') then
    -- Já gravado: só aceita o MESMO resultado (repetição segura)
    if m.result_fingerprint is distinct from p_fingerprint then
      raise exception 'a partida % já tem outro resultado gravado', p_match_id using errcode = 'P0001';
    end if;
    select id into job from public.render_jobs where match_id = p_match_id;
    return job;
  end if;
  if m.status <> 'running' then
    raise exception 'a partida % não está em andamento (status %)', p_match_id, m.status using errcode = 'P0001';
  end if;
  if m.engine_version is distinct from p_engine_version then
    raise exception 'versão do motor diferente da usada ao iniciar (% ≠ %)', p_engine_version, m.engine_version
      using errcode = 'P0001';
  end if;

  -- Uma linha por participante, posições 1..n sem repetição
  select count(*) into ok
  from (
    select distinct s.slot, s.position
    from jsonb_to_recordset(p_standings) as s(slot integer, position integer)
    join public.match_participants mp on mp.match_id = p_match_id and mp.slot = s.slot
    where s.position between 1 and m.participant_count
  ) v;
  if n <> m.participant_count or ok <> n
     or (select count(distinct (e->>'position')) from jsonb_array_elements(p_standings) e) <> n
     or (select count(distinct (e->>'slot')) from jsonb_array_elements(p_standings) e) <> n then
    raise exception 'classificação inválida para a partida %', p_match_id using errcode = 'P0001';
  end if;

  update public.match_participants mp
  set final_position   = s.position,
      eliminated_order = s."order",
      eliminated_at_ms = case when s.tick is null then null else round(s.tick * 1000.0 / 60)::integer end,
      elimination_cause = s.cause
  from jsonb_to_recordset(p_standings) as s(slot integer, position integer, "order" integer, tick integer, cause text)
  where mp.match_id = p_match_id and mp.slot = s.slot;

  insert into public.match_results (match_id, social_account_id, position, follower_id, username)
  select p_match_id, m.social_account_id, mp.final_position, mp.follower_id, mp.username_at_match
  from public.match_participants mp
  where mp.match_id = p_match_id and mp.final_position <= 3;

  update public.matches
  set status = 'simulated', simulated_at = now(), ticks = p_ticks,
      duration_ms = p_duration_ms, result_fingerprint = p_fingerprint
  where id = p_match_id;

  insert into public.render_jobs (social_account_id, match_id)
  values (m.social_account_id, p_match_id)
  on conflict (match_id) do nothing;
  select id into job from public.render_jobs where match_id = p_match_id;
  return job;
end;
$$;

revoke execute on function public.start_match(uuid, jsonb, text) from public, anon, authenticated;
revoke execute on function public.record_match_outcome(uuid, text, integer, integer, bigint, jsonb)
  from public, anon, authenticated;
