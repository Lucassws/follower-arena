-- =============================================================================
-- Follower Arena — schema inicial
--
-- Princípios:
--   * Cada rede (social_account) é uma arena isolada. Toda tabela filha carrega
--     social_account_id e usa FKs compostas (social_account_id, id), então é
--     impossível, por exemplo, colocar um seguidor do Instagram numa partida do TikTok.
--   * A chave de um participante é o ID da rede (platform_user_id), nunca o username.
--   * Resultados de partidas são imutáveis; a seed de uma partida não muda depois de iniciada.
--   * O painel lê com a sessão do admin (RLS). Workers e scripts usam a service role.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.platform as enum ('instagram', 'tiktok');

-- pending  = inscrito, aguardando confirmação (ex.: comentou, ainda não respondeu o direct)
-- active   = participa das próximas partidas
-- inactive = deixou de seguir / inscrição expirou
-- excluded = removido manualmente (ex.: pediu para sair — LGPD). Nunca é reativado automaticamente.
create type public.follower_status as enum ('pending', 'active', 'inactive', 'excluded');

create type public.follower_source as enum ('comment', 'direct_message', 'export_import', 'seed');

create type public.follower_event_type as enum (
  'joined', 'confirmed', 'left', 'rejoined', 'excluded', 'profile_updated'
);

create type public.entry_request_status as enum (
  'received', 'dm_sent', 'confirmed', 'not_following', 'expired', 'failed', 'ignored'
);

create type public.match_kind as enum ('daily', 'manual');

create type public.match_status as enum (
  'scheduled', 'running', 'simulated', 'rendering', 'completed', 'failed'
);

create type public.run_status as enum ('running', 'succeeded', 'partial', 'failed');

create type public.render_status as enum ('queued', 'rendering', 'uploading', 'completed', 'failed');

create type public.log_level as enum ('debug', 'info', 'warn', 'error');

-- -----------------------------------------------------------------------------
-- Funções utilitárias
-- -----------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Administradores do painel
-- -----------------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- Contas sociais (uma arena por rede)
-- -----------------------------------------------------------------------------
create table public.social_accounts (
  id                  uuid primary key default gen_random_uuid(),
  platform            public.platform not null unique,
  handle              text not null,
  display_name        text,
  external_account_id text,
  is_enabled          boolean not null default true,
  connection_status   text not null default 'not_connected'
                      check (connection_status in ('not_connected', 'connected', 'expired', 'error')),
  token_expires_at    timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger social_accounts_updated_at
  before update on public.social_accounts
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Seguidores / participantes
-- -----------------------------------------------------------------------------
create table public.followers (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  platform_user_id  text not null check (length(platform_user_id) > 0),
  username          text not null check (length(username) > 0),
  display_name      text,
  avatar_source_url text,
  avatar_path       text,        -- miniatura otimizada no bucket "avatars"
  avatar_updated_at timestamptz,
  status            public.follower_status not null default 'pending',
  source            public.follower_source not null,
  follows_account   boolean,     -- null = ainda não verificado
  follow_checked_at timestamptz,
  first_seen_at     timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  excluded_reason   text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint followers_account_platform_user_key unique (social_account_id, platform_user_id),
  constraint followers_account_id_key unique (social_account_id, id)
);

create index followers_account_status_idx on public.followers (social_account_id, status);
create index followers_account_username_idx on public.followers (social_account_id, lower(username) text_pattern_ops);
create index followers_account_first_seen_idx on public.followers (social_account_id, first_seen_at desc);

-- Histórico de entradas e saídas (alimentado por trigger)
create table public.follower_events (
  id                bigint generated always as identity primary key,
  social_account_id uuid not null,
  follower_id       uuid not null,
  event_type        public.follower_event_type not null,
  details           jsonb not null default '{}'::jsonb,
  occurred_at       timestamptz not null default now(),
  foreign key (social_account_id, follower_id)
    references public.followers (social_account_id, id) on delete cascade
);

create index follower_events_account_time_idx on public.follower_events (social_account_id, occurred_at desc);
create index follower_events_follower_time_idx on public.follower_events (follower_id, occurred_at desc);

-- Mantém status_changed_at coerente e registra eventos automaticamente.
create function public.followers_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if new.status is distinct from old.status
       and new.status_changed_at is not distinct from old.status_changed_at then
      new.status_changed_at := now();
    end if;
    if new.status is distinct from 'excluded' then
      new.excluded_reason := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger followers_before_write
  before insert or update on public.followers
  for each row execute function public.followers_before_write();

create function public.followers_record_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type public.follower_event_type;
begin
  if tg_op = 'INSERT' then
    insert into public.follower_events (social_account_id, follower_id, event_type, details, occurred_at)
    values (new.social_account_id, new.id, 'joined',
            jsonb_build_object('status', new.status, 'source', new.source, 'username', new.username),
            new.first_seen_at);
    return new;
  end if;

  if new.status is distinct from old.status then
    v_type := case
      when new.status = 'excluded' then 'excluded'
      when new.status = 'inactive' then 'left'
      when new.status = 'active' and old.status = 'pending' then 'confirmed'
      when new.status = 'active' then 'rejoined'
      else null
    end;
    if v_type is not null then
      insert into public.follower_events (social_account_id, follower_id, event_type, details, occurred_at)
      values (new.social_account_id, new.id, v_type,
              jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.excluded_reason),
              new.status_changed_at);
    end if;
  end if;

  if new.username is distinct from old.username then
    insert into public.follower_events (social_account_id, follower_id, event_type, details, occurred_at)
    values (new.social_account_id, new.id, 'profile_updated',
            jsonb_build_object('old_username', old.username, 'new_username', new.username),
            now());
  end if;

  return new;
