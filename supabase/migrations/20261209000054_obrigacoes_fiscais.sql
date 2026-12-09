-- Calendário de obrigações fiscais (Fiscal, /fiscal/obrigacoes).
-- Catálogo editável (fis_obrigacoes) gera uma guia por competência (fis_guias), com vencimento calculado
-- (dia corrido ou dia útil, N meses depois da competência, antecipa/posterga em fim de semana e feriado nacional).
-- Situação: aguardando → recebida → conferida → paga (ou "não se aplica"), com a guia e o comprovante no bucket privado "fiscal-guias".
-- O catálogo vem como sugestão, desligado: a equipe confere os dias com o escritório e liga o que vale.

-- ---------- feriados nacionais e dias úteis ----------
create or replace function public.pascoa(p_ano int)
returns date language plpgsql immutable as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mes int; dia int;
begin
  a := p_ano % 19; b := p_ano / 100; c := p_ano % 100; d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  mes := (h + l - 7 * m + 114) / 31; dia := ((h + l - 7 * m + 114) % 31) + 1;
  return make_date(p_ano, mes, dia);
end $$;

create or replace function public.feriado_nacional(p_dia date)
returns boolean language sql immutable as $$
  select to_char(p_dia, 'MM-DD') in ('01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25')
      or p_dia in (public.pascoa(extract(year from p_dia)::int) - 48, public.pascoa(extract(year from p_dia)::int) - 47,   -- carnaval
                   public.pascoa(extract(year from p_dia)::int) - 2,                                                         -- sexta-feira santa
                   public.pascoa(extract(year from p_dia)::int) + 60);                                                       -- Corpus Christi
$$;

create or replace function public.eh_dia_util(p_dia date)
returns boolean language sql immutable as $$
  select extract(isodow from p_dia) between 1 and 5 and not public.feriado_nacional(p_dia);
$$;

-- ---------- catálogo ----------
create table if not exists public.fis_obrigacoes (
  id            bigint generated always as identity primary key,
  nome          text not null,
  descricao     text,
  empresa       text,                                   -- livre (ex.: "Energia", "todas")
  meses         smallint[] not null default '{1,2,3,4,5,6,7,8,9,10,11,12}', -- meses de competência que geram guia
  meses_depois  smallint not null default 1 check (meses_depois between 0 and 12),
  dia           smallint not null default 20 check (dia between 1 and 31),  -- 31 = último dia do mês
  tipo_dia      text not null default 'corrido' check (tipo_dia in ('corrido', 'util')),     -- "util" = N-ésimo dia útil
  ajuste        text not null default 'antecipa' check (ajuste in ('antecipa', 'posterga')),
  tem_valor     boolean not null default true,          -- false = só entrega (declaração), sem guia a pagar
  responsavel_id uuid references public.perfis (id),
  aviso_dias    smallint not null default 5,
  ativo         boolean not null default false,
  ordem         int not null default 100,
  criado_em     timestamptz not null default now()
);

create table if not exists public.fis_guias (
  id             bigint generated always as identity primary key,
  obrigacao_id   bigint not null references public.fis_obrigacoes (id) on delete cascade,
  competencia    text not null check (competencia ~ '^\d{4}-\d{2}$'),
  vencimento     date not null,
  valor          numeric(14,2),
  situacao       text not null default 'aguardando' check (situacao in ('aguardando', 'recebida', 'conferida', 'paga', 'nao_se_aplica')),
  guia_path      text,
  guia_nome      text,
  comprovante_path text,
  comprovante_nome text,
  pago_em        date,
  observacao     text,
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  unique (obrigacao_id, competencia)
);
create index if not exists fis_guias_venc on public.fis_guias (vencimento);

create table if not exists public.fis_obrig_config (
  id      int primary key default 1 check (id = 1),
  inicio  text not null default '2026-11'             -- primeira competência gerada
);
insert into public.fis_obrig_config (id) values (1) on conflict do nothing;

alter table public.fis_obrigacoes enable row level security;
alter table public.fis_guias enable row level security;
alter table public.fis_obrig_config enable row level security;
drop policy if exists fis_obrigacoes_equipe on public.fis_obrigacoes;
create policy fis_obrigacoes_equipe on public.fis_obrigacoes for all to authenticated using ((select public.eh_equipe())) with check ((select public.eh_equipe()));
drop policy if exists fis_guias_equipe on public.fis_guias;
create policy fis_guias_equipe on public.fis_guias for all to authenticated using ((select public.eh_equipe())) with check ((select public.eh_equipe()));
drop policy if exists fis_obrig_config_equipe on public.fis_obrig_config;
create policy fis_obrig_config_equipe on public.fis_obrig_config for all to authenticated using ((select public.eh_equipe())) with check ((select public.eh_equipe()));

-- quem/quando na guia
create or replace function public.fis_guias_carimbo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := coalesce((select nome from public.perfis where id = auth.uid()), new.atualizado_por);
  if new.situacao = 'paga' and new.pago_em is null then new.pago_em := (now() at time zone 'America/Sao_Paulo')::date; end if;
  if new.situacao <> 'paga' then new.pago_em := null; end if;
  return new;
