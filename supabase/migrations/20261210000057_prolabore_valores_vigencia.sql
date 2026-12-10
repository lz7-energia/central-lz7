-- Pró-labore: valor fixo por empresa com "vale a partir de" (10/12/2026, pedido do usuário).
-- Antes: um valor só por diretor × empresa (pl_valores), que valia para todos os meses abertos.
-- Agora: pl_valores_vig guarda cada valor com o mês em que passa a valer; o mês usa o último valor com desde <= mês.
-- Mês fechado continua usando o retrato guardado em pl_meses.valores. pl_valores fica só como registro antigo.

create table if not exists public.pl_valores_vig (
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  empresa_id text not null references public.arq_empresas (id) on delete cascade,
  desde      text not null check (desde ~ '^\d{4}-\d{2}$'),
  valor      numeric(14,2) not null default 0 check (valor >= 0),
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em  timestamptz not null default now(),
  primary key (diretor_id, empresa_id, desde)
);

alter table public.pl_valores_vig enable row level security;
drop policy if exists "pl lê" on public.pl_valores_vig;
create policy "pl lê" on public.pl_valores_vig for select to authenticated using ((select public.eh_equipe()));
drop policy if exists "pl grava" on public.pl_valores_vig;
create policy "pl grava" on public.pl_valores_vig for all to authenticated
  using ((select public.pl_pode_editar())) with check ((select public.pl_pode_editar()));
grant select, insert, update, delete on public.pl_valores_vig to authenticated;

-- Os valores de hoje passam a valer desde o início do pró-labore
insert into public.pl_valores_vig (diretor_id, empresa_id, desde, valor, criado_por)
select diretor_id, empresa_id, public.pl_inicio(), valor, null from public.pl_valores where valor > 0
on conflict do nothing;

-- Valor de cada empresa num mês
create or replace function public.pl_valores_do_mes(p_diretor uuid, p_comp text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_object_agg(empresa_id, valor), '{}')
  from (select distinct on (empresa_id) empresa_id, valor from public.pl_valores_vig
        where diretor_id = p_diretor and desde <= p_comp order by empresa_id, desde desc) v
  where valor > 0;
$$;
grant execute on function public.pl_valores_do_mes(uuid, text) to authenticated;

-- Fechar o mês guarda o retrato dos valores daquele mês (não mais os "atuais")
create or replace function public.pl_fechar_mes(p_diretor uuid, p_comp text, p_fechar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pl_pode_editar() then raise exception 'Só a diretoria.' using errcode = '42501'; end if;
  if p_fechar and exists (select 1 from public.pl_lancamentos where diretor_id = p_diretor and comp = p_comp and grupo = 'gasto' and marcado is null) then
    raise exception 'Ainda há títulos para marcar neste mês.' using errcode = '55000';
  end if;
  insert into public.pl_meses (diretor_id, comp, valores, fechado, fechado_por, fechado_em)
  values (p_diretor, p_comp,
          case when p_fechar then public.pl_valores_do_mes(p_diretor, p_comp) end,
          p_fechar, case when p_fechar then auth.uid() end, case when p_fechar then now() end)
  on conflict (diretor_id, comp) do update set
    valores = excluded.valores, fechado = excluded.fechado, fechado_por = excluded.fechado_por, fechado_em = excluded.fechado_em;
end $$;
grant execute on function public.pl_fechar_mes(uuid, text, boolean) to authenticated;
