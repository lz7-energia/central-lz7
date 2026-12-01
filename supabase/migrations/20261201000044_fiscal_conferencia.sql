-- PIS e COFINS: conferência com o Flow (01/12/2026). A cada rodada a sincronização grava quantas notas válidas (e canceladas)
-- o Flow tem em cada mês, por origem (recebida, saida_produto, saida_servico), e os ids; a tela compara com o que está na central.
create table if not exists public.fiscal_conferencia (
  mes             text not null check (mes ~ '^\d{4}-\d{2}$'),
  origem          text not null check (origem in ('recebida', 'saida_produto', 'saida_servico')),
  flow_qtd        integer not null default 0,
  flow_canceladas integer not null default 0,
  flow_ids        text[] not null default '{}',
  atualizado_em   timestamptz not null default now(),
  primary key (mes, origem)
);
alter table public.fiscal_conferencia enable row level security;
drop policy if exists "equipe lê conferência fiscal" on public.fiscal_conferencia;
create policy "equipe lê conferência fiscal" on public.fiscal_conferencia for select to authenticated using ((select public.eh_equipe()));
grant select on public.fiscal_conferencia to authenticated;