end;
$$;

create trigger followers_record_event
  after insert or update on public.followers
  for each row execute function public.followers_record_event();

-- -----------------------------------------------------------------------------
-- Execuções de sincronização
-- -----------------------------------------------------------------------------
create table public.sync_runs (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  kind              text not null
                    check (kind in ('comments_poll', 'follow_recheck', 'export_import', 'seed')),
  trigger           text not null default 'schedule' check (trigger in ('schedule', 'manual')),
  status            public.run_status not null default 'running',
  idempotency_key   text unique,
  stats             jsonb not null default '{}'::jsonb,
  error             text,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  constraint sync_runs_finished_check check (status = 'running' or finished_at is not null)
);

create index sync_runs_account_started_idx on public.sync_runs (social_account_id, started_at desc);

-- -----------------------------------------------------------------------------
-- Snapshots (capturas completas de lista de seguidores, ex.: arquivo exportado)
-- -----------------------------------------------------------------------------
create table public.follower_snapshots (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  sync_run_id       uuid references public.sync_runs (id) on delete set null,
  source            public.follower_source not null,
  is_complete       boolean not null default false,
  captured_at       timestamptz not null default now(),
  item_count        integer not null default 0,
  joined_count      integer,
  reactivated_count integer,
  left_count        integer,
  unchanged_count   integer,
  applied_at        timestamptz,
  created_at        timestamptz not null default now(),
  constraint follower_snapshots_account_id_key unique (social_account_id, id)
);

create index follower_snapshots_account_captured_idx
  on public.follower_snapshots (social_account_id, captured_at desc);

create table public.follower_snapshot_items (
  snapshot_id       uuid not null,
  social_account_id uuid not null,
  platform_user_id  text not null check (length(platform_user_id) > 0),
  username          text not null check (length(username) > 0),
  display_name      text,
  avatar_source_url text,
  primary key (snapshot_id, platform_user_id),
  foreign key (social_account_id, snapshot_id)
    references public.follower_snapshots (social_account_id, id) on delete cascade
);

