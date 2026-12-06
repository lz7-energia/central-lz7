-- Pacote de 06/12/2026, parte 1.
-- 1) Notas a emitir: "Ocultar todas" (decisão do usuário: não estão mexendo nelas por enquanto).
--    As chaves que estão na lista no momento vão para notas_ocultas_lote; somem da lista, do card da Início e do planner.
--    Nota nova (chave que não estava na lista) volta a contar. "Mostrar todas de novo" desfaz.
--    A view com tudo passa a ser notas_a_emitir_todas; notas_a_emitir = todas menos as do lote.
-- 2) Petição de cobrança só de segunda a sexta: sábado e domingo a lista vem vazia e não dá para iniciar.

create table if not exists public.notas_ocultas_lote (
  chave      text primary key,
  oculto_em  timestamptz not null default now(),
  oculto_por text
);
alter table public.notas_ocultas_lote enable row level security;
drop policy if exists "equipe lê ocultas lote" on public.notas_ocultas_lote;
create policy "equipe lê ocultas lote" on public.notas_ocultas_lote for select to authenticated using ((select public.eh_equipe()));
grant select on public.notas_ocultas_lote to authenticated;

create or replace view public.notas_a_emitir_todas with (security_invoker = true) as
with flow as (
  select p.flow_id as chave, p.flow_id, p.numero, p.codigo_projeto, p.cliente, p.cliente_apelido, p.valor_total, p.responsavel,
         p.os_numero, p.os_status, 'flow'::text as origem,
         coalesce(current_date - p.dias_parado, current_date) as desde, null::text as aviso
  from public.painel_faturamento p
  where p.coluna = 'pronto_faturar' and not p.oculto
),
crono as (
  select distinct on (o.codigo)
         p.flow_id as chave, p.flow_id, p.numero, p.codigo_projeto, p.cliente, p.cliente_apelido, p.valor_total, p.responsavel,
         p.os_numero, p.os_status, 'cronograma'::text as origem, o.fim_real as desde,
         'Concluída no cronograma em ' || to_char(o.fim_real, 'DD/MM') || '; a OS no Flow ainda está em "'
           || coalesce(p.os_status, 'sem status') || '"' as aviso
  from public.obra_obras o
  join public.painel_faturamento p on upper(p.codigo_projeto) = o.codigo
  where o.fim_real is not null and p.coluna = 'em_execucao' and not p.oculto
  order by o.codigo, p.flow_id
),
sem_pedido as (
  select 'obra:' || o.codigo as chave, null::text as flow_id, null::text as numero, o.codigo as codigo_projeto,
         o.cliente, null::text as cliente_apelido, o.valor as valor_total, null::text as responsavel,
         null::text as os_numero, null::text as os_status, 'sem_pedido'::text as origem, o.fim_real as desde,
         'Concluída no cronograma em ' || to_char(o.fim_real, 'DD/MM') || '; pedido com esse código não encontrado no Flow' as aviso
  from public.obra_obras o
  where o.fim_real is not null and o.fim_real >= current_date - 60
    and not exists (select 1 from public.pedidos_venda pv where upper(pv.codigo_projeto) = o.codigo)
    and not exists (select 1 from public.notas_ocultas_obra h where h.codigo = o.codigo)
)
select x.*, (current_date - x.desde) as dias
from (select * from flow union all select * from crono union all select * from sem_pedido) x
where public.eh_equipe() or current_user in ('service_role', 'postgres');  -- só de Obras não vê; o servidor (planner) lê tudo

grant select on public.notas_a_emitir_todas to authenticated;

create or replace view public.notas_a_emitir with (security_invoker = true) as
select t.* from public.notas_a_emitir_todas t
 where not exists (select 1 from public.notas_ocultas_lote l where l.chave = t.chave);
grant select on public.notas_a_emitir to authenticated;

create or replace function public.notas_ocultar_todas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  insert into public.notas_ocultas_lote (chave, oculto_por)
  select t.chave, (select nome from public.perfis where id = auth.uid()) from public.notas_a_emitir t
  on conflict (chave) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.notas_mostrar_todas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  delete from public.notas_ocultas_lote;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.notas_ocultar_todas(), public.notas_mostrar_todas() from public, anon;
grant execute on function public.notas_ocultar_todas(), public.notas_mostrar_todas() to authenticated;

-- ------------------------------------------------------------- petição: só seg–sex
-- app.dia_teste (AAAA-MM-DD) só existe nos testes, para não depender do dia em que rodam
create or replace function public.dia_util_sp()
returns boolean language sql stable as $$
  select extract(isodow from coalesce(nullif(current_setting('app.dia_teste', true), '')::date,
                                      (now() at time zone 'America/Sao_Paulo')::date)) between 1 and 5;
$$;

create or replace function public.cobranca_peticao_lista()
returns table (flow_id text, feito boolean)
language sql stable security definer set search_path = public as $$
  select r.flow_id,
         exists (select 1 from public.cobranca_interacoes i
                  where i.titulo_flow_id = r.flow_id
                    and (i.em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date)
    from public.recebiveis r
   where r.estado = 'vencido' and not coalesce(r.financiamento, false)
     and (r.previsao is null or r.previsao < (now() at time zone 'America/Sao_Paulo')::date)
     and public.ve_recebiveis() and public.dia_util_sp();
$$;

create or replace function public.cobranca_peticao_iniciar()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if not public.dia_util_sp() then raise exception 'A petição é só de segunda a sexta.' using errcode = '22023'; end if;
  insert into public.cobranca_peticoes (dia, iniciada_por)
  values ((now() at time zone 'America/Sao_Paulo')::date, (select nome from public.perfis where id = auth.uid()))
  on conflict (dia) do nothing;
end $$;
