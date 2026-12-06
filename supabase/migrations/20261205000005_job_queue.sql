-- =============================================================================
-- Fase 4: fila de tarefas no próprio Postgres (sem Redis)
--   * enqueue_job()   idempotente (mesma chave = mesma tarefa)
--   * claim_job()     um worker pega uma tarefa por vez (FOR UPDATE SKIP LOCKED);
--                     tarefas de um worker que parou de responder voltam para a fila
--   * finish_job()    sucesso, nova tentativa com espera crescente (1, 5, 25 min) ou falha final
--   * worker_status   cada worker avisa que está vivo (o painel mostra online/offline)
--   * request_*()     botões do painel (só admin): rodar partida agora, refazer vídeo
-- =============================================================================

create type public.job_kind as enum ('daily_match', 'manual_match', 'render_video');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'failed', 'cancelled');

create table public.jobs (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  kind              public.job_kind not null,
  status            public.job_status not null default 'queued',
  idempotency_key   text not null unique,
  payload           jsonb not null default '{}'::jsonb,
  match_id          uuid references public.matches (id) on delete set null,
  run_at            timestamptz not null default now(),
  attempts          integer not null default 0 check (attempts >= 0),
  max_attempts      integer not null default 3 check (max_attempts between 1 and 10),
  locked_by         text,
  locked_at         timestamptz,
  heartbeat_at      timestamptz,
  last_error        text,
  requested_by      uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  finished_at       timestamptz
);

create index jobs_ready_idx on public.jobs (run_at, created_at) where status = 'queued';
create index jobs_running_idx on public.jobs (heartbeat_at) where status = 'running';
create index jobs_account_created_idx on public.jobs (social_account_id, created_at desc);

create trigger jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create table public.worker_status (
  worker_id      text primary key,
  hostname       text not null,
  version        text,
  started_at     timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  current_job_id uuid references public.jobs (id) on delete set null,
  activity       text
);

