-- =============================================================================
-- Fase 5: integração oficial com o Instagram (API do Instagram com login do Instagram)
--
-- Fluxo:
--   1. A pessoa comenta a palavra-chave → webhook "comments" → ig_register_comment()
--      → o sistema manda uma resposta privada (direct) pedindo para responder.
--   2. A pessoa responde o direct (isso dá o consentimento exigido pela Meta para ler
--      nome, foto e se ela segue o perfil) → webhook "messages" → ig_confirm_entry().
--   3. Seguindo: entra como participante ativo, com foto. Não seguindo: recebe um aviso
--      e pode responder de novo depois de seguir.
--   Responder "SAIR" no direct tira a pessoa da arena (ig_leave), e ela nunca volta sozinha.
--
-- Tudo aqui é só para a service role (rota do webhook e worker). O token de acesso fica
-- numa tabela que nem o painel consegue ler.
-- =============================================================================

-- Inscrições pelo direct (sem comentário) não têm comentário nem post
alter table public.entry_requests alter column comment_id drop not null;
alter table public.entry_requests alter column media_id drop not null;

alter table public.application_settings
  add column entry_not_following_text text not null
    default 'Quase lá! Para entrar na arena você precisa seguir @{perfil}. Siga e depois responda esta mensagem de novo. 😉'
    check (length(entry_not_following_text) between 1 and 900);

grant update (entry_not_following_text) on public.application_settings to authenticated;