end $$;
drop trigger if exists fis_guias_carimbo on public.fis_guias;
create trigger fis_guias_carimbo before insert or update on public.fis_guias for each row execute function public.fis_guias_carimbo();

-- ---------- vencimento ----------
create or replace function public.fis_vencimento(p_comp text, p_meses_depois int, p_dia int, p_tipo text, p_ajuste text)
returns date language plpgsql immutable as $$
declare
  mes date := (p_comp || '-01')::date + make_interval(months => p_meses_depois);
  fim date := (mes + interval '1 month' - interval '1 day')::date;
  d date; n int := 0;
begin
  if p_tipo = 'util' then
    d := mes;
    loop
      if public.eh_dia_util(d) then n := n + 1; exit when n >= p_dia; end if;
      exit when d >= fim;
      d := d + 1;
    end loop;
    return d;
  end if;
  d := least(mes + (p_dia - 1), fim);
  while not public.eh_dia_util(d) loop
    d := case when p_ajuste = 'posterga' then d + 1 else d - 1 end;
  end loop;
  return d;
end $$;

-- ---------- gerar as guias (do início até o mês seguinte ao atual) ----------
create or replace function public.fis_gerar_guias()
returns int language plpgsql security definer set search_path = public as $$
declare
  ini date := ((select inicio from public.fis_obrig_config where id = 1) || '-01')::date;
  ate date := date_trunc('month', (now() at time zone 'America/Sao_Paulo')::date)::date;
  m date; r record; n int := 0; k int;
begin
  if auth.uid() is not null and not public.eh_equipe() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  for r in select * from public.fis_obrigacoes where ativo loop
    m := ini;
    while m <= ate loop
      if extract(month from m)::smallint = any (r.meses) then
        insert into public.fis_guias (obrigacao_id, competencia, vencimento, situacao)
        values (r.id, to_char(m, 'YYYY-MM'), public.fis_vencimento(to_char(m, 'YYYY-MM'), r.meses_depois, r.dia, r.tipo_dia, r.ajuste), 'aguardando')
        on conflict (obrigacao_id, competencia) do nothing;
        get diagnostics k = row_count; n := n + k;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
  end loop;
  -- regra do catálogo mudou: refaz o vencimento das guias ainda não pagas
  update public.fis_guias g set vencimento = public.fis_vencimento(g.competencia, o.meses_depois, o.dia, o.tipo_dia, o.ajuste)
    from public.fis_obrigacoes o
   where o.id = g.obrigacao_id and g.situacao not in ('paga', 'nao_se_aplica')
     and g.vencimento <> public.fis_vencimento(g.competencia, o.meses_depois, o.dia, o.tipo_dia, o.ajuste);
  return n;
end $$;
grant execute on function public.fis_gerar_guias() to authenticated, service_role;

-- ---------- bucket ----------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('fiscal-guias', 'fiscal-guias', false, 20971520)
    on conflict (id) do nothing;
  end if;
end;
$$;

-- ---------- catálogo sugerido (desligado; confira os dias com o escritório e ligue) ----------
insert into public.fis_obrigacoes (nome, descricao, meses, meses_depois, dia, tipo_dia, ajuste, tem_valor, ordem)
select * from (values
  ('DARF PIS/COFINS',          'Não cumulativo (vendas) e cumulativo (serviços)',              '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 25::smallint, 'corrido', 'antecipa', true, 10),
  ('DCTFWeb / DARF previdenciário', 'INSS da folha e retenções',                               '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 20::smallint, 'corrido', 'antecipa', true, 20),
  ('FGTS Digital',             'Guia do FGTS da folha',                                         '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 20::smallint, 'corrido', 'antecipa', true, 30),
  ('IRRF',                     'Imposto retido sobre folha, pró-labore e serviços',             '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 20::smallint, 'corrido', 'antecipa', true, 40),
  ('EFD-Reinf',                'Retenções e informações sem folha (entrega)',                   '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 15::smallint, 'corrido', 'antecipa', false, 50),
  ('EFD-Contribuições',        'PIS/COFINS (entrega, 10º dia útil do 2º mês)',                  '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 2::smallint, 10::smallint, 'util',    'antecipa', false, 60),
  ('ICMS',                     'Guia do ICMS (GR-PR)',                                          '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 10::smallint, 'corrido', 'posterga', true, 70),
  ('SPED Fiscal (EFD ICMS/IPI)', 'Entrega mensal',                                              '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 25::smallint, 'corrido', 'antecipa', false, 80),
  ('ISS',                      'ISS próprio e retido (município)',                              '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 10::smallint, 'corrido', 'posterga', true, 90),
  ('IRPJ/CSLL',                'Estimativa mensal ou trimestral (ajuste os meses)',              '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[], 1::smallint, 31::smallint, 'corrido', 'antecipa', true, 100),
  ('ECD',                      'Escrituração contábil digital (anual)',                         '{12}'::smallint[],                          5::smallint, 31::smallint, 'corrido', 'antecipa', false, 110),
  ('ECF',                      'Escrituração contábil fiscal (anual)',                          '{12}'::smallint[],                          7::smallint, 31::smallint, 'corrido', 'antecipa', false, 120)
) v(nome, descricao, meses, meses_depois, dia, tipo_dia, ajuste, tem_valor, ordem)
where not exists (select 1 from public.fis_obrigacoes);
