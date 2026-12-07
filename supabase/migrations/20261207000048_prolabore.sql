-- Pró-labore da diretoria (07/12/2026; desenho no doc claude/central-lz7-prolabore-diretoria.md do projeto ADM).
-- Cada diretor = um centro de custo do Flow (DIRETORIA COMERCIAL / DIRETORIA OPERACIONAL). Conta a partir de 2026-12:
--   a receber = pró-labore por empresa (valor fixo cadastrado na tela) + bônus digitados
--               − gastos do centro marcados "descontar" − descontos fixos − INSS/IRPF do Flow
--   em haver  = soma, mês a mês desde 2026-12, de (a receber − pago na natureza Pró-labore)
-- Títulos do Flow vêm da cópia do DFC (dfc_lancamentos, só baixados). "Distribuição entre os sócios" fica fora.
-- Só a diretoria grava; equipe e admin leem.

create or replace function public.pl_pode_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo and papel::text = 'diretoria');
$$;
grant execute on function public.pl_pode_editar() to authenticated;

create or replace function public.pl_inicio() returns text language sql immutable as $$ select '2026-12'::text $$;

create table if not exists public.pl_diretores (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null,
  perfil_id uuid references public.perfis (id) on delete set null,
  centro_id bigint,
  ativo     boolean not null default true,
  ordem     int not null default 0
);

-- valor fixo de cada empresa (vale para os meses abertos; ao fechar o mês, fica guardado em pl_meses.valores)
create table if not exists public.pl_valores (
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  empresa_id text not null references public.arq_empresas (id) on delete cascade,
  valor      numeric(14,2) not null default 0 check (valor >= 0),
  primary key (diretor_id, empresa_id)
);

create table if not exists public.pl_meses (
  diretor_id  uuid not null references public.pl_diretores (id) on delete cascade,
  comp        text not null check (comp ~ '^\d{4}-\d{2}$'),
  valores     jsonb,               -- retrato {empresa: valor} ao fechar
  fechado     boolean not null default false,
  fechado_por uuid references public.perfis (id),
  fechado_em  timestamptz,
  primary key (diretor_id, comp)
);

create table if not exists public.pl_bonus (
  id         bigint generated always as identity primary key,
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  comp       text not null check (comp ~ '^\d{4}-\d{2}$'),
  descricao  text not null,
  valor      numeric(14,2) not null check (valor > 0),
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em  timestamptz not null default now()
);

create table if not exists public.pl_descontos_fixos (
  id         bigint generated always as identity primary key,
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  descricao  text not null,
  valor      numeric(14,2) not null check (valor > 0),
  desde      text not null check (desde ~ '^\d{4}-\d{2}$'),
  ate        text check (ate ~ '^\d{4}-\d{2}$'),
  criado_em  timestamptz not null default now()
);

-- decisão do diretor por lançamento do Flow (chave = dfc_lancamentos.chave)
create table if not exists public.pl_marcas (
  chave       text primary key,
  diretor_id  uuid not null references public.pl_diretores (id) on delete cascade,
  descontar   boolean not null,
  marcado_por uuid references public.perfis (id) default auth.uid(),
  marcado_em  timestamptz not null default now()
);

-- última decisão por natureza vira sugestão para os próximos títulos dela
create table if not exists public.pl_sugestoes (
  diretor_id  uuid not null references public.pl_diretores (id) on delete cascade,
  natureza_id bigint not null,
  descontar   boolean not null,
  primary key (diretor_id, natureza_id)
);

-- RLS: equipe (inclui admin e diretoria) lê; só a diretoria grava
do $$ declare t text; begin
  foreach t in array array['pl_diretores','pl_valores','pl_meses','pl_bonus','pl_descontos_fixos','pl_marcas','pl_sugestoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "pl lê" on public.%I', t);
    execute format('create policy "pl lê" on public.%I for select to authenticated using ((select public.eh_equipe()))', t);
    execute format('drop policy if exists "pl grava" on public.%I', t);
    execute format('create policy "pl grava" on public.%I for all to authenticated using ((select public.pl_pode_editar())) with check ((select public.pl_pode_editar()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant usage on sequence public.pl_bonus_id_seq, public.pl_descontos_fixos_id_seq to authenticated;

-- mês fechado não aceita mudança de bônus nem de marcação
create or replace function public.pl_mes_fechado(p_diretor uuid, p_comp text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select fechado from public.pl_meses where diretor_id = p_diretor and comp = p_comp), false);
$$;

create or replace function public.pl_trava_bonus() returns trigger language plpgsql set search_path = public as $$
begin
  if public.pl_mes_fechado(coalesce(new.diretor_id, old.diretor_id), coalesce(new.comp, old.comp))
     or (tg_op = 'UPDATE' and public.pl_mes_fechado(old.diretor_id, old.comp)) then
    raise exception 'Mês fechado. Reabra o mês para mudar.' using errcode = '55000';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists pl_bonus_trava on public.pl_bonus;
create trigger pl_bonus_trava before insert or update or delete on public.pl_bonus for each row execute function public.pl_trava_bonus();

