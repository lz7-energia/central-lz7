-- Pacote de 06/12/2026, parte 3.
-- 1) Documentos dos carros só na Frota: o documento da Frota pode ter o arquivo anexado (fica na Central de arquivos como "Veículos").
-- 2) Quem tem acesso: dias em que cada pessoa entrou (acessos_dia, gravado pelo site no primeiro pedido de cada bloco de 3 h).
-- 3) Registro de erros das telas (erros_site), visto na tela Sistema.

alter table public.frota_documentos add column if not exists arquivo_id uuid references public.arq_documentos (id) on delete set null;

-- ----------------------------------------------------------------- acessos
create table if not exists public.acessos_dia (
  pessoa    uuid not null references public.perfis (id) on delete cascade,
  dia       date not null,
  primeiro  timestamptz not null default now(),
  ultimo    timestamptz not null default now(),
  vezes     int not null default 1,
  primary key (pessoa, dia)
);
alter table public.acessos_dia enable row level security;
drop policy if exists "admin lê acessos" on public.acessos_dia;
create policy "admin lê acessos" on public.acessos_dia for select to authenticated using ((select public.eh_admin()));
grant select on public.acessos_dia to authenticated;

create or replace function public.registrar_acesso() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.perfis where id = auth.uid()) then return; end if;
  insert into public.acessos_dia (pessoa, dia) values (auth.uid(), (now() at time zone 'America/Sao_Paulo')::date)
  on conflict (pessoa, dia) do update set ultimo = now(), vezes = public.acessos_dia.vezes + 1;
end $$;
revoke all on function public.registrar_acesso() from public, anon;
grant execute on function public.registrar_acesso() to authenticated;

-- Lista de quem tem login: papel, ativo, último acesso, dias com acesso nos últimos 30 e os últimos 30 dias (só admin)
create or replace function public.admin_acessos() returns table
  (id uuid, nome text, email text, papel text, ativo boolean, criado_em timestamptz, ultimo_login timestamptz,
   ultimo_acesso timestamptz, dias_30 int, vezes_30 int, dias jsonb)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.eh_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  select p.id, p.nome::text, u.email::text, p.papel::text, p.ativo, u.created_at, u.last_sign_in_at,
         (select max(a.ultimo) from public.acessos_dia a where a.pessoa = p.id),
         (select count(*)::int from public.acessos_dia a where a.pessoa = p.id and a.dia >= current_date - 30),
         (select coalesce(sum(a.vezes), 0)::int from public.acessos_dia a where a.pessoa = p.id and a.dia >= current_date - 30),
         coalesce((select jsonb_agg(jsonb_build_object('dia', a.dia, 'vezes', a.vezes, 'primeiro', a.primeiro, 'ultimo', a.ultimo) order by a.dia desc)
                     from (select * from public.acessos_dia a2 where a2.pessoa = p.id order by a2.dia desc limit 30) a), '[]'::jsonb)
    from public.perfis p left join auth.users u on u.id = p.id
   order by p.ativo desc, coalesce((select max(a.ultimo) from public.acessos_dia a where a.pessoa = p.id), u.last_sign_in_at) desc nulls last, p.nome;
end $$;
revoke all on function public.admin_acessos() from public, anon;
grant execute on function public.admin_acessos() to authenticated;

-- ----------------------------------------------------------------- erros das telas
create table if not exists public.erros_site (
  id        bigint generated always as identity primary key,
  em        timestamptz not null default now(),
  pessoa    uuid references public.perfis (id) on delete set null,
  pagina    text,
  mensagem  text not null,
  detalhe   text,
  navegador text
);
create index if not exists erros_site_em on public.erros_site (em desc);
alter table public.erros_site enable row level security;
drop policy if exists "admin lê erros" on public.erros_site;
create policy "admin lê erros" on public.erros_site for select to authenticated using ((select public.eh_admin()));
grant select on public.erros_site to authenticated;

-- Grava um erro de tela (quem está logado). No máximo 60 por pessoa por dia e o mesmo erro só uma vez a cada 10 min.
create or replace function public.registrar_erro(p_pagina text, p_mensagem text, p_detalhe text default null, p_navegador text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(btrim(p_mensagem), '') = '' then return; end if;
  if (select count(*) from public.erros_site where pessoa = auth.uid() and em > now() - interval '1 day') >= 60 then return; end if;
  if exists (select 1 from public.erros_site where pessoa = auth.uid() and mensagem = left(p_mensagem, 500)
              and coalesce(pagina, '') = coalesce(left(p_pagina, 300), '') and em > now() - interval '10 minutes') then return; end if;
  insert into public.erros_site (pessoa, pagina, mensagem, detalhe, navegador)
  values (auth.uid(), left(p_pagina, 300), left(p_mensagem, 500), left(p_detalhe, 4000), left(p_navegador, 300));
  delete from public.erros_site where em < now() - interval '90 days';
end $$;
revoke all on function public.registrar_erro(text, text, text, text) from public, anon;
grant execute on function public.registrar_erro(text, text, text, text) to authenticated;

-- ----------------------------------------------------------------- 4) Teste: movimentos bancários do Flow × Excel da conciliação
-- A função do DFC, chamada com {"movimentos": "AAAA-MM"}, copia os movimentos daquele mês (só GET no Flow).
-- conc_comparar_movimentos(mes) compara, conciliação por conciliação, as linhas do Flow vindas do Excel (data + valor)
-- com as da API, escolhendo o banco da API que mais bate. Só leitura; nada muda na conciliação.
create table if not exists public.flow_movimentos (
  flow_id         text primary key,
  data            date,
  valor           numeric(14,2),
  tipo            text,
  banco           text,
  banco_id        text,
  historico       text,
  bruto           jsonb,
  sincronizado_em timestamptz not null default now()
);
create index if not exists flow_movimentos_data on public.flow_movimentos (data);
alter table public.flow_movimentos enable row level security;
drop policy if exists "admin lê movimentos" on public.flow_movimentos;
create policy "admin lê movimentos" on public.flow_movimentos for select to authenticated using ((select public.eh_admin()));
grant select on public.flow_movimentos to authenticated;