-- Aplica um snapshot de forma atômica:
--   * novos → cadastrados como ativos
--   * presentes que estavam inativos/pendentes → reativados
--   * ativos ausentes → desativados (SOMENTE se o snapshot for completo)
--   * excluídos nunca voltam automaticamente
--   * trava de segurança: se a captura removeria mais que p_max_removal_ratio dos ativos,
--     nada é aplicado (provável captura quebrada)
create function public.apply_follower_snapshot(
  p_snapshot_id       uuid,
  p_max_removal_ratio numeric default 0.5
)
returns table (joined integer, reactivated integer, left_count integer, unchanged integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap        public.follower_snapshots%rowtype;
  v_active      integer;
  v_to_remove   integer := 0;
  v_joined      integer := 0;
  v_reactivated integer := 0;
  v_left        integer := 0;
  v_unchanged   integer := 0;
begin
  select * into v_snap from public.follower_snapshots where id = p_snapshot_id for update;
  if not found then
    raise exception 'snapshot % não encontrado', p_snapshot_id using errcode = 'P0002';
  end if;
  if v_snap.applied_at is not null then
    raise exception 'snapshot % já foi aplicado', p_snapshot_id using errcode = 'P0001';
  end if;

  -- Trava contra capturas quebradas
  if v_snap.is_complete then
    select count(*) into v_active
      from public.followers f
     where f.social_account_id = v_snap.social_account_id and f.status = 'active';

    select count(*) into v_to_remove
      from public.followers f
     where f.social_account_id = v_snap.social_account_id
       and f.status = 'active'
       and not exists (
         select 1 from public.follower_snapshot_items i
          where i.snapshot_id = p_snapshot_id and i.platform_user_id = f.platform_user_id);

    if v_active > 0 and v_to_remove::numeric / v_active > p_max_removal_ratio then
      raise exception 'snapshot % removeria % de % ativos (limite %); nada foi aplicado',
        p_snapshot_id, v_to_remove, v_active, p_max_removal_ratio
        using errcode = 'P0001';
    end if;

    with gone as (
      update public.followers f
         set status = 'inactive', status_changed_at = v_snap.captured_at
       where f.social_account_id = v_snap.social_account_id
         and f.status = 'active'
         and not exists (
           select 1 from public.follower_snapshot_items i
            where i.snapshot_id = p_snapshot_id and i.platform_user_id = f.platform_user_id)
      returning 1)
    select count(*) into v_left from gone;
  end if;

  -- Já ativos: atualiza dados de perfil e last_seen
  with seen as (
    update public.followers f
       set last_seen_at = v_snap.captured_at,
           username     = i.username,
           display_name = coalesce(i.display_name, f.display_name)
      from public.follower_snapshot_items i
     where i.snapshot_id = p_snapshot_id
       and f.social_account_id = v_snap.social_account_id
       and f.platform_user_id = i.platform_user_id
       and f.status = 'active'
    returning 1)
  select count(*) into v_unchanged from seen;

  -- Inativos ou pendentes que apareceram: reativa
  with back as (
    update public.followers f
       set status            = 'active',
           status_changed_at = v_snap.captured_at,
           last_seen_at      = v_snap.captured_at,
           username          = i.username,
           display_name      = coalesce(i.display_name, f.display_name)
      from public.follower_snapshot_items i
     where i.snapshot_id = p_snapshot_id
       and f.social_account_id = v_snap.social_account_id
       and f.platform_user_id = i.platform_user_id
       and f.status in ('inactive', 'pending')
    returning 1)
  select count(*) into v_reactivated from back;

  -- Novos
  with ins as (
    insert into public.followers (
      social_account_id, platform_user_id, username, display_name, avatar_source_url,
      status, source, first_seen_at, last_seen_at, status_changed_at)
    select v_snap.social_account_id, i.platform_user_id, i.username, i.display_name, i.avatar_source_url,
           'active', v_snap.source, v_snap.captured_at, v_snap.captured_at, v_snap.captured_at
      from public.follower_snapshot_items i
     where i.snapshot_id = p_snapshot_id
    on conflict (social_account_id, platform_user_id) do nothing
    returning 1)
  select count(*) into v_joined from ins;

  update public.follower_snapshots
     set applied_at        = now(),
         joined_count      = v_joined,
         reactivated_count = v_reactivated,
         left_count        = v_left,
         unchanged_count   = v_unchanged,
         item_count        = (select count(*) from public.follower_snapshot_items where snapshot_id = p_snapshot_id)
   where id = p_snapshot_id;

  return query select v_joined, v_reactivated, v_left, v_unchanged;
end;
$$;

-- -----------------------------------------------------------------------------
-- Inscrições (Instagram: comentário → direct → confirmação)
-- -----------------------------------------------------------------------------
create table public.entry_requests (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  follower_id       uuid,
  platform_user_id  text not null,
  username          text not null,
  comment_id        text not null,
  media_id          text not null,
  comment_text      text,
  status            public.entry_request_status not null default 'received',
  attempts          integer not null default 0,
  last_error        text,
  dm_sent_at        timestamptz,
  confirmed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint entry_requests_comment_key unique (social_account_id, comment_id),
  foreign key (social_account_id, follower_id)
    references public.followers (social_account_id, id) on delete set null (follower_id)
);

create index entry_requests_account_status_idx on public.entry_requests (social_account_id, status, created_at desc);
create index entry_requests_platform_user_idx on public.entry_requests (social_account_id, platform_user_id);

create trigger entry_requests_updated_at
  before update on public.entry_requests
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Partidas
-- -----------------------------------------------------------------------------
create table public.matches (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  kind              public.match_kind not null default 'daily',
  match_date        date not null,
  seed              bigint not null check (seed between 0 and 4294967295),
  status            public.match_status not null default 'scheduled',
  participant_count integer not null default 0,
  engine_version    text,
  settings_snapshot jsonb not null default '{}'::jsonb,
  duration_ms       integer,
  error             text,
  started_at        timestamptz,
  simulated_at      timestamptz,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint matches_account_id_key unique (social_account_id, id)
);

-- Uma única partida diária por rede e data
create unique index matches_one_daily_per_date_idx
  on public.matches (social_account_id, match_date) where kind = 'daily';
create index matches_account_date_idx on public.matches (social_account_id, match_date desc, created_at desc);

-- A seed e a data não mudam depois que a partida começa; partida concluída não volta atrás.
create function public.matches_guard()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if old.status <> 'scheduled' and (new.seed <> old.seed or new.match_date <> old.match_date) then
    raise exception 'a seed/data da partida % não pode mudar depois de iniciada', old.id
      using errcode = 'P0001';
  end if;
  if old.status = 'completed' and new.status <> 'completed' then
    raise exception 'a partida % já foi concluída', old.id using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger matches_guard
  before update on public.matches
  for each row execute function public.matches_guard();

create table public.match_participants (
  match_id             uuid not null,
  social_account_id    uuid not null,
  follower_id          uuid not null,
  slot                 integer not null check (slot >= 0),
  username_at_match    text not null,
  avatar_path_at_match text,
  eliminated_order     integer check (eliminated_order >= 1),
  eliminated_at_ms     integer check (eliminated_at_ms >= 0),
  final_position       integer check (final_position >= 1),
  primary key (match_id, follower_id),
  constraint match_participants_slot_key unique (match_id, slot),
  constraint match_participants_position_key unique (match_id, final_position),
  foreign key (social_account_id, match_id)
    references public.matches (social_account_id, id) on delete cascade,
  foreign key (social_account_id, follower_id)
    references public.followers (social_account_id, id) on delete cascade
);

create index match_participants_follower_idx on public.match_participants (follower_id);

create table public.match_results (
  match_id          uuid not null,
  social_account_id uuid not null,
  position          smallint not null check (position between 1 and 3),
  follower_id       uuid not null,
  username          text not null,
  recorded_at       timestamptz not null default now(),
  primary key (match_id, position),
  constraint match_results_follower_key unique (match_id, follower_id),
  foreign key (social_account_id, match_id)
    references public.matches (social_account_id, id) on delete cascade,
  foreign key (social_account_id, follower_id)
    references public.followers (social_account_id, id)
);

create index match_results_follower_idx on public.match_results (follower_id);

-- Vencedores são permanentes
create function public.match_results_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'resultados de partidas são permanentes e não podem ser alterados'
    using errcode = 'P0001';
end;
$$;

create trigger match_results_no_update
  before update on public.match_results
  for each row execute function public.match_results_immutable();

-- -----------------------------------------------------------------------------
-- Renderização de vídeos (um job por partida; novas tentativas reutilizam o mesmo job)
-- -----------------------------------------------------------------------------
create table public.render_jobs (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null,
  match_id          uuid not null,
  status            public.render_status not null default 'queued',
  attempts          integer not null default 0,
  max_attempts      integer not null default 3,
  width             integer not null default 1080,
  height            integer not null default 1920,
  video_path        text,
  video_bytes       bigint,
  duration_ms       integer,
  error             text,
  started_at        timestamptz,
  finished_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint render_jobs_match_key unique (match_id),
  constraint render_jobs_completed_has_video check (status <> 'completed' or video_path is not null),
  foreign key (social_account_id, match_id)
    references public.matches (social_account_id, id) on delete cascade
);

create index render_jobs_account_created_idx on public.render_jobs (social_account_id, created_at desc);

create trigger render_jobs_updated_at
  before update on public.render_jobs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Configurações por arena
-- -----------------------------------------------------------------------------
create table public.application_settings (
  social_account_id      uuid primary key references public.social_accounts (id) on delete cascade,
  automation_enabled     boolean not null default false,
  match_time             time not null default '20:00',
  timezone               text not null default 'America/Sao_Paulo',
  max_participants       integer not null default 5000 check (max_participants between 2 and 20000),
  game_speed             numeric(3, 2) not null default 1.00 check (game_speed between 0.25 and 3.00),
  obstacle_count         integer not null default 6 check (obstacle_count between 0 and 30),
  sound_enabled          boolean not null default true,
  sound_volume           integer not null default 70 check (sound_volume between 0 and 100),
  video_duration_seconds integer not null default 60 check (video_duration_seconds between 15 and 180),
  entry_keyword          text not null default 'ARENA' check (length(entry_keyword) between 1 and 30),
  intro_text             text not null default 'HOJE: {participantes} SEGUIDORES NA ARENA!',
  champion_text          text not null default 'PARABÉNS AO CAMPEÃO!',
  outro_text             text not null default 'Quer participar da próxima batalha? Comente {palavra} no nosso último post!',
  entry_dm_text          text not null default 'Você está quase na arena! 🎯 Responda esta mensagem para entrar com sua foto.',
  entry_confirmed_text   text not null default 'Pronto! Você está confirmado na próxima batalha às {horario}. Boa sorte! 🏆',
  updated_at             timestamptz not null default now(),
  updated_by             uuid
);

create trigger application_settings_updated_at
  before update on public.application_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Logs das automações
-- -----------------------------------------------------------------------------
create table public.automation_logs (
  id                bigint generated always as identity primary key,
  social_account_id uuid references public.social_accounts (id) on delete cascade,
  source            text not null,
  level             public.log_level not null default 'info',
  message           text not null,
  context           jsonb not null default '{}'::jsonb,
  sync_run_id       uuid references public.sync_runs (id) on delete set null,
  match_id          uuid references public.matches (id) on delete set null,
  created_at        timestamptz not null default now()
);

create index automation_logs_created_idx on public.automation_logs (created_at desc);
create index automation_logs_account_created_idx on public.automation_logs (social_account_id, created_at desc);
create index automation_logs_errors_idx on public.automation_logs (created_at desc) where level = 'error';

-- -----------------------------------------------------------------------------
-- Segurança: RLS + privilégios mínimos
--   * anon: nada
--   * authenticated: leitura se for admin; escrita só em colunas específicas
--   * service_role: acesso total (ignora RLS), usado apenas no servidor
-- -----------------------------------------------------------------------------
alter table public.admin_users             enable row level security;
alter table public.social_accounts         enable row level security;
alter table public.followers               enable row level security;
alter table public.follower_events         enable row level security;
alter table public.sync_runs               enable row level security;
alter table public.follower_snapshots      enable row level security;
alter table public.follower_snapshot_items enable row level security;
alter table public.entry_requests          enable row level security;
alter table public.matches                 enable row level security;
alter table public.match_participants      enable row level security;
alter table public.match_results           enable row level security;
alter table public.render_jobs             enable row level security;
alter table public.application_settings    enable row level security;
alter table public.automation_logs         enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on function public.apply_follower_snapshot(uuid, numeric) from public, anon, authenticated;

grant select on all tables in schema public to authenticated;
grant update (automation_enabled, match_time, timezone, max_participants, game_speed, obstacle_count,
              sound_enabled, sound_volume, video_duration_seconds, entry_keyword, intro_text,
              champion_text, outro_text, entry_dm_text, entry_confirmed_text, updated_by)
  on public.application_settings to authenticated;
grant update (status, excluded_reason) on public.followers to authenticated;
grant execute on function public.is_admin() to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'admin_users', 'social_accounts', 'followers', 'follower_events', 'sync_runs',
    'follower_snapshots', 'follower_snapshot_items', 'entry_requests', 'matches',
    'match_participants', 'match_results', 'render_jobs', 'application_settings', 'automation_logs'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_admin())',
      t || '_admin_select', t);
  end loop;
end;
$$;

create policy application_settings_admin_update on public.application_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admin pode excluir (LGPD) ou reativar um participante manualmente
create policy followers_admin_update on public.followers
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Dados iniciais: arena do Instagram (TikTok será adicionado depois)
-- -----------------------------------------------------------------------------
with acc as (
  insert into public.social_accounts (platform, handle, display_name)
  values ('instagram', 'seu_perfil', 'Follower Arena Instagram')
  returning id
)
insert into public.application_settings (social_account_id)
select id from acc;
