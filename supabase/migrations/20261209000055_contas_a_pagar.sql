-- Contas a pagar em aberto (Financeiro, /pagar).
-- A função do DFC (dfc-sincronizar) já lê a lista inteira de pagars/ do Flow a cada rodada; agora também grava os títulos
-- NÃO baixados em pagar_abertos (só da lista: vencimento, valor, fornecedor, natureza, centro, banco), substituindo a cópia
-- inteira a cada rodada. Anotações só da Central (agendado no banco, observação) ficam em pagar_anotacoes e não somem.

create table if not exists public.pagar_abertos (
  flow_id          text primary key,
  numero           text,
  parcela          int,
  vencimento       date,
  emissao          date,
  valor            numeric(14,2),
  fornecedor_id    text,
  fornecedor       text,
  fornecedor_razao text,
  descricao        text,
  natureza_id      bigint,
  centro_id        bigint,
  banco            text,
  codigo_projeto   text,
  bruto            jsonb,
  sincronizado_em  timestamptz not null default now()
);
create index if not exists pagar_abertos_venc on public.pagar_abertos (vencimento);

create table if not exists public.pagar_anotacoes (
  flow_id     text primary key,
  agendado    boolean not null default false,     -- já agendado no banco
  observacao  text,
  por         text,
  em          timestamptz not null default now()
);

alter table public.pagar_abertos enable row level security;
alter table public.pagar_anotacoes enable row level security;
drop policy if exists pagar_abertos_equipe on public.pagar_abertos;
create policy pagar_abertos_equipe on public.pagar_abertos for select to authenticated using ((select public.eh_equipe()));
drop policy if exists pagar_anotacoes_equipe on public.pagar_anotacoes;
create policy pagar_anotacoes_equipe on public.pagar_anotacoes for all to authenticated using ((select public.eh_equipe())) with check ((select public.eh_equipe()));

create or replace function public.pagar_anotacoes_carimbo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.em := now();
  new.por := coalesce((select nome from public.perfis where id = auth.uid()), new.por);
  return new;
end $$;
drop trigger if exists pagar_anotacoes_carimbo on public.pagar_anotacoes;
create trigger pagar_anotacoes_carimbo before insert or update on public.pagar_anotacoes for each row execute function public.pagar_anotacoes_carimbo();

-- Tela: título em aberto com os nomes da natureza/centro e a anotação da Central.
create or replace view public.pagar_abertos_v with (security_invoker = true) as
select p.flow_id, p.numero, p.parcela, p.vencimento, p.emissao, p.valor, p.fornecedor_id,
       coalesce(p.fornecedor, p.fornecedor_razao, 'Sem fornecedor') as fornecedor, p.fornecedor_razao, p.descricao,
       p.natureza_id, n.descricao as natureza, n.grupo, p.centro_id, c.descricao as centro, p.banco, p.codigo_projeto,
       coalesce(a.agendado, false) as agendado, a.observacao, a.por as anotado_por, a.em as anotado_em, p.sincronizado_em
  from public.pagar_abertos p
  left join public.dfc_naturezas n on n.id = p.natureza_id
  left join public.dfc_centros c on c.id = p.centro_id
  left join public.pagar_anotacoes a on a.flow_id = p.flow_id;
grant select on public.pagar_abertos_v to authenticated;
