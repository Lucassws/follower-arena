-- Acessos à página pública do ranking (/ranking), para as métricas do painel.
--
-- Privacidade: não usamos cookie e não guardamos IP. O servidor do painel transforma IP + navegador +
-- data num código embaralhado (hash) que muda todo dia: dá para contar visitantes únicos do dia, mas
-- não dá para seguir uma pessoa de um dia para o outro nem descobrir quem ela é.
--
-- Quem grava é só o servidor do painel (service_role), pela função track_page_view.
-- Quem lê é só o administrador, pelas funções de resumo (ranking_view_daily / ranking_view_breakdown).

create table public.page_views (
  id         bigint generated always as identity primary key,
  viewed_at  timestamptz not null default now(),
  page       text not null check (page in ('ranking', 'day', 'history')),
  path       text not null check (length(path) <= 100),
  visitor    text not null check (length(visitor) between 8 and 64),
  entry      boolean not null default false,  -- primeira página da visita (chegou de fora)
  source     text check (length(source) <= 60), -- de onde veio, só na entrada: instagram, direto, google...
  device     text not null default 'mobile' check (device in ('mobile', 'desktop')),
  searched   boolean not null default false   -- procurou um @ nesta página
);

create index page_views_time_idx on public.page_views (viewed_at desc);

alter table public.page_views enable row level security;
-- Sem políticas: ninguém lê nem escreve direto (nem anon, nem o painel logado).
revoke all on public.page_views from anon, authenticated;
grant select, insert, delete on public.page_views to service_role;

create function public.track_page_view(
  p_page     text,
  p_path     text,
  p_visitor  text,
  p_entry    boolean default false,
  p_source   text default null,
  p_device   text default 'mobile',
  p_searched boolean default false
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.page_views (page, path, visitor, entry, source, device, searched)
  select p_page, left(p_path, 100), left(p_visitor, 64), coalesce(p_entry, false),
         case when coalesce(p_entry, false) then left(nullif(p_source, ''), 60) end,
         case when p_device = 'desktop' then 'desktop' else 'mobile' end,
         coalesce(p_searched, false)
  where p_page in ('ranking', 'day', 'history')
$$;

revoke execute on function public.track_page_view(text, text, text, boolean, text, text, boolean) from public, anon, authenticated;
grant execute on function public.track_page_view(text, text, text, boolean, text, text, boolean) to service_role;

-- Por dia (no fuso da arena): visualizações, visitas (entradas), visitantes únicos e buscas.
-- Devolve todos os dias do período, inclusive os sem acesso (zerados).
create function public.ranking_view_daily(p_days integer default 30, p_timezone text default 'America/Sao_Paulo')
returns table (day date, views bigint, visits bigint, visitors bigint, searches bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := (now() at time zone p_timezone)::date;
begin
  if not public.is_admin() then
    raise exception 'apenas administradores' using errcode = '42501';
  end if;
  return query
  with days as (
    select generate_series(v_today - (v_days - 1), v_today, interval '1 day')::date as d
  ),
  pv as (
    select (v.viewed_at at time zone p_timezone)::date as d, v.visitor, v.entry, v.searched
    from public.page_views v
    where v.viewed_at >= ((v_today - (v_days - 1))::timestamp at time zone p_timezone)
  )
  select days.d,
         count(pv.d),
         count(pv.d) filter (where pv.entry),
         count(distinct pv.visitor),
         count(pv.d) filter (where pv.searched)
  from days
  left join pv on pv.d = days.d
  group by days.d
  order by days.d;
end;
$$;

-- De onde vieram (só entradas), páginas mais vistas e celular × computador, no período.
create function public.ranking_view_breakdown(p_days integer default 30, p_timezone text default 'America/Sao_Paulo')
returns table (dimension text, key text, views bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz := (((now() at time zone p_timezone)::date - (v_days - 1))::timestamp at time zone p_timezone);
begin
  if not public.is_admin() then
    raise exception 'apenas administradores' using errcode = '42501';
  end if;
  return query
  select 'source'::text, coalesce(v.source, 'direto'), count(*)
    from public.page_views v where v.viewed_at >= v_since and v.entry group by 2
  union all
  select 'page'::text, v.page, count(*)
    from public.page_views v where v.viewed_at >= v_since group by 2
  union all
  select 'device'::text, v.device, count(distinct v.visitor || (v.viewed_at at time zone p_timezone)::date::text)
    from public.page_views v where v.viewed_at >= v_since group by 2
  union all
  select 'match'::text, v.path, count(*)
    from public.page_views v where v.viewed_at >= v_since and v.page = 'day' group by 2
  order by 1, 3 desc;
end;
$$;

revoke execute on function public.ranking_view_daily(integer, text) from public, anon;
revoke execute on function public.ranking_view_breakdown(integer, text) from public, anon;
grant execute on function public.ranking_view_daily(integer, text) to authenticated;
grant execute on function public.ranking_view_breakdown(integer, text) to authenticated;