create or replace function public.pl_trava_marca() returns trigger language plpgsql set search_path = public as $$
declare v_comp text;
begin
  select to_char(data_baixa, 'YYYY-MM') into v_comp from public.dfc_lancamentos where chave = coalesce(new.chave, old.chave);
  if v_comp is not null and public.pl_mes_fechado(coalesce(new.diretor_id, old.diretor_id), v_comp) then
    raise exception 'Mês fechado. Reabra o mês para mudar.' using errcode = '55000';
  end if;
  if tg_op <> 'DELETE' then
    insert into public.pl_sugestoes (diretor_id, natureza_id, descontar)
    select new.diretor_id, l.natureza_id, new.descontar from public.dfc_lancamentos l
     where l.chave = new.chave and l.natureza_id is not null
       and coalesce(l.natureza, '') not ilike 'salários, encargos%'
    on conflict (diretor_id, natureza_id) do update set descontar = excluded.descontar;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists pl_marcas_trava on public.pl_marcas;
create trigger pl_marcas_trava before insert or update or delete on public.pl_marcas for each row execute function public.pl_trava_marca();

-- Lançamentos do Flow de cada diretor (centro de custo), a partir de pl_inicio, já classificados.
-- grupo: pago (natureza Pró-labore) | imposto (INSS/IRPF/IRRF) | gasto | fora (Distribuição entre os sócios)
create or replace view public.pl_lancamentos with (security_invoker = true) as
select l.chave, d.id as diretor_id, to_char(l.data_baixa, 'YYYY-MM') as comp, l.data_baixa, l.valor, l.pessoa, l.descricao,
       l.natureza_id, l.natureza, l.numero, l.titulo_id,
       case when l.natureza ilike 'pró-labore' or l.natureza ilike 'pro-labore' or l.natureza ilike 'pró labore' then 'pago'
            when l.natureza ~* '^(inss|irpf|irrf)$' then 'imposto'
            when l.natureza ilike 'distribuição entre os sócios%' or l.natureza ilike 'distribuicao entre os socios%' then 'fora'
            else 'gasto' end as grupo,
       m.descontar as marcado,
       s.descontar as sugestao,
       m.marcado_em
from public.dfc_lancamentos l
join public.pl_diretores d on d.centro_id = l.centro_id
left join public.pl_marcas m on m.chave = l.chave
left join public.pl_sugestoes s on s.diretor_id = d.id and s.natureza_id = l.natureza_id
                               and coalesce(l.natureza, '') not ilike 'salários, encargos%'
where l.tipo = 'pagar' and l.data_baixa >= (public.pl_inicio() || '-01')::date;
grant select on public.pl_lancamentos to authenticated;

-- Fechar / reabrir o mês (guarda o retrato dos valores por empresa)
create or replace function public.pl_fechar_mes(p_diretor uuid, p_comp text, p_fechar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pl_pode_editar() then raise exception 'Só a diretoria.' using errcode = '42501'; end if;
  if p_fechar and exists (select 1 from public.pl_lancamentos where diretor_id = p_diretor and comp = p_comp and grupo = 'gasto' and marcado is null) then
    raise exception 'Ainda há títulos para marcar neste mês.' using errcode = '55000';
  end if;
  insert into public.pl_meses (diretor_id, comp, valores, fechado, fechado_por, fechado_em)
  values (p_diretor, p_comp,
          case when p_fechar then (select coalesce(jsonb_object_agg(empresa_id, valor), '{}') from public.pl_valores where diretor_id = p_diretor) end,
          p_fechar, case when p_fechar then auth.uid() end, case when p_fechar then now() end)
  on conflict (diretor_id, comp) do update set
    valores = excluded.valores, fechado = excluded.fechado, fechado_por = excluded.fechado_por, fechado_em = excluded.fechado_em;
end $$;
grant execute on function public.pl_fechar_mes(uuid, text, boolean) to authenticated;

-- Marcar vários de uma vez (aceitar sugestões ou marcar a lista)
create or replace function public.pl_marcar(p_chaves text[], p_descontar boolean)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.pl_pode_editar() then raise exception 'Só a diretoria.' using errcode = '42501'; end if;
  insert into public.pl_marcas (chave, diretor_id, descontar)
  select l.chave, l.diretor_id, p_descontar from public.pl_lancamentos l where l.chave = any (p_chaves) and l.grupo = 'gasto'
  on conflict (chave) do update set descontar = excluded.descontar, marcado_por = auth.uid(), marcado_em = now();
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.pl_marcar(text[], boolean) to authenticated;

-- Os dois diretores, ligados aos centros de custo do Flow quando já existirem na cópia do DFC
insert into public.pl_diretores (nome, centro_id, ordem)
select v.nome, (select id from public.dfc_centros where upper(descricao) = v.centro limit 1), v.ordem
from (values ('Diretoria Comercial', 'DIRETORIA COMERCIAL', 1), ('Diretoria Operacional', 'DIRETORIA OPERACIONAL', 2)) v(nome, centro, ordem)
where not exists (select 1 from public.pl_diretores);