alter table public.jobs enable row level security;
alter table public.worker_status enable row level security;
revoke all on public.jobs, public.worker_status from anon, authenticated;
grant select on public.jobs, public.worker_status to authenticated;
create policy jobs_admin_select on public.jobs for select to authenticated using (public.is_admin());
create policy worker_status_admin_select on public.worker_status for select to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- Funções do worker (service_role)
-- -----------------------------------------------------------------------------
create function public.enqueue_job(
  p_social_account_id uuid,
  p_kind public.job_kind,
  p_idempotency_key text,
  p_payload jsonb default '{}'::jsonb,
  p_run_at timestamptz default now(),
  p_max_attempts integer default 3,
  p_match_id uuid default null,
  p_requested_by uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  job uuid;
begin
  insert into public.jobs (social_account_id, kind, idempotency_key, payload, run_at, max_attempts, match_id, requested_by)
  values (p_social_account_id, p_kind, p_idempotency_key, p_payload, p_run_at, p_max_attempts, p_match_id, p_requested_by)
  on conflict (idempotency_key) do nothing
  returning id into job;
  if job is null then
    select id into job from public.jobs where idempotency_key = p_idempotency_key;
  end if;
  return job;
end;
$$;

create function public.claim_job(p_worker_id text, p_stale_seconds integer default 300)
returns setof public.jobs
language plpgsql
set search_path = ''
as $$
begin
  -- Recuperação: tarefa "rodando" sem sinal de vida (worker caiu, PC desligou) volta para a fila,
  -- ou falha de vez se já gastou todas as tentativas
  update public.jobs
  set status      = case when attempts >= max_attempts then 'failed'::public.job_status else 'queued'::public.job_status end,
      finished_at = case when attempts >= max_attempts then now() else null end,
      locked_by   = null,
      last_error  = 'O worker parou de responder durante a tarefa (desligado ou travado)'
  where status = 'running' and heartbeat_at < now() - make_interval(secs => p_stale_seconds);

  return query
  update public.jobs j
  set status = 'running', attempts = j.attempts + 1, locked_by = p_worker_id,
      locked_at = now(), heartbeat_at = now(), finished_at = null
  where j.id = (
    select q.id from public.jobs q
    where q.status = 'queued' and q.run_at <= now()
    order by q.run_at, q.created_at
    for update skip locked
    limit 1
  )
  returning j.*;
end;
$$;

create function public.heartbeat_job(p_job_id uuid, p_worker_id text)
returns boolean
language sql
set search_path = ''
as $$
  with u as (
    update public.jobs set heartbeat_at = now()
    where id = p_job_id and locked_by = p_worker_id and status = 'running'
    returning 1
  )
  select exists (select 1 from u);
$$;

-- Resultado: status final da tarefa. Falhas voltam para a fila com espera 1, 5, 25 min…
create function public.finish_job(
  p_job_id uuid,
  p_worker_id text,
  p_ok boolean,
  p_error text default null,
  p_match_id uuid default null,
  p_payload jsonb default null
)
returns public.job_status
language plpgsql
set search_path = ''
as $$
declare
  j public.jobs%rowtype;
  next_status public.job_status;
begin
  select * into j from public.jobs where id = p_job_id for update;
  if not found or j.status <> 'running' or j.locked_by is distinct from p_worker_id then
    return null; -- outro worker assumiu (este demorou demais): não mexe
  end if;
  next_status := case
    when p_ok then 'succeeded'
    when j.attempts >= j.max_attempts then 'failed'
    else 'queued'
  end;
  update public.jobs
  set status      = next_status,
      last_error  = case when p_ok then null else left(p_error, 2000) end,
      match_id    = coalesce(p_match_id, match_id),
      payload     = coalesce(p_payload, payload),
      locked_by   = null,
      run_at      = case when next_status = 'queued'
                         then now() + make_interval(mins => (power(5, j.attempts - 1))::integer)
                         else run_at end,
      finished_at = case when next_status = 'queued' then null else now() end
  where id = p_job_id;
  return next_status;
end;
$$;

create function public.worker_heartbeat(
  p_worker_id text,
  p_hostname text,
  p_version text,
  p_job_id uuid default null,
  p_activity text default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.worker_status (worker_id, hostname, version, current_job_id, activity)
  values (p_worker_id, p_hostname, p_version, p_job_id, p_activity)
  on conflict (worker_id) do update
  set last_seen_at = now(), hostname = excluded.hostname, version = excluded.version,
      current_job_id = excluded.current_job_id, activity = excluded.activity;
$$;

revoke execute on function public.enqueue_job(uuid, public.job_kind, text, jsonb, timestamptz, integer, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.claim_job(text, integer) from public, anon, authenticated;
revoke execute on function public.heartbeat_job(uuid, text) from public, anon, authenticated;
revoke execute on function public.finish_job(uuid, text, boolean, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.worker_heartbeat(text, text, text, uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Botões do painel (admin logado). security definer: o admin não escreve direto na fila.
-- -----------------------------------------------------------------------------
create function public.request_match_now(p_social_account_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'apenas administradores' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.jobs
    where social_account_id = p_social_account_id and kind = 'manual_match' and status in ('queued', 'running')
  ) then
    raise exception 'já existe uma partida manual na fila' using errcode = 'P0001';
  end if;
  return public.enqueue_job(
    p_social_account_id, 'manual_match', 'manual:' || gen_random_uuid()::text,
    '{}'::jsonb, now(), 3, null, auth.uid()
  );
end;
$$;

create function public.request_video_retry(p_match_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
begin
  if not public.is_admin() then
    raise exception 'apenas administradores' using errcode = '42501';
  end if;
  select * into m from public.matches where id = p_match_id;
  if not found or m.result_fingerprint is null then
    raise exception 'a partida ainda não foi calculada' using errcode = 'P0001';
  end if;
  if m.status = 'completed' then
    raise exception 'o vídeo desta partida já está pronto' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.jobs where match_id = p_match_id and status in ('queued', 'running')) then
    raise exception 'já existe uma tarefa para esta partida na fila' using errcode = 'P0001';
  end if;
  -- Pedido manual libera novas tentativas
  update public.render_jobs set attempts = 0, status = 'queued', error = null where match_id = p_match_id;
  return public.enqueue_job(
    m.social_account_id, 'render_video', 'render:' || gen_random_uuid()::text,
    '{}'::jsonb, now(), 3, p_match_id, auth.uid()
  );
end;
$$;

revoke execute on function public.request_match_now(uuid) from public, anon;
revoke execute on function public.request_video_retry(uuid) from public, anon;
grant execute on function public.request_match_now(uuid) to authenticated;
grant execute on function public.request_video_retry(uuid) to authenticated;
