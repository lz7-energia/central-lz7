-- Pró-labore: em haver como saldo para retirar a qualquer momento (07/12/2026).
-- Créditos avulsos (+) e retiradas (−) lançados na tela; o pagamento do Flow na natureza Pró-labore passa a ser só informação.
create table if not exists public.pl_movimentos (
  id         bigint generated always as identity primary key,
  diretor_id uuid not null references public.pl_diretores (id) on delete cascade,
  tipo       text not null check (tipo in ('credito', 'retirada')),
  data       date not null,
  valor      numeric(14,2) not null check (valor > 0),
  descricao  text,
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em  timestamptz not null default now()
);
create index if not exists pl_movimentos_diretor on public.pl_movimentos (diretor_id, data);
alter table public.pl_movimentos enable row level security;
drop policy if exists "pl lê" on public.pl_movimentos;
create policy "pl lê" on public.pl_movimentos for select to authenticated using ((select public.eh_equipe()));
drop policy if exists "pl grava" on public.pl_movimentos;
create policy "pl grava" on public.pl_movimentos for all to authenticated using ((select public.pl_pode_editar())) with check ((select public.pl_pode_editar()));
grant select, insert, update, delete on public.pl_movimentos to authenticated;
grant usage on sequence public.pl_movimentos_id_seq to authenticated;

create or replace function public.pl_trava_movimento() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(new.data, old.data) < (public.pl_inicio() || '-01')::date then
    raise exception 'A conta começa em dezembro de 2026.' using errcode = '22023';
  end if;
  if public.pl_mes_fechado(coalesce(new.diretor_id, old.diretor_id), to_char(coalesce(new.data, old.data), 'YYYY-MM'))
     or (tg_op = 'UPDATE' and public.pl_mes_fechado(old.diretor_id, to_char(old.data, 'YYYY-MM'))) then
    raise exception 'Mês fechado. Reabra o mês para mudar.' using errcode = '55000';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists pl_movimentos_trava on public.pl_movimentos;
create trigger pl_movimentos_trava before insert or update or delete on public.pl_movimentos for each row execute function public.pl_trava_movimento();
