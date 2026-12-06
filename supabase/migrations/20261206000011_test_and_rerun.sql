-- Dois botões no painel:
--   * "Partida de teste": gera um vídeo só para conferir. Cada novo teste APAGA o teste anterior
--     (partida, classificação e vídeo), para não acumular. Não vale como partida do dia.
--   * "Partida do dia": roda a partida oficial de hoje na hora. Se a de hoje já existir, só roda
--     de novo com confirmação (p_replace = true): o worker apaga a anterior (ganhadores e vídeo)
--     e calcula uma nova. Ela conta como a partida do dia: o horário automático não roda outra.
--
-- Classificação: partidas de até 20.000 participantes guardam todos no banco; as maiores
-- guardam os 1.000 primeiros (o resto em arquivo). Ou seja, o top 1.000 está sempre no banco.

alter type public.match_kind add value if not exists 'test';

create function public.request_match(p_social_account_id uuid, p_mode text, p_replace boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_tz   text;
begin
  if not public.is_admin() then
    raise exception 'apenas administradores' using errcode = '42501';
  end if;
  if p_mode not in ('test', 'daily') then
    raise exception 'tipo de partida inválido' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.jobs
    where social_account_id = p_social_account_id
      and kind in ('manual_match', 'daily_match') and status in ('queued', 'running')
  ) then
    raise exception 'já existe uma partida na fila ou rodando: espere ela terminar' using errcode = 'P0001';
  end if;

  select timezone into v_tz from public.application_settings where social_account_id = p_social_account_id;
  if not found then
    raise exception 'arena não encontrada' using errcode = 'P0002';
  end if;
  v_date := (now() at time zone v_tz)::date;

  if p_mode = 'daily' and not coalesce(p_replace, false) and exists (
    select 1 from public.matches
    where social_account_id = p_social_account_id and kind = 'daily' and match_date = v_date
  ) then
    raise exception 'a partida de hoje já foi rodada' using errcode = 'P0001';
  end if;

  return public.enqueue_job(
    p_social_account_id, 'manual_match', 'manual:' || gen_random_uuid()::text,
    jsonb_build_object('mode', p_mode, 'date', v_date, 'replace', coalesce(p_replace, false)),
    now(), 3, null, auth.uid()
  );
end;
$$;

revoke execute on function public.request_match(uuid, text, boolean) from public, anon;
grant execute on function public.request_match(uuid, text, boolean) to authenticated;
