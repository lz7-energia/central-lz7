-- Recebíveis: "Petição inicial de cobrança" (28/11/2026, pedido do usuário).
-- Rotina diária do Financeiro: iniciada e finalizada no mesmo dia. Entram os títulos vencidos sem previsão de pagamento (ou com a
-- previsão já passada), fora os pagos por financiamento. Cada um precisa de uma interação no dia: anotação nova (situação, previsão,
-- motivo) ou só "Visto hoje". Só finaliza quando todos tiverem interação no dia; a petição de um dia útil que não foi finalizada
-- (ou nem iniciada) aparece no dia seguinte.
-- Interações ficam em cobranca_interacoes (também alimenta o filtro "mais tempo sem interação").

create table if not exists public.cobranca_interacoes (
  id             bigint generated always as identity primary key,
  titulo_flow_id text not null references public.titulos_receber (flow_id) on delete cascade,
  tipo           text not null check (tipo in ('visto', 'anotacao')),
  texto          text,
  por            text,
  por_id         uuid default auth.uid(),
  em             timestamptz not null default now()
);
create index if not exists cobranca_interacoes_titulo on public.cobranca_interacoes (titulo_flow_id, em desc);
alter table public.cobranca_interacoes enable row level security;
drop policy if exists "lê interações" on public.cobranca_interacoes;
create policy "lê interações" on public.cobranca_interacoes for select to authenticated using ((select public.ve_recebiveis()));

-- toda anotação salva vira interação
create or replace function public.cobranca_nota_interacao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.cobranca_interacoes (titulo_flow_id, tipo, texto, por, por_id)
  values (new.titulo_flow_id, 'anotacao', left(new.motivo, 300), new.alterado_por, auth.uid());
  return null;
end $$;
drop trigger if exists cobranca_notas_interacao on public.cobranca_notas;
create trigger cobranca_notas_interacao after insert or update on public.cobranca_notas
  for each row execute function public.cobranca_nota_interacao();

-- "Visto hoje" em um ou mais títulos
create or replace function public.cobranca_marcar_visto(p_ids text[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  insert into public.cobranca_interacoes (titulo_flow_id, tipo, por, por_id)
  select t.flow_id, 'visto', (select nome from public.perfis where id = auth.uid()), auth.uid()
    from public.titulos_receber t where t.flow_id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.cobranca_marcar_visto(text[]) to authenticated;

-- Última interação de cada título (anotações antigas, de antes desta tabela, contam pela data da nota)
create or replace view public.cobranca_ultima_interacao with (security_invoker = true) as
select distinct on (titulo_flow_id) titulo_flow_id, em, tipo, por, texto
  from (select titulo_flow_id, em, tipo, por, texto from public.cobranca_interacoes
        union all
        select titulo_flow_id, alterado_em, 'anotacao', alterado_por, motivo from public.cobranca_notas) x
 order by titulo_flow_id, em desc;
grant select on public.cobranca_ultima_interacao to authenticated;

-- ------------------------------------------------------------- a rotina
create table if not exists public.cobranca_peticoes (
  dia            date primary key,
  iniciada_em    timestamptz not null default now(),
  iniciada_por   text,
  finalizada_em  timestamptz,
  finalizada_por text,
  qtd_total      int,
  qtd_feitos     int
);
alter table public.cobranca_peticoes enable row level security;
drop policy if exists "lê petições" on public.cobranca_peticoes;
create policy "lê petições" on public.cobranca_peticoes for select to authenticated using ((select public.ve_recebiveis()));

-- Títulos da petição de hoje, com "feito" = já teve interação hoje (horário de Brasília)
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
     and public.ve_recebiveis();
$$;
grant execute on function public.cobranca_peticao_lista() to authenticated;

create or replace function public.cobranca_peticao_iniciar()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  insert into public.cobranca_peticoes (dia, iniciada_por)
  values ((now() at time zone 'America/Sao_Paulo')::date, (select nome from public.perfis where id = auth.uid()))
  on conflict (dia) do nothing;
end $$;

create or replace function public.cobranca_peticao_finalizar()
returns void language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; tot int; feitos int;
begin
  if not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if not exists (select 1 from public.cobranca_peticoes where dia = hoje) then
    raise exception 'A petição de hoje ainda não foi iniciada.' using errcode = '22023';
  end if;
  select count(*), count(*) filter (where feito) into tot, feitos from public.cobranca_peticao_lista();
  if feitos < tot then
    raise exception 'Faltam % título(s) sem interação hoje.', tot - feitos using errcode = '22023';
  end if;
  update public.cobranca_peticoes
     set finalizada_em = now(), finalizada_por = (select nome from public.perfis where id = auth.uid()), qtd_total = tot, qtd_feitos = feitos
   where dia = hoje and finalizada_em is null;
end $$;
grant execute on function public.cobranca_peticao_iniciar(), public.cobranca_peticao_finalizar() to authenticated;
