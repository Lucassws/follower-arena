-- Entradas e saídas por dia (no fuso da arena). security invoker: respeita o RLS de quem chama.
create function public.arena_daily_activity(
  p_social_account_id uuid,
  p_days              integer default 30,
  p_timezone          text default 'America/Sao_Paulo'
)
returns table (day date, joined integer, left_count integer)
language sql
stable
security invoker
set search_path = public
as $$
  with days as (
    select generate_series(
      (now() at time zone p_timezone)::date - (p_days - 1),
      (now() at time zone p_timezone)::date,
      interval '1 day'
    )::date as day
  ),
  ev as (
    select (e.occurred_at at time zone p_timezone)::date as day, e.event_type
      from public.follower_events e
     where e.social_account_id = p_social_account_id
       and e.occurred_at >= ((now() at time zone p_timezone)::date - (p_days - 1)) at time zone p_timezone
  )
  select d.day,
         count(*) filter (where ev.event_type in ('joined', 'rejoined', 'confirmed'))::integer,
         count(*) filter (where ev.event_type in ('left', 'excluded'))::integer
    from days d
    left join ev on ev.day = d.day
   group by d.day
   order by d.day;
$$;

-- Contagem de participantes por status (evita trazer milhares de linhas para contar).
create function public.arena_status_counts(p_social_account_id uuid)
returns table (status public.follower_status, total integer)
language sql
stable
security invoker
set search_path = public
as $$
  select f.status, count(*)::integer
    from public.followers f
   where f.social_account_id = p_social_account_id
   group by f.status;
$$;

grant execute on function public.arena_daily_activity(uuid, integer, text) to authenticated;
grant execute on function public.arena_status_counts(uuid) to authenticated;