create or replace function public.admin_testar_movimentos(p_mes text)
returns text language plpgsql security definer set search_path = public as $$
declare u text;
begin
  if not public.eh_admin() then raise exception 'Só o administrador.' using errcode = '42501'; end if;
  if p_mes !~ '^\d{4}-\d{2}$' then raise exception 'Mês no formato AAAA-MM.' using errcode = '22023'; end if;
  select url into u from public.sync_funcoes where recurso = 'dfc';
  if u is null then raise exception 'Função do DFC não cadastrada.' using errcode = '22023'; end if;
  if exists (select 1 from public.sincronizacoes where recurso = 'movimentos' and sucesso is null and iniciada_em > now() - interval '5 minutes') then
    return 'rodando';
  end if;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise exception 'pg_net não está ligado neste banco.' using errcode = '55000';
  end if;
  execute 'select net.http_post(url := $1, headers := ''{"Content-Type": "application/json"}''::jsonb, body := $2, timeout_milliseconds := 150000)'
    using u, jsonb_build_object('movimentos', p_mes);
  return 'disparada';
end $$;
grant execute on function public.admin_testar_movimentos(text) to authenticated;

create or replace function public.conc_comparar_movimentos(p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; r jsonb := '[]'::jsonb; melhor record; ex_e jsonb; ex_a jsonb; inv int;
begin
  if not public.eh_admin() then raise exception 'Só o administrador.' using errcode = '42501'; end if;
  for c in
    select d.id, d.data->>'banco' as banco, (d.data->>'ini')::date as ini, (d.data->>'fim')::date as fim, d.data->'F' as f
    from public.conc_docs d
    where d.colecao = 'conciliacoes' and left(d.data->>'ini', 7) = p_mes and jsonb_typeof(d.data->'F') = 'array'
    order by d.data->>'banco'
  loop
    create temp table if not exists _cmp_e (d date, v bigint, h text, rn int) on commit drop;
    create temp table if not exists _cmp_a (d date, v bigint, h text, banco text, rn int) on commit drop;
    truncate _cmp_e; truncate _cmp_a;
    insert into _cmp_e select (x->>0)::date, (x->>1)::bigint, x->>2,
      row_number() over (partition by (x->>0)::date, (x->>1)::bigint order by ord)::int
      from jsonb_array_elements(c.f) with ordinality as t(x, ord);
    insert into _cmp_a select m.data, round(m.valor * 100)::bigint, coalesce(m.historico, ''), coalesce(m.banco, '(sem banco)'),
      row_number() over (partition by coalesce(m.banco, '(sem banco)'), m.data, round(m.valor * 100)::bigint order by m.flow_id)::int
      from public.flow_movimentos m where m.data between c.ini and c.fim and m.valor is not null;

    select a.banco, count(*) filter (where e.d is not null) as iguais, count(*) as n_api into melhor
      from _cmp_a a left join _cmp_e e on e.d = a.d and e.v = a.v and e.rn = a.rn
      group by a.banco order by 2 desc, 3 limit 1;

    select coalesce(jsonb_agg(jsonb_build_object('data', d, 'valor', v / 100.0, 'historico', h)), '[]') into ex_e from (
      select e.* from _cmp_e e where not exists (select 1 from _cmp_a a where a.banco = melhor.banco and a.d = e.d and a.v = e.v and a.rn = e.rn)
      order by e.d limit 8) z;
    select coalesce(jsonb_agg(jsonb_build_object('data', d, 'valor', v / 100.0, 'historico', h)), '[]') into ex_a from (
      select a.* from _cmp_a a where a.banco = melhor.banco and not exists (select 1 from _cmp_e e where a.d = e.d and a.v = e.v and a.rn = e.rn)
      order by a.d limit 8) z;
    select count(*) into inv from _cmp_a a join _cmp_e e on e.d = a.d and e.v = -a.v and e.rn = a.rn where a.banco = melhor.banco;

    r := r || jsonb_build_object(
      'conciliacao', c.id, 'banco', c.banco, 'ini', c.ini, 'fim', c.fim,
      'excel', (select count(*) from _cmp_e),
      'banco_api', melhor.banco, 'api', coalesce(melhor.n_api, 0), 'iguais', coalesce(melhor.iguais, 0),
      'sinal_invertido', inv,
      'so_excel', ex_e, 'so_api', ex_a,
      'bancos_api', (select coalesce(jsonb_object_agg(banco, n), '{}') from (select banco, count(*) n from _cmp_a group by banco) b));
  end loop;
  return jsonb_build_object('mes', p_mes,
    'movimentos_api', (select count(*) from public.flow_movimentos where to_char(data, 'YYYY-MM') = p_mes),
    'ultima_copia', (select max(sincronizado_em) from public.flow_movimentos where to_char(data, 'YYYY-MM') = p_mes),
    'conciliacoes', r);
end $$;
grant execute on function public.conc_comparar_movimentos(text) to authenticated;
