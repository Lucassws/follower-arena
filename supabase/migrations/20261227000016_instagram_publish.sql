-- Postagem automática do vídeo da partida do dia como Reel no Instagram.
--   * application_settings.auto_publish: opção no painel (Configurações → Agendamento)
--   * social_accounts.can_publish: a Meta liberou a permissão de publicar? (vazio = ainda não conferido)
--   * instagram_posts: no máximo UM post por arena e data, mesmo se a partida do dia for rodada de novo
--   * tarefa 'publish_instagram' na fila (novas tentativas e recuperação iguais às das partidas)

alter type public.job_kind add value if not exists 'publish_instagram';

alter table public.application_settings add column auto_publish boolean not null default false;
-- O painel (usuário logado) só altera as colunas liberadas uma a uma
grant update (auto_publish) on public.application_settings to authenticated;

alter table public.social_accounts add column can_publish boolean;

create table public.instagram_posts (
  id                uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts (id) on delete cascade,
  match_date        date not null,
  -- Rodar a partida de novo apaga a anterior: o registro do post fica (é ele que impede postar duas vezes)
  match_id          uuid references public.matches (id) on delete set null,
  status            text not null default 'publishing' check (status in ('publishing', 'published', 'failed')),
  container_id      text,
  media_id          text,
  permalink         text,
  error             text,
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (social_account_id, match_date)
);

create index instagram_posts_match_idx on public.instagram_posts (match_id);

create trigger instagram_posts_updated_at
  before update on public.instagram_posts
  for each row execute function public.set_updated_at();

alter table public.instagram_posts enable row level security;
revoke all on public.instagram_posts from anon, authenticated;
grant select on public.instagram_posts to authenticated;
create policy instagram_posts_admin_select on public.instagram_posts for select to authenticated using (public.is_admin());
