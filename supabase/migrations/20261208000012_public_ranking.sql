-- Página pública do ranking (/ranking), sem login.
--
-- Quem não está logado (papel "anon") NÃO lê as tabelas: só estas funções, que devolvem apenas o que
-- pode ser público:
--   * só partidas do dia ("daily") já concluídas, com o vídeo pronto (nada de teste nem de partida em andamento);
--   * posição, @ (como era no dia), foto, como saiu e o tempo;
--   * quem pediu para sair (status "excluded") aparece como participante removido: sem @ e sem foto.
-- Nada de seed, id de seguidor, erros, configurações ou dados do Instagram.

-- Partidas do dia concluídas, da mais nova para a mais antiga (com o campeão de cada uma).
create function public.public_arena_matches(
  p_platform public.platform default 'instagram',
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  match_date        date,
  participant_count integer,
  duration_ms       integer,
  champion          text,
  champion_avatar   text,
  total             bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with ms as (
    select m.id, m.match_date, m.participant_count, m.duration_ms
    from public.matches m
    join public.social_accounts a on a.id = m.social_account_id
    where a.platform = p_platform and a.is_enabled
      and m.kind = 'daily' and m.status = 'completed'
  )
  select ms.match_date, ms.participant_count, ms.duration_ms,
         case when f.status = 'excluded' then null else mp.username_at_match end,
         case when f.status = 'excluded' then null else mp.avatar_path_at_match end,
         count(*) over ()
  from ms
  left join public.match_participants mp on mp.match_id = ms.id and mp.final_position = 1
  left join public.followers f on f.id = mp.follower_id
  order by ms.match_date desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Uma partida pelo dia (null = a mais recente), com as datas da anterior e da próxima para navegar.
create function public.public_arena_match(
  p_platform public.platform default 'instagram',
  p_date date default null
)
returns table (
  match_date        date,
  participant_count integer,
  duration_ms       integer,
  stored_count      bigint,
  prev_date         date,
  next_date         date,
  handle            text,
  keyword           text
)
language sql
stable
security definer
set search_path = ''
as $$
  with ms as (
    select m.id, m.match_date, m.participant_count, m.duration_ms, a.handle, s.entry_keyword
    from public.matches m
    join public.social_accounts a on a.id = m.social_account_id
    left join public.application_settings s on s.social_account_id = a.id
    where a.platform = p_platform and a.is_enabled
      and m.kind = 'daily' and m.status = 'completed'
  ),
  cur as (
    select * from ms
    where p_date is null or ms.match_date = p_date
    order by ms.match_date desc
    limit 1
  )
  select cur.match_date, cur.participant_count, cur.duration_ms,
         (select count(*) from public.match_participants mp where mp.match_id = cur.id),
         (select max(ms.match_date) from ms where ms.match_date < cur.match_date),
         (select min(ms.match_date) from ms where ms.match_date > cur.match_date),
         cur.handle,
         cur.entry_keyword
  from cur
$$;

-- Classificação de uma partida do dia (paginada; busca opcional por @).
create function public.public_arena_ranking(
  p_platform public.platform,
  p_date date,
  p_search text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  final_position    integer,
  username          text,
  avatar_path       text,
  elimination_cause text,
  eliminated_at_ms  integer,
  total             bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with m as (
    select m.id
    from public.matches m
    join public.social_accounts a on a.id = m.social_account_id
    where a.platform = p_platform and a.is_enabled
      and m.kind = 'daily' and m.status = 'completed' and m.match_date = p_date
  ),
  q as (
    select nullif(lower(trim(both from replace(coalesce(p_search, ''), '@', ''))), '') as s
  ),
  rk as (
    select mp.final_position, mp.slot,
           case when f.status = 'excluded' then null else mp.username_at_match end as username,
           case when f.status = 'excluded' then null else mp.avatar_path_at_match end as avatar_path,
           mp.elimination_cause, mp.eliminated_at_ms
    from public.match_participants mp
    join m on m.id = mp.match_id
    left join public.followers f on f.id = mp.follower_id
  )
  select r.final_position, r.username, r.avatar_path, r.elimination_cause, r.eliminated_at_ms, count(*) over ()
  from rk r, q
  where q.s is null
     or (r.username is not null and position(q.s in lower(r.username)) > 0)
  order by r.final_position asc nulls last, r.slot
  limit least(greatest(coalesce(p_limit, 100), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Maiores campeões: quem mais venceu (e mais subiu no pódio) nas partidas do dia.
create function public.public_arena_champions(
  p_platform public.platform default 'instagram',
  p_limit integer default 10
)
returns table (
  username    text,
  avatar_path text,
  wins        bigint,
  podiums     bigint,
  last_win    date
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.username, f.avatar_path,
         count(*) filter (where r.position = 1),
         count(*),
         max(m.match_date) filter (where r.position = 1)
  from public.match_results r
  join public.matches m on m.id = r.match_id
  join public.social_accounts a on a.id = m.social_account_id
  join public.followers f on f.id = r.follower_id
  where a.platform = p_platform and a.is_enabled
    and m.kind = 'daily' and m.status = 'completed'
    and f.status <> 'excluded'
  group by f.id, f.username, f.avatar_path
  having count(*) filter (where r.position = 1) > 0
  order by 3 desc, 4 desc, 5 desc, f.username
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;

revoke execute on function public.public_arena_matches(public.platform, integer, integer) from public;
revoke execute on function public.public_arena_match(public.platform, date) from public;
revoke execute on function public.public_arena_ranking(public.platform, date, text, integer, integer) from public;
revoke execute on function public.public_arena_champions(public.platform, integer) from public;
grant execute on function public.public_arena_matches(public.platform, integer, integer) to anon, authenticated;
grant execute on function public.public_arena_match(public.platform, date) to anon, authenticated;
grant execute on function public.public_arena_ranking(public.platform, date, text, integer, integer) to anon, authenticated;
grant execute on function public.public_arena_champions(public.platform, integer) to anon, authenticated;
