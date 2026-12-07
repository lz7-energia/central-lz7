-- Pró-labore: o administrador também edita (pedido de 07/12/2026), além da diretoria.
create or replace function public.pl_pode_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo and papel::text in ('diretoria', 'admin'));
$$;
