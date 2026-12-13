-- Tema visual do jogo, do ranking público e do painel (Configurações → Jogo → Tema visual).
--   default → tudo com o visual normal
--   theme   → tudo com o tema atual do código (hoje: Natal). Um tema novo substitui o anterior no código.
-- O jogo guarda o tema de cada partida no snapshot: refazer o vídeo depois mantém o visual do dia.

alter table public.application_settings
  add column visual_theme text not null default 'default'
  check (visual_theme in ('default', 'theme'));

-- Opção escolhida, para a página pública do ranking (que não tem login).
create function public.public_arena_theme(p_platform public.platform default 'instagram')
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.visual_theme
  from public.application_settings s
  join public.social_accounts a on a.id = s.social_account_id
  where a.platform = p_platform
$$;

revoke execute on function public.public_arena_theme(public.platform) from public;
grant execute on function public.public_arena_theme(public.platform) to anon, authenticated;
