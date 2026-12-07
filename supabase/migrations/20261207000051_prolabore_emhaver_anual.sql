-- Pró-labore: em haver = valor combinado por ano para cada diretor, dividido por empresa (07/12/2026).
-- Ex.: em 2026 a diretoria pode tirar R$ 30 mil a mais (Energia X, Mob Y…). Cada retirada (lançada na tela, com a empresa) abate;
-- disponível = combinado do ano − retiradas do ano, por empresa. A conta mensal do pró-labore fica à parte
-- (a receber no mês − pago pelo Flow na natureza Pró-labore = falta pagar no mês).
create table if not exists public.pl_emhaver (
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  ano        int not null check (ano between 2026 and 2100),
  empresa_id text not null references public.arq_empresas (id) on delete cascade,
  valor      numeric(14,2) not null default 0 check (valor >= 0),
  primary key (diretor_id, ano, empresa_id)
);
alter table public.pl_emhaver enable row level security;
drop policy if exists "pl lê" on public.pl_emhaver;
create policy "pl lê" on public.pl_emhaver for select to authenticated using ((select public.eh_equipe()));
drop policy if exists "pl grava" on public.pl_emhaver;
create policy "pl grava" on public.pl_emhaver for all to authenticated using ((select public.pl_pode_editar())) with check ((select public.pl_pode_editar()));
grant select, insert, update, delete on public.pl_emhaver to authenticated;

alter table public.pl_movimentos add column if not exists empresa_id text references public.arq_empresas (id) on delete set null;
