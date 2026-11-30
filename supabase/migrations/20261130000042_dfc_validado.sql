-- DFC: mês validado pela equipe (30/11/2026). Para um mês validado, o DFC mostra as linhas da planilha de validação
-- (natureza, grupo e centro de custo como a equipe acertou), não as do Flow. Os outros meses continuam vindo do Flow.
-- As linhas entram por um SQL à parte (têm nomes de clientes e fornecedores; não vão ao repositório).

create table if not exists public.dfc_validacoes (
  mes          text primary key check (mes ~ '^\d{4}-\d{2}$'),   -- "2026-10"
  titulo       text not null default 'Validação diferente do Flow',
  observacao   text,
  arquivo      text,
  importada_em timestamptz not null default now()
);

create table if not exists public.dfc_validado (
  mes               text not null references public.dfc_validacoes (mes) on delete cascade,
  linha             integer not null,
  data_baixa        date not null,
  sentido           text not null check (sentido in ('entrada', 'saida')),
  valor             numeric(14,2) not null,
  pessoa            text,
  pessoa_razao      text,
  descricao         text,
  natureza          text,
  grupo             text,
  centro            text,
  os                text,
  codigo_projeto    text,
  banco             text,
  numero            text,
  parcela           integer,
  parte             text not null default 'titulo' check (parte in ('titulo', 'rateio', 'diferenca')),
  valor_titulo      numeric(14,2),
  valor_pago_titulo numeric(14,2),
  competencia       text,
  primary key (mes, linha)
);
create index if not exists dfc_validado_baixa on public.dfc_validado (data_baixa);

alter table public.dfc_validacoes enable row level security;
alter table public.dfc_validado enable row level security;
drop policy if exists "lê validações do DFC" on public.dfc_validacoes;
create policy "lê validações do DFC" on public.dfc_validacoes for select to authenticated using ((select public.eh_equipe()));
drop policy if exists "lê linhas validadas do DFC" on public.dfc_validado;
create policy "lê linhas validadas do DFC" on public.dfc_validado for select to authenticated using ((select public.eh_equipe()));
grant select on public.dfc_validacoes, public.dfc_validado to authenticated;

-- O que a tela mostra: Flow nos meses sem validação + linhas validadas nos meses validados.
create or replace view public.dfc_lancamentos_tela with (security_invoker = true) as
select l.chave, l.tipo, l.sentido, l.titulo_id, l.rateio_id, l.parte, l.valor, l.valor_sinal, l.data_baixa, l.competencia,
       l.numero, l.parcela, l.pessoa, l.pessoa_razao, l.descricao, l.historico_baixa, l.banco, l.os, l.codigo_projeto,
       l.juros, l.multa, l.desconto, l.valor_titulo, l.valor_pago_titulo, l.natureza_id, l.natureza, l.natureza_grupo,
       l.centro_id, l.centro, false as validado
from public.dfc_lancamentos l
where not exists (select 1 from public.dfc_validacoes v where v.mes = to_char(l.data_baixa, 'YYYY-MM'))
union all
select 'val-' || v.mes || '-' || v.linha, case when v.sentido = 'entrada' then 'receber' else 'pagar' end, v.sentido,
       coalesce(v.numero, 'val-' || v.linha), null, v.parte, round(v.valor, 2),
       case when v.sentido = 'entrada' then round(v.valor, 2) else -round(v.valor, 2) end, v.data_baixa, v.competencia,
       v.numero, v.parcela, v.pessoa, v.pessoa_razao, v.descricao, null, v.banco, v.os, v.codigo_projeto,
       null, null, null, v.valor_titulo, v.valor_pago_titulo, null, v.natureza, v.grupo, null, v.centro, true
from public.dfc_validado v
where (select public.eh_equipe()) or current_user in ('service_role', 'postgres');
grant select on public.dfc_lancamentos_tela to authenticated;
