-- Medir o uso das telas (09/12/2026): quais telas cada pessoa abre, por dia. Só o administrador vê (Sistema → Uso das telas).
create table if not exists public.uso_telas (
  pessoa uuid not null references public.perfis (id) on delete cascade,
  dia    date not null,
  rota   text not null,
  vezes  int not null default 1,
  ultimo timestamptz not null default now(),
  primary key (pessoa, dia, rota)
);
alter table public.uso_telas enable row level security;
drop policy if exists "admin lê uso" on public.uso_telas;
create policy "admin lê uso" on public.uso_telas for select to authenticated using ((select public.eh_admin()));
grant select on public.uso_telas to authenticated;

-- Normaliza a rota (ids e números viram :id; sem query; hash só nas páginas próprias que navegam por ele) e soma.
create or replace function public.registrar_uso(p_rota text)
returns void language plpgsql security definer set search_path = public as $$
declare r text; h text;
begin
  if auth.uid() is null or p_rota is null then return; end if;
  r := split_part(split_part(p_rota, '?', 1), '#', 1);
  h := nullif(split_part(split_part(p_rota, '#', 2), '&', 1), '');
  r := regexp_replace(r, '/[0-9a-f]{8}-[0-9a-f-]{27,}', '/:id', 'gi');
  r := regexp_replace(r, '/[0-9]+(?=/|$)', '/:id', 'g');
  r := regexp_replace(r, '/+$', '');
  if r = '' then r := '/'; end if;
  if h is not null and r in ('/colaboradores', '/comissoes', '/obras/cronograma', '/planner') and h ~ '^[a-z-]{2,30}$' then r := r || '#' || h; end if;
  if length(r) > 120 or r ~ '^/(api|_next|_blob)' then return; end if;
  insert into public.uso_telas (pessoa, dia, rota) values (auth.uid(), (now() at time zone 'America/Sao_Paulo')::date, r)
  on conflict (pessoa, dia, rota) do update set vezes = uso_telas.vezes + 1, ultimo = now();
  delete from public.uso_telas where dia < current_date - 400 and random() < 0.01;
end $$;
grant execute on function public.registrar_uso(text) to authenticated;

-- Resumo dos últimos N dias: por rota, quantas pessoas, quantas vezes, último uso e quem mais usa.
create or replace function public.admin_uso_telas(p_dias int default 30)
returns table (rota text, pessoas int, vezes int, ultimo timestamptz, quem text)
language sql stable security definer set search_path = public as $$
  select u.rota, count(distinct u.pessoa)::int, sum(u.vezes)::int, max(u.ultimo),
         string_agg(distinct p.nome, ', ')
  from public.uso_telas u join public.perfis p on p.id = u.pessoa
  where public.eh_admin() and u.dia >= current_date - p_dias
  group by u.rota order by 3 desc;
$$;
grant execute on function public.admin_uso_telas(int) to authenticated;