-- -----------------------------------------------------------------------------
-- Credenciais (token de acesso). Sem nenhuma política e sem privilégios: só a service role.
-- -----------------------------------------------------------------------------
create table public.instagram_credentials (
  social_account_id uuid primary key references public.social_accounts (id) on delete cascade,
  ig_user_id        text not null,
  username          text not null,
  access_token      text not null,
  scopes            text[] not null default '{}',
  expires_at        timestamptz not null,
  refreshed_at      timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger instagram_credentials_updated_at
  before update on public.instagram_credentials
  for each row execute function public.set_updated_at();

alter table public.instagram_credentials enable row level security;
revoke all on public.instagram_credentials from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Eventos recebidos pelo webhook (caixa de entrada com novas tentativas)
-- -----------------------------------------------------------------------------
create type public.inbound_event_status as enum ('pending', 'processing', 'done', 'failed', 'ignored');

create table public.instagram_events (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  event_key         text not null unique,      -- comment:<id> / message:<mid>: a Meta reenvia eventos
  kind              text not null check (kind in ('comment', 'message')),
  sender_id         text not null,
  payload           jsonb not null,
  status            public.inbound_event_status not null default 'pending',
  attempts          integer not null default 0,
  last_error        text,
  next_attempt_at   timestamptz not null default now(),
  locked_at         timestamptz,
  received_at       timestamptz not null default now(),
  processed_at      timestamptz
);

create index instagram_events_ready_idx on public.instagram_events (next_attempt_at, received_at)
  where status in ('pending', 'processing');
create index instagram_events_account_received_idx on public.instagram_events (social_account_id, received_at desc);

alter table public.instagram_events enable row level security;
revoke all on public.instagram_events from anon, authenticated;
grant select on public.instagram_events to authenticated;
create policy instagram_events_admin_select on public.instagram_events
  for select to authenticated using (public.is_admin());

-- Pega eventos para processar. Com p_ids: só esses (a rota do webhook processa na hora o que
-- acabou de receber); sem p_ids: os atrasados (o worker varre a cada minuto).
-- Eventos "processing" há mais de 2 min (processo caiu no meio) voltam a ser elegíveis.
create function public.ig_claim_events(p_ids uuid[] default null, p_limit integer default 20)
returns setof public.instagram_events
language plpgsql
set search_path = ''
as $$
begin
  return query
  with picked as (
    select e.id
      from public.instagram_events e
     where (p_ids is null or e.id = any (p_ids))
       and (
         (e.status = 'pending' and e.next_attempt_at <= now())
         or (e.status = 'processing' and e.locked_at < now() - interval '2 minutes')
       )
     order by e.received_at
     limit p_limit
     for update skip locked
  )
  update public.instagram_events e
     set status = 'processing', locked_at = now(), attempts = e.attempts + 1
    from picked
   where e.id = picked.id
  returning e.*;
end;
$$;

-- Fim do processamento: ok, ignorado, ou erro (nova tentativa em 1, 5, 25, 60 min; depois falha de vez)
create function public.ig_finish_event(p_id uuid, p_ok boolean, p_error text default null, p_ignored boolean default false)
returns public.inbound_event_status
language plpgsql
set search_path = ''
as $$
declare
  ev public.instagram_events%rowtype;
  next_status public.inbound_event_status;
begin
  select * into ev from public.instagram_events where id = p_id for update;
  if not found then
    return null;
  end if;

  if p_ok then
    next_status := case when p_ignored then 'ignored' else 'done' end;
    update public.instagram_events
       set status = next_status, processed_at = now(), locked_at = null, last_error = null
     where id = p_id;
  elsif ev.attempts >= 5 then
    next_status := 'failed';
    update public.instagram_events
       set status = next_status, processed_at = now(), locked_at = null, last_error = left(p_error, 2000)
     where id = p_id;
  else
    next_status := 'pending';
    update public.instagram_events
       set status = next_status, locked_at = null, last_error = left(p_error, 2000),
           next_attempt_at = now() + (array[1, 5, 25, 60])[ev.attempts] * interval '1 minute'
     where id = p_id;
  end if;
  return next_status;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Comentário com a palavra-chave
--   send_dm        → mandar o direct pedindo para responder
--   already_active → já participa: mandar o texto de confirmado
--   excluded       → pediu para sair (ou foi removido): não responde
--   ignore         → já recebeu um direct nas últimas 24 h (evita spam se comentar várias vezes)
--   duplicate      → comentário já tratado
-- -----------------------------------------------------------------------------
create function public.ig_register_comment(
  p_social_account_id uuid,
  p_comment_id        text,
  p_media_id          text,
  p_user_id           text,
  p_username          text,
  p_text              text
)
returns table (entry_id uuid, action text)
language plpgsql
set search_path = ''
as $$
declare
  existing public.entry_requests%rowtype;
  f        public.followers%rowtype;
  new_id   uuid;
begin
  select * into existing from public.entry_requests
   where social_account_id = p_social_account_id and comment_id = p_comment_id;
  if found then
    -- direct ainda não enviado (ou falhou): tenta de novo
    if existing.status in ('received', 'failed') then
      return query select existing.id, 'send_dm'::text;
    else
      return query select existing.id, 'duplicate'::text;
    end if;
    return;
  end if;

  select * into f from public.followers
   where social_account_id = p_social_account_id and platform_user_id = p_user_id;

  if found and f.status = 'excluded' then
    insert into public.entry_requests (social_account_id, follower_id, platform_user_id, username, comment_id,
                                       media_id, comment_text, status)
    values (p_social_account_id, f.id, p_user_id, p_username, p_comment_id, p_media_id, p_text, 'ignored')
    returning id into new_id;
    return query select new_id, 'excluded'::text;
    return;
  end if;

  if exists (
    select 1 from public.entry_requests r
     where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
       and r.dm_sent_at > now() - interval '24 hours'
  ) then
    insert into public.entry_requests (social_account_id, follower_id, platform_user_id, username, comment_id,
                                       media_id, comment_text, status)
    values (p_social_account_id, f.id, p_user_id, p_username, p_comment_id, p_media_id, p_text, 'ignored')
    returning id into new_id;
    return query select new_id, 'ignore'::text;
    return;
  end if;

  if found and f.status = 'active' then
    insert into public.entry_requests (social_account_id, follower_id, platform_user_id, username, comment_id,
                                       media_id, comment_text, status, confirmed_at)
    values (p_social_account_id, f.id, p_user_id, p_username, p_comment_id, p_media_id, p_text, 'confirmed', now())
    returning id into new_id;
    return query select new_id, 'already_active'::text;
    return;
  end if;

  insert into public.entry_requests (social_account_id, follower_id, platform_user_id, username, comment_id,
                                     media_id, comment_text, status)
  values (p_social_account_id, f.id, p_user_id, p_username, p_comment_id, p_media_id, p_text, 'received')
  returning id into new_id;
  return query select new_id, 'send_dm'::text;
end;
$$;

-- Resultado do envio do direct
create function public.ig_mark_dm(p_entry_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_ok then
    update public.entry_requests
       set status = case when status in ('received', 'failed') then 'dm_sent'::public.entry_request_status else status end,
           dm_sent_at = now(), last_error = null, attempts = attempts + 1
     where id = p_entry_id;
  else
    update public.entry_requests
       set status = case when status = 'received' then 'failed'::public.entry_request_status else status end,
           last_error = left(p_error, 500), attempts = attempts + 1
     where id = p_entry_id;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Mensagem no direct: o que fazer com ela?
--   entry     → há inscrição em aberto ou a mensagem tem a palavra-chave: confirmar
--   active    → já participa e mandou a palavra-chave: só reconfirmar
--   excluded  → pediu para sair: não responde
--   none      → conversa normal: o sistema NÃO responde (o dono do perfil responde)
-- -----------------------------------------------------------------------------
create function public.ig_message_intent(p_social_account_id uuid, p_user_id text, p_has_keyword boolean)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  f_status public.follower_status;
  has_open boolean;
begin
  select status into f_status from public.followers
   where social_account_id = p_social_account_id and platform_user_id = p_user_id;
  if f_status = 'excluded' then
    return 'excluded';
  end if;

  select exists (
    select 1 from public.entry_requests r
     where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
       and r.status in ('received', 'dm_sent', 'not_following', 'failed')
       and r.created_at > now() - interval '30 days'
  ) into has_open;

  if has_open then
    return 'entry';
  elsif p_has_keyword and f_status = 'active' then
    return 'active';
  elsif p_has_keyword then
    return 'entry';
  end if;
  return 'none';
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Confirmação (dados vindos da API oficial depois que a pessoa respondeu o direct)
--   Também usada na reverificação periódica (p_from_recheck = true): aí não mexe em
--   inscrições nem cadastra ninguém novo.
--   Retorna o resultado, o participante e a foto antiga (para apagar do storage).
-- -----------------------------------------------------------------------------
create function public.ig_confirm_entry(
  p_social_account_id uuid,
  p_user_id           text,
  p_username          text,
  p_display_name      text,
  p_follows           boolean,
  p_avatar_path       text default null,
  p_avatar_source_url text default null,
  p_from_recheck      boolean default false
)
returns table (result text, follower_id uuid, old_avatar_path text)
language plpgsql
set search_path = ''
as $$
declare
  f        public.followers%rowtype;
  old_path text;
  had_comment boolean;
  open_count integer;
begin
  select * into f from public.followers
   where social_account_id = p_social_account_id and platform_user_id = p_user_id
   for update;

  if found and f.status = 'excluded' then
    if not p_from_recheck then
      update public.entry_requests r
         set status = 'ignored', follower_id = f.id
       where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
         and r.status in ('received', 'dm_sent', 'not_following', 'failed');
    end if;
    return query select 'excluded'::text, f.id, null::text;
    return;
  end if;

  if not found and p_from_recheck then
    return query select 'unknown'::text, null::uuid, null::text;
    return;
  end if;

  old_path := case when p_avatar_path is not null and f.avatar_path is distinct from p_avatar_path
                   then f.avatar_path end;

  if not found then
    select exists (
      select 1 from public.entry_requests r
       where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
         and r.comment_id is not null
    ) into had_comment;

    insert into public.followers (
      social_account_id, platform_user_id, username, display_name, avatar_source_url, avatar_path,
      avatar_updated_at, status, source, follows_account, follow_checked_at)
    values (
      p_social_account_id, p_user_id, p_username, nullif(p_display_name, ''), p_avatar_source_url, p_avatar_path,
      case when p_avatar_path is not null then now() end,
      case when p_follows then 'active'::public.follower_status else 'pending'::public.follower_status end,
      case when had_comment then 'comment'::public.follower_source else 'direct_message'::public.follower_source end,
      p_follows, now())
    returning * into f;
  else
    update public.followers
       set username          = p_username,
           display_name      = coalesce(nullif(p_display_name, ''), display_name),
           avatar_path       = coalesce(p_avatar_path, avatar_path),
           avatar_source_url = coalesce(p_avatar_source_url, avatar_source_url),
           avatar_updated_at = case when p_avatar_path is not null then now() else avatar_updated_at end,
           follows_account   = p_follows,
           follow_checked_at = now(),
           last_seen_at      = now(),
           status = case
             when p_follows then 'active'::public.follower_status
             when status = 'active' then 'inactive'::public.follower_status
             else status
           end
     where id = f.id
    returning * into f;
  end if;

  if not p_from_recheck then
    select count(*) into open_count from public.entry_requests r
     where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
       and r.status in ('received', 'dm_sent', 'not_following', 'failed');

    if p_follows then
      update public.entry_requests r
         set status = 'confirmed', follower_id = f.id, confirmed_at = now(), last_error = null
       where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
         and r.status in ('received', 'dm_sent', 'not_following', 'failed');
    else
      update public.entry_requests r
         set status = 'not_following', follower_id = f.id, last_error = null
       where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
         and r.status in ('received', 'dm_sent', 'failed');
    end if;

    -- Inscrição só pelo direct (sem comentário): registra para aparecer no painel
    if open_count = 0 then
      insert into public.entry_requests (social_account_id, follower_id, platform_user_id, username, status, confirmed_at)
      values (p_social_account_id, f.id, p_user_id, p_username,
              case when p_follows then 'confirmed'::public.entry_request_status else 'not_following'::public.entry_request_status end,
              case when p_follows then now() end);
    end if;
  end if;

  return query select
    case when p_follows then 'confirmed' else 'not_following' end,
    f.id,
    old_path;
end;
$$;

-- -----------------------------------------------------------------------------
-- "SAIR" no direct: sai da arena e nunca volta automaticamente (LGPD)
-- -----------------------------------------------------------------------------
create function public.ig_leave(p_social_account_id uuid, p_user_id text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  fid uuid;
begin
  update public.followers
     set status = 'excluded', excluded_reason = 'Pediu para sair pelo direct'
   where social_account_id = p_social_account_id and platform_user_id = p_user_id
  returning id into fid;

  update public.entry_requests r
     set status = 'ignored'
   where r.social_account_id = p_social_account_id and r.platform_user_id = p_user_id
     and r.status in ('received', 'dm_sent', 'not_following', 'failed');
  return fid;
end;
$$;

revoke execute on function public.ig_claim_events(uuid[], integer) from public, anon, authenticated;
revoke execute on function public.ig_finish_event(uuid, boolean, text, boolean) from public, anon, authenticated;
revoke execute on function public.ig_register_comment(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.ig_mark_dm(uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.ig_message_intent(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.ig_confirm_entry(uuid, text, text, text, boolean, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.ig_leave(uuid, text) from public, anon, authenticated;
-- -----------------------------------------------------------------------------
-- Apagar os dados de um participante (pedido LGPD), pelo painel (só admin).
--   * nome, foto e textos viram "removido_xxxx" em todo lugar, inclusive no pódio;
--   * o ID do Instagram fica guardado só para a pessoa nunca ser readicionada sozinha;
--   * devolve os caminhos das fotos para o painel apagar do storage.
-- -----------------------------------------------------------------------------
create or replace function public.match_results_immutable()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.erasing_follower', true) = 'on' then
    return new;
  end if;
  raise exception 'resultados de partidas são permanentes e não podem ser alterados'
    using errcode = 'P0001';
end;
$$;

create function public.admin_erase_follower(p_follower_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  f     public.followers%rowtype;
  anon  text;
  paths text[];
begin
  if not public.is_admin() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  select * into f from public.followers where id = p_follower_id for update;
  if not found then
    raise exception 'participante não encontrado' using errcode = 'P0002';
  end if;

  anon := 'removido_' || left(replace(f.id::text, '-', ''), 8);
  select coalesce(array_agg(distinct p), '{}') into paths
    from (
      select f.avatar_path as p
      union
      select mp.avatar_path_at_match from public.match_participants mp where mp.follower_id = f.id
    ) x
   where p is not null;

  perform set_config('app.erasing_follower', 'on', true);
  update public.match_results set username = anon where follower_id = f.id;
  perform set_config('app.erasing_follower', 'off', true);

  update public.match_participants
     set username_at_match = anon, avatar_path_at_match = null
   where follower_id = f.id;
  update public.entry_requests
     set username = anon, comment_text = null
   where social_account_id = f.social_account_id and platform_user_id = f.platform_user_id;
  update public.instagram_events
     set payload = '{}'::jsonb
   where social_account_id = f.social_account_id and sender_id = f.platform_user_id;
  update public.followers
     set username = anon, display_name = null, avatar_path = null, avatar_source_url = null,
         avatar_updated_at = null, status = 'excluded', excluded_reason = 'Dados apagados a pedido'
   where id = f.id;
  update public.follower_events set details = '{}'::jsonb where follower_id = f.id;

  insert into public.automation_logs (social_account_id, source, level, message)
  values (f.social_account_id, 'painel', 'info', 'Dados de um participante apagados a pedido (' || anon || ')');
  return paths;
end;
$$;

revoke execute on function public.admin_erase_follower(uuid) from public, anon;
grant execute on function public.admin_erase_follower(uuid) to authenticated;