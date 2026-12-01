-- Pacote de pedidos (01/12/2026, doc claude/central-lz7-tipos-pedido.md do projeto ADM):
--  1) Solicitantes do portal = colaboradores da folha (quem foi desligado some da lista).
--  2) Catálogo novo de tipos (Financeiro, Fiscal, RH, ADM); os antigos saem do portal.
--  3) Validação do gestor (coordenador do setor na folha) por link pessoal, sem login; "Meus pedidos" no mesmo link.
--  4) Pedidos com valor: data prevista, A pagar → Pago, aba de valores (view pedidos_valores).
--  5) Conta de colaboradores: desconto na folha do mês seguinte (lançamento "Desconto" da folha, aparece no recibo).
--  6) Iniciação com checklist; manutenção de veículo cai na Frota.

-- ---------------------------------------------------------------- 1. setores e tipos
alter table public.setores add column if not exists planner_pessoas uuid[] not null default '{}';
alter table public.setores add column if not exists planner_todos boolean not null default false;
comment on column public.setores.planner_pessoas is 'Quem recebe no planner as tarefas dos pedidos deste setor.';
comment on column public.setores.planner_todos is 'Tarefas dos pedidos vão para o planner de toda a equipe (perfis equipe e admin).';

alter table public.tipos_pedido add column if not exists regra text
  check (regra in ('pagamento', 'reembolso', 'adiantamento', 'iniciacao', 'hotel', 'manutencao'));
alter table public.tipos_pedido add column if not exists so_cooperado boolean not null default false;
alter table public.tipos_pedido add column if not exists tem_valor boolean not null default false;
alter table public.tipos_pedido add column if not exists categoria text not null default 'FIS';  -- categoria da tarefa no planner
alter table public.tipos_pedido add column if not exists descricao text;                         -- texto de ajuda no portal

-- ---------------------------------------------------------------- 2. solicitantes = colaboradores da folha
alter table public.solicitantes add column if not exists colab_id text;
alter table public.solicitantes add column if not exists telefone text;
alter table public.solicitantes drop constraint if exists solicitantes_nome_key;
create unique index if not exists solicitantes_colab_idx on public.solicitantes (colab_id);

create or replace function public.colab_doc(p_colab_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select data from public.plat_docs where colecao = 'colab' and id = p_colab_id;
$$;
revoke all on function public.colab_doc(text) from public, anon, authenticated;

create or replace function public.solicitante_de_colab(p_id text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_data is null or coalesce(btrim(p_data->>'nome'), '') = '' then
    update public.solicitantes set ativo = false where colab_id = p_id;
    return;
  end if;
  insert into public.solicitantes (nome, colab_id, email, telefone, ativo)
  values (btrim(p_data->>'nome'), p_id,
          coalesce(nullif(btrim(p_data->>'emailCorp'), ''), nullif(btrim(p_data->>'emailPessoal'), '')),
          coalesce(nullif(btrim(p_data->>'telCorp'), ''), nullif(btrim(p_data->>'telPessoal'), '')),
          coalesce(btrim(p_data->>'desligamento'), '') = '')
  on conflict (colab_id) do update
    set nome = excluded.nome, email = excluded.email, telefone = excluded.telefone, ativo = excluded.ativo;
end;
$$;
revoke all on function public.solicitante_de_colab(text, jsonb) from public, anon, authenticated;

-- Acerta a lista inteira (roda aqui e pode ser chamada de novo pelo administrador).
create or replace function public.solicitantes_sincronizar() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select id, data from public.plat_docs where colecao = 'colab' loop
    perform public.solicitante_de_colab(r.id, r.data);
    n := n + 1;
  end loop;
  -- quem não vem da folha (lista antiga) ou foi apagado da folha sai da lista
  update public.solicitantes s set ativo = false
  where s.ativo and (s.colab_id is null
        or not exists (select 1 from public.plat_docs d where d.colecao = 'colab' and d.id = s.colab_id));
  return n;
end;
$$;
revoke all on function public.solicitantes_sincronizar() from public, anon, authenticated;
grant execute on function public.solicitantes_sincronizar() to service_role;

create or replace function public.solicitantes_gatilho() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.colecao, old.colecao) <> 'colab' then return null; end if;
  begin
    if tg_op = 'DELETE' then
      update public.solicitantes set ativo = false where colab_id = old.id;
    else
      perform public.solicitante_de_colab(new.id, new.data);
    end if;
  exception when others then
    raise warning 'solicitantes: %', sqlerrm;  -- nunca impede a gravação da folha
  end;
  return null;
end;
$$;
drop trigger if exists plat_docs_solicitantes on public.plat_docs;
create trigger plat_docs_solicitantes after insert or update or delete on public.plat_docs
  for each row execute function public.solicitantes_gatilho();

select public.solicitantes_sincronizar();

-- Gestor = coordenador do setor do colaborador (por unidade quando o setor é dividido por unidade).
create or replace function public.colab_gestor(p_colab_id text) returns text
language sql stable security definer set search_path = public as $$
  select nullif(case when s.data->>'porUnidade' = 'true'
                     then s.data->'coordenadores'->>(c.data->>'unidade')
                     else s.data->>'coordenadorId' end, '')
  from public.plat_docs c
  join lateral (select d.data from public.plat_docs d
                where d.colecao = 'setores' and lower(btrim(d.data->>'nome')) = lower(btrim(c.data->>'setor'))
                limit 1) s on true
  where c.colecao = 'colab' and c.id = p_colab_id;
$$;
revoke all on function public.colab_gestor(text) from public, anon, authenticated;
grant execute on function public.colab_gestor(text) to authenticated, service_role;

-- ---------------------------------------------------------------- 3. pedidos
alter table public.pedidos add column if not exists gestor_colab_id text;
alter table public.pedidos add column if not exists para_colab_id text;     -- quem recebe (adiantamento pedido pelo gestor/RH)
alter table public.pedidos add column if not exists valor numeric(14,2);
alter table public.pedidos add column if not exists beneficiado text;
alter table public.pedidos add column if not exists pago_em timestamptz;
alter table public.pedidos add column if not exists pago_por text;
alter table public.pedidos add column if not exists validado_em timestamptz;
alter table public.pedidos add column if not exists validado_por text;
alter table public.pedidos add column if not exists checklist jsonb not null default '[]'::jsonb;
create index if not exists pedidos_gestor_idx on public.pedidos (gestor_colab_id) where status = 'aguardando_aprovacao';

-- Correção: o gatilho de km da Frota olhava new.colab_id também nas manutenções (que não têm esse campo) e recusava a gravação.
create or replace function public.frota_km() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'frota_abastecimentos' then
    if new.colab_id is null then
      new.colab_id := public.frota_motorista_em(new.veiculo_id, new.data);
    end if;
  end if;
  if new.km is not null then
    update public.frota_veiculos set km_atual = new.km, km_atualizado_em = new.data
      where id = new.veiculo_id and (km_atual is null or km_atual < new.km);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- 4. links pessoais (gestor e "Meus pedidos")
create table if not exists public.portal_links (
  colab_id   text primary key,
  token      text not null unique,
  criado_em  timestamptz not null default now(),
  criado_por text
);
comment on table public.portal_links is 'Link pessoal de cada colaborador no portal (Meus pedidos e, se for gestor, os pedidos para validar). Só a equipe vê.';
alter table public.portal_links enable row level security;
drop policy if exists "equipe lê links do portal" on public.portal_links;
create policy "equipe lê links do portal" on public.portal_links for select to authenticated using ((select public.eh_equipe()));

create or replace function public.portal_link_de(p_colab_id text, p_trocar boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if public.colab_doc(p_colab_id) is null then raise exception 'Colaborador não encontrado' using errcode = '22023'; end if;
  if not p_trocar then
    select token into v_token from public.portal_links where colab_id = p_colab_id;
    if v_token is not null then return v_token; end if;
  end if;
  v_token := public.gerar_token();
  insert into public.portal_links (colab_id, token, criado_por)
  values (p_colab_id, v_token, (select nome from public.perfis where id = auth.uid()))
  on conflict (colab_id) do update set token = excluded.token, criado_em = now(), criado_por = excluded.criado_por;
  return v_token;
end;
$$;
revoke all on function public.portal_link_de(text, boolean) from public, anon;
grant execute on function public.portal_link_de(text, boolean) to authenticated;

-- ---------------------------------------------------------------- 5. criar pedido (com gestor, regras de cooperado e data prevista)
drop function if exists public.criar_pedido(bigint, bigint, jsonb);
create or replace function public.criar_pedido(p_tipo_id bigint, p_solicitante_id bigint, p_dados jsonb, p_prazo date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_tipo      public.tipos_pedido;
  v_solic     public.solicitantes;
  v_campo     jsonb;
  v_valor_txt text;
  v_status    public.status_pedido;
  v_protocolo text;
  v_token     text := public.gerar_token();
  v_pedido_id bigint;
  v_pessoa    text;
  v_pdoc      jsonb;
  v_gestor    text;
  v_valor     numeric;
  v_benef     text;
  v_check     jsonb := '[]'::jsonb;
  v_veiculo   uuid;
begin
  select * into v_tipo from public.tipos_pedido where id = p_tipo_id and ativo;
  if not found then raise exception 'Tipo de pedido inválido' using errcode = '22023'; end if;
  select * into v_solic from public.solicitantes where id = p_solicitante_id and ativo;
  if not found then raise exception 'Solicitante inválido' using errcode = '22023'; end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then raise exception 'Dados do formulário inválidos' using errcode = '22023'; end if;
  if length(p_dados::text) > 20000 then raise exception 'Formulário grande demais' using errcode = '22023'; end if;

  for v_campo in select * from jsonb_array_elements(v_tipo.campos) loop
    continue when v_campo->>'tipo' = 'aviso';
    v_valor_txt := btrim(coalesce(p_dados->>(v_campo->>'chave'), ''));
    if coalesce((v_campo->>'obrigatorio')::boolean, false) and v_valor_txt in ('', '[]', '{}') then
      raise exception 'Campo obrigatório: %', v_campo->>'rotulo' using errcode = '22023';
    end if;
  end loop;

  if (select count(*) from public.pedidos where solicitante_id = p_solicitante_id and criado_em > now() - interval '1 hour') >= 10
     or (select count(*) from public.pedidos where origem = 'portal' and criado_em > now() - interval '1 hour') >= 200 then
    raise exception 'Muitos pedidos em pouco tempo. Tente de novo mais tarde.' using errcode = '54000';
  end if;

  -- Quem recebe: o colaborador escolhido no pedido (adiantamento pedido pelo gestor ou RH) ou o próprio solicitante.
  v_pessoa := coalesce(nullif(p_dados->>'para_colab_id', ''), v_solic.colab_id);
  v_pdoc := public.colab_doc(v_pessoa);
  if v_tipo.so_cooperado then
    if v_pdoc is null or coalesce(v_pdoc->>'contrato', '') <> 'Cooperado' or coalesce(btrim(v_pdoc->>'desligamento'), '') <> '' then
      raise exception 'Este pedido é exclusivo para cooperados (pelo cadastro da folha).' using errcode = '22023';
    end if;
  end if;
  if v_tipo.regra = 'adiantamento' then
    if nullif(v_pdoc->>'admissao', '') is null or (v_pdoc->>'admissao')::date < current_date - 90 then
      raise exception 'O adiantamento é só para cooperados novatos (até 90 dias da entrada, pelo cadastro da folha).' using errcode = '22023';
    end if;
    if exists (select 1 from public.pedidos p join public.tipos_pedido t on t.id = p.tipo_id
               where t.regra = 'adiantamento' and coalesce(p.para_colab_id, '') = v_pessoa
                 and p.status not in ('recusado', 'cancelado')) then
      raise exception 'Esta pessoa já pediu um adiantamento.' using errcode = '22023';
    end if;
  end if;

  v_status := 'aberto';
  if v_tipo.exige_aprovacao then
    v_gestor := public.colab_gestor(v_solic.colab_id);
    if v_gestor is null then
      raise exception 'Seu setor não tem coordenador cadastrado na folha. Avise o RH para que alguém possa validar o pedido.' using errcode = '22023';
    end if;
    if v_gestor <> coalesce(v_solic.colab_id, '') then v_status := 'aguardando_aprovacao'; end if;
  end if;

  if v_tipo.tem_valor then
    v_valor_txt := replace(btrim(coalesce(p_dados->>'valor', '')), ',', '.');
    if v_valor_txt !~ '^\d+(\.\d{1,2})?$' or v_valor_txt::numeric <= 0 then
      raise exception 'Informe um valor válido.' using errcode = '22023';
    end if;
    v_valor := v_valor_txt::numeric;
    v_benef := case when v_tipo.regra = 'pagamento' then nullif(btrim(p_dados->>'beneficiado'), '')
                    else coalesce(btrim(v_pdoc->>'nome'), v_solic.nome) end;
  end if;
  if v_tipo.regra = 'iniciacao' and jsonb_typeof(p_dados->'itens') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('item', e #>> '{}', 'feito_em', null, 'feito_por', null)), '[]')
    into v_check from jsonb_array_elements(p_dados->'itens') e;
  end if;

  v_protocolo := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY') || '-' || lpad(nextval('public.protocolo_seq')::text, 5, '0');
  insert into public.pedidos (protocolo, setor_id, tipo_id, solicitante_id, dados, status, prazo, consulta_token_hash,
                              gestor_colab_id, para_colab_id, valor, beneficiado, checklist)
  values (v_protocolo, v_tipo.setor_id, v_tipo.id, v_solic.id, p_dados, v_status,
          case when v_status = 'aberto' then coalesce(p_prazo, current_date + v_tipo.prazo_dias) end,
          public.hash_token(v_token),
          case when v_tipo.exige_aprovacao then v_gestor end,
          case when v_tipo.so_cooperado or v_tipo.regra in ('reembolso', 'adiantamento') then v_pessoa end,
          v_valor, v_benef, v_check)
  returning id into v_pedido_id;

  insert into public.pedido_eventos (pedido_id, tipo, para_status, autor) values (v_pedido_id, 'criado', v_status, v_solic.nome);
  if v_tipo.exige_aprovacao and v_status = 'aberto' then
    insert into public.pedido_eventos (pedido_id, tipo, texto, autor)
    values (v_pedido_id, 'aprovacao', 'Pedido do próprio coordenador do setor: segue sem validação', 'Sistema');
  end if;

  -- Manutenção de veículo: registra no carro da Frota (placa cadastrada).
  if v_tipo.regra = 'manutencao' and coalesce(p_dados->>'placa', '') <> '' then
    select id into v_veiculo from public.frota_veiculos
    where upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(p_dados->>'placa', '[^A-Za-z0-9]', '', 'g'))
    limit 1;
    if v_veiculo is not null then
      insert into public.frota_manutencoes (veiculo_id, data, tipo, descricao, alterado_por)
      values (v_veiculo, current_date, case when p_dados->>'motivo' ilike '%revis%' then 'Revisão' else 'Outro' end,
              'Pedido ' || v_protocolo || ': ' || coalesce(p_dados->>'motivo', ''), v_solic.nome);
    end if;
  end if;

  return jsonb_build_object(
    'pedido_id', v_pedido_id, 'protocolo', v_protocolo, 'token_consulta', v_token, 'status', v_status,
    'setor_email', (select email_responsavel from public.setores where id = v_tipo.setor_id),
    'solicitante_email', v_solic.email,
    'gestor', case when v_status = 'aguardando_aprovacao' then (select nome from public.solicitantes where colab_id = v_gestor) end,
    'aprovacao', null);
end;
$$;
revoke all on function public.criar_pedido(bigint, bigint, jsonb, date) from public, anon, authenticated;
grant execute on function public.criar_pedido(bigint, bigint, jsonb, date) to service_role;

-- ---------------------------------------------------------------- 6. opções do portal
create or replace function public.portal_opcoes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'setores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by ordem), '[]') from public.setores
                where exists (select 1 from public.tipos_pedido t where t.setor_id = setores.id and t.ativo)),
    'tipos', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', id, 'setor_id', setor_id, 'nome', nome, 'exige_aprovacao', exige_aprovacao, 'campos', campos,
                'regra', regra, 'so_cooperado', so_cooperado, 'descricao', descricao, 'prazo_dias', prazo_dias) order by setor_id, ordem), '[]')
              from public.tipos_pedido where ativo),
    -- só o necessário: nome, se é cooperado e o fim da chave Pix (a chave inteira o servidor completa)
    'solicitantes', (select coalesce(jsonb_agg(jsonb_build_object(
                       'id', s.id, 'nome', s.nome,
                       'cooperado', coalesce(d.data->>'contrato', '') = 'Cooperado',
                       'pix_fim', case when length(btrim(coalesce(d.data->>'pixChave', ''))) >= 4
                                       then right(btrim(d.data->>'pixChave'), 4) end) order by s.nome), '[]')
                     from public.solicitantes s left join public.plat_docs d on d.colecao = 'colab' and d.id = s.colab_id
                     where s.ativo),
    'placas', (select coalesce(jsonb_agg(jsonb_build_object('placa', placa, 'modelo', modelo) order by placa), '[]')
               from public.frota_veiculos)
  );
$$;
revoke all on function public.portal_opcoes() from public, anon, authenticated;
grant execute on function public.portal_opcoes() to service_role;

-- Dados do colaborador que o servidor do portal usa para completar o pedido (Pix, CPF): nunca vão ao navegador.
create or replace function public.portal_colab(p_solicitante_id bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nome', s.nome, 'colab_id', s.colab_id, 'cpf', d.data->>'cpf',
                            'pix', nullif(btrim(coalesce(d.data->>'pixChave', '')), ''), 'pix_tipo', d.data->>'pixTipo')
  from public.solicitantes s left join public.plat_docs d on d.colecao = 'colab' and d.id = s.colab_id
  where s.id = p_solicitante_id and s.ativo;
$$;
revoke all on function public.portal_colab(bigint) from public, anon, authenticated;
grant execute on function public.portal_colab(bigint) to service_role;

-- Sugestões do portal (beneficiados já usados e projetos do Flow), só a partir de algumas letras.
create or replace function public.portal_sugestoes(p_fonte text, p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := btrim(coalesce(p_q, ''));
begin
  if p_fonte = 'beneficiado' and length(v_q) >= 2 then
    return (select coalesce(jsonb_agg(b), '[]') from (
      select distinct on (lower(beneficiado)) beneficiado as b from public.pedidos
      where beneficiado ilike replace(replace(v_q, '%', ''), '_', '') || '%' order by lower(beneficiado), criado_em desc limit 8) x);
  elsif p_fonte = 'projeto' and length(v_q) >= 4 then
    return (select coalesce(jsonb_agg(r), '[]') from (
      select distinct on (codigo_projeto) codigo_projeto || coalesce(' - ' || nullif(bruto->'cliente'->>'apelido', ''), '') as r
      from public.pedidos_venda
      where codigo_projeto ilike replace(replace(v_q, '%', ''), '_', '') || '%' order by codigo_projeto limit 8) x);
  end if;
  return '[]'::jsonb;
end;
$$;
revoke all on function public.portal_sugestoes(text, text) from public, anon, authenticated;
grant execute on function public.portal_sugestoes(text, text) to service_role;

-- ---------------------------------------------------------------- 7. Meus pedidos e validação pelo link pessoal
create or replace function public.portal_meus(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  with eu as (select l.colab_id, s.id as solic_id, coalesce(s.nome, d.data->>'nome') as nome
              from public.portal_links l
              left join public.solicitantes s on s.colab_id = l.colab_id
              left join public.plat_docs d on d.colecao = 'colab' and d.id = l.colab_id
              where l.token = p_token and length(coalesce(p_token, '')) >= 32)
  select jsonb_build_object(
    'nome', eu.nome,
    'eh_gestor', exists (select 1 from public.plat_docs d where d.colecao = 'setores'
                         and (d.data->>'coordenadorId' = eu.colab_id
                              or exists (select 1 from jsonb_each_text(coalesce(d.data->'coordenadores', '{}')) c where c.value = eu.colab_id))),
    'meus', (select coalesce(jsonb_agg(jsonb_build_object(
               'protocolo', p.protocolo, 'tipo', t.nome, 'setor', st.nome, 'status', p.status, 'prazo', p.prazo,
               'criado_em', p.criado_em, 'pago_em', p.pago_em, 'valor', p.valor,
               'ultima', (select e.texto from public.pedido_eventos e where e.pedido_id = p.id and e.visivel_solicitante
                          and e.tipo in ('comentario', 'aprovacao') and e.texto is not null order by e.criado_em desc limit 1))
               order by p.criado_em desc), '[]')
             from (select * from public.pedidos where solicitante_id = eu.solic_id or para_colab_id = eu.colab_id
                   order by criado_em desc limit 100) p
             join public.tipos_pedido t on t.id = p.tipo_id join public.setores st on st.id = p.setor_id),
    'validar', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', p.id, 'protocolo', p.protocolo, 'tipo', t.nome, 'solicitante', s.nome, 'criado_em', p.criado_em,
                  'campos', t.campos, 'dados', p.dados) order by p.criado_em), '[]')
                from public.pedidos p join public.tipos_pedido t on t.id = p.tipo_id
                left join public.solicitantes s on s.id = p.solicitante_id
                where p.gestor_colab_id = eu.colab_id and p.status = 'aguardando_aprovacao'),
    'validados', (select coalesce(jsonb_agg(jsonb_build_object(
                    'protocolo', p.protocolo, 'tipo', t.nome, 'solicitante', s.nome, 'status', p.status,
                    'validado_em', coalesce(p.validado_em, p.atualizado_em)) order by coalesce(p.validado_em, p.atualizado_em) desc), '[]')
                  from (select * from public.pedidos where gestor_colab_id = eu.colab_id and status <> 'aguardando_aprovacao'
                        order by coalesce(validado_em, atualizado_em) desc limit 20) p
                  join public.tipos_pedido t on t.id = p.tipo_id left join public.solicitantes s on s.id = p.solicitante_id)
  ) from eu;
$$;
revoke all on function public.portal_meus(text) from public, anon, authenticated;
grant execute on function public.portal_meus(text) to service_role;

create or replace function public.portal_validar(p_token text, p_pedido_id bigint, p_decisao text, p_motivo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_colab text; v_nome text; v_p public.pedidos; v_prazo smallint;
begin
  select l.colab_id, coalesce(s.nome, 'Gestor') into v_colab, v_nome
  from public.portal_links l left join public.solicitantes s on s.colab_id = l.colab_id
  where l.token = p_token and length(coalesce(p_token, '')) >= 32;
  if v_colab is null then raise exception 'Link inválido. Peça um link novo à equipe da central.' using errcode = '22023'; end if;
  select * into v_p from public.pedidos where id = p_pedido_id for update;
  if not found or v_p.gestor_colab_id is distinct from v_colab then raise exception 'Pedido não encontrado' using errcode = '22023'; end if;
  if v_p.status <> 'aguardando_aprovacao' then raise exception 'Este pedido já foi validado ou recusado.' using errcode = '22023'; end if;
  if p_decisao = 'validar' then
    select prazo_dias into v_prazo from public.tipos_pedido where id = v_p.tipo_id;
    update public.pedidos set status = 'aberto', prazo = current_date + v_prazo, validado_em = now(), validado_por = v_nome where id = p_pedido_id;
    insert into public.pedido_eventos (pedido_id, tipo, texto, autor) values (p_pedido_id, 'aprovacao', 'Validado pelo gestor', v_nome);
  elsif p_decisao = 'recusar' then
    if coalesce(btrim(p_motivo), '') = '' then raise exception 'Escreva o motivo da recusa.' using errcode = '22023'; end if;
    update public.pedidos set status = 'recusado', validado_em = now(), validado_por = v_nome where id = p_pedido_id;
    insert into public.pedido_eventos (pedido_id, tipo, texto, autor)
    values (p_pedido_id, 'aprovacao', 'Recusado pelo gestor: ' || left(btrim(p_motivo), 2000), v_nome);
  else
    raise exception 'Decisão inválida' using errcode = '22023';
  end if;
  return jsonb_build_object('pedido_id', p_pedido_id, 'decisao', p_decisao);
end;
$$;
revoke all on function public.portal_validar(text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.portal_validar(text, bigint, text, text) to service_role;

-- ---------------------------------------------------------------- 8. conta de colaboradores (desconto na folha)
create table if not exists public.conta_colab (
  id                  uuid primary key default gen_random_uuid(),
  colab_id            text not null,
  nome                text not null,
  valor               numeric(12,2) not null check (valor > 0),
  motivo              text not null check (btrim(motivo) <> ''),
  parcelas            smallint not null default 1 check (parcelas between 1 and 24),
  competencia_inicial text not null check (competencia_inicial ~ '^\d{4}-\d{2}$'),
  origem              text not null default 'manual' check (origem in ('manual', 'adiantamento')),
  pedido_id           bigint references public.pedidos (id) on delete set null,
  cancelado_em        timestamptz,
  criado_por          text,
  criado_em           timestamptz not null default now(),
  alterado_por        text,
  alterado_em         timestamptz
);
create table if not exists public.conta_colab_parcelas (
  conta_id    uuid not null references public.conta_colab (id) on delete cascade,
  numero      smallint not null,
  competencia text not null check (competencia ~ '^\d{4}-\d{2}$'),
  valor       numeric(12,2) not null,
  primary key (conta_id, numero)
);
create index if not exists conta_colab_parcelas_comp on public.conta_colab_parcelas (competencia);
alter table public.conta_colab enable row level security;
alter table public.conta_colab_parcelas enable row level security;
drop policy if exists "equipe lê conta de colaboradores" on public.conta_colab;
create policy "equipe lê conta de colaboradores" on public.conta_colab for select to authenticated using ((select public.eh_equipe()));
drop policy if exists "equipe lê parcelas da conta" on public.conta_colab_parcelas;
create policy "equipe lê parcelas da conta" on public.conta_colab_parcelas for select to authenticated using ((select public.eh_equipe()));
grant select on public.conta_colab, public.conta_colab_parcelas to authenticated;

create or replace function public.folha_fechada(p_comp text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plat_docs where colecao = 'folhas' and id = p_comp and data->>'status' = 'fechada');
$$;
grant execute on function public.folha_fechada(text) to authenticated;

-- Reescreve na folha do mês os descontos "Conta de colaboradores" (os outros lançamentos da linha ficam como estão).
create or replace function public.conta_colab_refletir(p_comp text) returns void
language plpgsql security definer set search_path = public as $$
declare v_doc jsonb; v_linhas jsonb; v_desej jsonb; k text; v_ex jsonb;
begin
  if public.folha_fechada(p_comp) then return; end if;
  select coalesce(jsonb_object_agg(colab_id, itens), '{}'::jsonb) into v_desej from (
    select c.colab_id, jsonb_agg(jsonb_build_object(
             'tipo', 'D',
             'desc', c.motivo || case when c.parcelas > 1 then ' (parcela ' || p.numero || '/' || c.parcelas || ')' else '' end,
             'valor', p.valor, 'origem', 'Conta de colaboradores', 'contaId', c.id::text || '-' || p.numero)
           order by c.criado_em, p.numero) as itens
    from public.conta_colab c join public.conta_colab_parcelas p on p.conta_id = c.id
    where p.competencia = p_comp and c.cancelado_em is null
    group by c.colab_id) x;

  select data into v_doc from public.plat_docs where colecao = 'folhas' and id = p_comp for update;
  if v_doc is null then
    if v_desej = '{}'::jsonb then return; end if;
    v_doc := jsonb_build_object('competencia', p_comp, 'status', 'aberta', 'linhas', '{}'::jsonb,
                                'criadoEm', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    insert into public.plat_docs (colecao, id, data) values ('folhas', p_comp, v_doc);
  end if;
  v_linhas := coalesce(v_doc->'linhas', '{}'::jsonb);
  for k in select jsonb_object_keys(v_linhas) loop
    v_ex := coalesce(v_linhas->k->'extras', '[]'::jsonb);
    if jsonb_typeof(v_ex) = 'array' and exists (select 1 from jsonb_array_elements(v_ex) e where e->>'origem' = 'Conta de colaboradores') then
      v_linhas := jsonb_set(v_linhas, array[k, 'extras'],
        (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(v_ex) e where e->>'origem' is distinct from 'Conta de colaboradores'));
    end if;
  end loop;
  for k in select jsonb_object_keys(v_desej) loop
    if v_linhas ? k and jsonb_typeof(v_linhas->k) = 'object' then
      v_linhas := jsonb_set(v_linhas, array[k, 'extras'], coalesce(v_linhas->k->'extras', '[]'::jsonb) || (v_desej->k));
    else
      v_linhas := v_linhas || jsonb_build_object(k, jsonb_build_object('extras', v_desej->k));
    end if;
  end loop;
  update public.plat_docs set data = jsonb_set(data, '{linhas}', v_linhas), atualizado_em = now()
  where colecao = 'folhas' and id = p_comp;
end;
$$;
revoke all on function public.conta_colab_refletir(text) from public, anon, authenticated;

create or replace function public.conta_colab_gravar_parcelas(p_id uuid, p_valor numeric, p_parcelas int, p_comp text) returns void
language plpgsql security definer set search_path = public as $$
declare i int; v_comp text; v_parte numeric := round(p_valor / p_parcelas, 2); v_soma numeric := 0;
begin
  for i in 1..p_parcelas loop
    v_comp := to_char((p_comp || '-01')::date + make_interval(months => i - 1), 'YYYY-MM');
    if public.folha_fechada(v_comp) then
      raise exception 'A folha de % já está fechada. Escolha um mês depois dela.', to_char((v_comp || '-01')::date, 'MM/YYYY') using errcode = '22023';
    end if;
    insert into public.conta_colab_parcelas (conta_id, numero, competencia, valor)
    values (p_id, i, v_comp, case when i = p_parcelas then p_valor - v_soma else v_parte end);
    v_soma := v_soma + v_parte;
  end loop;
end;
$$;
revoke all on function public.conta_colab_gravar_parcelas(uuid, numeric, int, text) from public, anon, authenticated;

create or replace function public.conta_colab_salvar(p_id uuid, p_colab_id text, p_valor numeric, p_motivo text, p_parcelas int, p_competencia text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_nome text; v_id uuid := p_id; v_quem text; v_comps text[]; c text;
begin
  if not public.fin_pode_editar() then raise exception 'sem permissão' using errcode = '42501'; end if;
  v_quem := (select nome from public.perfis where id = auth.uid());
  select btrim(data->>'nome') into v_nome from public.plat_docs where colecao = 'colab' and id = p_colab_id;
  if v_nome is null then raise exception 'Escolha o colaborador.' using errcode = '22023'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.' using errcode = '22023'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo.' using errcode = '22023'; end if;
  if p_parcelas is null or p_parcelas < 1 or p_parcelas > 24 then raise exception 'Parcelas: de 1 a 24.' using errcode = '22023'; end if;
  if p_competencia !~ '^\d{4}-\d{2}$' then raise exception 'Competência inválida.' using errcode = '22023'; end if;

  if v_id is not null then
    perform 1 from public.conta_colab where id = v_id and cancelado_em is null for update;
    if not found then raise exception 'Lançamento não encontrado.' using errcode = '22023'; end if;
    if exists (select 1 from public.conta_colab_parcelas where conta_id = v_id and public.folha_fechada(competencia)) then
      raise exception 'Este desconto já saiu numa folha fechada e não pode mais ser alterado.' using errcode = '22023';
    end if;
    select array_agg(distinct competencia) into v_comps from public.conta_colab_parcelas where conta_id = v_id;
    delete from public.conta_colab_parcelas where conta_id = v_id;
    update public.conta_colab set colab_id = p_colab_id, nome = v_nome, valor = p_valor, motivo = btrim(p_motivo),
           parcelas = p_parcelas, competencia_inicial = p_competencia, alterado_por = v_quem, alterado_em = now()
    where id = v_id;
  else
    insert into public.conta_colab (colab_id, nome, valor, motivo, parcelas, competencia_inicial, criado_por)
    values (p_colab_id, v_nome, p_valor, btrim(p_motivo), p_parcelas, p_competencia, v_quem) returning id into v_id;
  end if;
  perform public.conta_colab_gravar_parcelas(v_id, p_valor, p_parcelas, p_competencia);
  for c in select distinct x from unnest(coalesce(v_comps, '{}') ||
             array(select competencia from public.conta_colab_parcelas where conta_id = v_id)) x loop
    perform public.conta_colab_refletir(c);
  end loop;
  return v_id;
end;
$$;
revoke all on function public.conta_colab_salvar(uuid, text, numeric, text, int, text) from public, anon;
grant execute on function public.conta_colab_salvar(uuid, text, numeric, text, int, text) to authenticated;

create or replace function public.conta_colab_cancelar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_comps text[]; c text;
begin
  if not public.fin_pode_editar() then raise exception 'sem permissão' using errcode = '42501'; end if;
  perform 1 from public.conta_colab where id = p_id and cancelado_em is null for update;
  if not found then raise exception 'Lançamento não encontrado.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_colab_parcelas where conta_id = p_id and public.folha_fechada(competencia)) then
    raise exception 'Este desconto já saiu numa folha fechada e não pode mais ser cancelado.' using errcode = '22023';
  end if;
  select array_agg(distinct competencia) into v_comps from public.conta_colab_parcelas where conta_id = p_id;
  delete from public.conta_colab_parcelas where conta_id = p_id;
  update public.conta_colab set cancelado_em = now(), alterado_por = (select nome from public.perfis where id = auth.uid()), alterado_em = now()
  where id = p_id;
  foreach c in array coalesce(v_comps, '{}') loop perform public.conta_colab_refletir(c); end loop;
end;
$$;
revoke all on function public.conta_colab_cancelar(uuid) from public, anon;
grant execute on function public.conta_colab_cancelar(uuid) to authenticated;

-- ---------------------------------------------------------------- 9. pago e checklist
create or replace function public.pedido_marcar_pago(p_id bigint, p_pago boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_p public.pedidos; v_t public.tipos_pedido; v_quem text; v_conta uuid; v_comp text; c text;
begin
  if not public.fin_pode_editar() then raise exception 'sem permissão' using errcode = '42501'; end if;
  v_quem := (select nome from public.perfis where id = auth.uid());
  select * into v_p from public.pedidos where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = '22023'; end if;
  select * into v_t from public.tipos_pedido where id = v_p.tipo_id;
  if not v_t.tem_valor or v_p.valor is null then raise exception 'Este pedido não tem valor a pagar.' using errcode = '22023'; end if;
  if p_pago then
    if v_p.pago_em is not null then return; end if;
    if v_p.status in ('aguardando_aprovacao', 'recusado', 'cancelado') then
      raise exception 'Pedido % não pode ser marcado como pago.', lower(replace(v_p.status::text, '_', ' ')) using errcode = '22023';
    end if;
    update public.pedidos set pago_em = now(), pago_por = v_quem, status = 'concluido',
           responsavel_id = coalesce(responsavel_id, auth.uid()) where id = p_id;
    insert into public.pedido_eventos (pedido_id, tipo, texto, autor) values (p_id, 'comentario', 'Pago', v_quem);
    if v_t.regra = 'adiantamento' and v_p.para_colab_id is not null then
      v_comp := to_char(date_trunc('month', (now() at time zone 'America/Sao_Paulo')::date) + interval '1 month', 'YYYY-MM');
      insert into public.conta_colab (colab_id, nome, valor, motivo, parcelas, competencia_inicial, origem, pedido_id, criado_por)
      values (v_p.para_colab_id, coalesce(v_p.beneficiado, 'Colaborador'), v_p.valor, 'Adiantamento ' || v_p.protocolo, 1, v_comp,
              'adiantamento', p_id, v_quem)
      returning id into v_conta;
      perform public.conta_colab_gravar_parcelas(v_conta, v_p.valor, 1, v_comp);
      perform public.conta_colab_refletir(v_comp);
    end if;
  else
    if v_p.pago_em is null then return; end if;
    for v_conta in select id from public.conta_colab where pedido_id = p_id and cancelado_em is null loop
      if exists (select 1 from public.conta_colab_parcelas where conta_id = v_conta and public.folha_fechada(competencia)) then
        raise exception 'O desconto deste adiantamento já saiu numa folha fechada; não dá para desmarcar.' using errcode = '22023';
      end if;
      for c in select distinct competencia from public.conta_colab_parcelas where conta_id = v_conta loop
        delete from public.conta_colab_parcelas where conta_id = v_conta and competencia = c;
        perform public.conta_colab_refletir(c);
      end loop;
      update public.conta_colab set cancelado_em = now(), alterado_por = v_quem, alterado_em = now() where id = v_conta;
    end loop;
    update public.pedidos set pago_em = null, pago_por = null, status = 'em_andamento' where id = p_id;
    insert into public.pedido_eventos (pedido_id, tipo, texto, autor, visivel_solicitante)
    values (p_id, 'comentario', 'Pagamento desmarcado', v_quem, false);
  end if;
end;
$$;
revoke all on function public.pedido_marcar_pago(bigint, boolean) from public, anon;
grant execute on function public.pedido_marcar_pago(bigint, boolean) to authenticated;

create or replace function public.pedido_checklist_marcar(p_id bigint, p_item text, p_feito boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_novo jsonb; v_quem text;
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  v_quem := (select nome from public.perfis where id = auth.uid());
  select coalesce(jsonb_agg(case when e->>'item' = p_item
           then e || jsonb_build_object('feito_em', case when p_feito then to_jsonb(now()) else 'null'::jsonb end,
                                        'feito_por', case when p_feito then to_jsonb(v_quem) else 'null'::jsonb end)
           else e end), '[]'::jsonb)
  into v_novo from public.pedidos p, jsonb_array_elements(p.checklist) e where p.id = p_id;
  update public.pedidos set checklist = v_novo where id = p_id;
  return v_novo;
end;
$$;
revoke all on function public.pedido_checklist_marcar(bigint, text, boolean) from public, anon;
grant execute on function public.pedido_checklist_marcar(bigint, text, boolean) to authenticated;

-- ---------------------------------------------------------------- 10. aba de valores
create or replace view public.pedidos_valores with (security_invoker = true) as
select p.id, p.protocolo, p.status, p.prazo, p.criado_em, p.pago_em, p.pago_por, p.valor, p.beneficiado,
       t.nome as tipo, t.regra, s.nome as solicitante, s.colab_id as solicitante_colab, p.para_colab_id,
       coalesce(nullif(btrim(cp.data->>'centroCusto'), ''), nullif(btrim(cs.data->>'centroCusto'), '')) as centro_custo,
       exists (select 1 from public.pedidos o
               where o.id <> p.id and o.valor = p.valor and lower(btrim(o.beneficiado)) = lower(btrim(p.beneficiado))
                 and (o.criado_em at time zone 'America/Sao_Paulo')::date = (p.criado_em at time zone 'America/Sao_Paulo')::date
                 and o.status not in ('recusado', 'cancelado')) as duplicado
from public.pedidos p
join public.tipos_pedido t on t.id = p.tipo_id
left join public.solicitantes s on s.id = p.solicitante_id
left join public.plat_docs cs on cs.colecao = 'colab' and cs.id = s.colab_id
left join public.plat_docs cp on cp.colecao = 'colab' and cp.id = p.para_colab_id
where t.tem_valor and p.valor is not null;
grant select on public.pedidos_valores to authenticated;

-- ---------------------------------------------------------------- 11. catálogo novo
insert into public.setores (id, nome, ordem) values ('financeiro', 'Financeiro', 1), ('fiscal', 'Fiscal', 2), ('rh', 'RH', 3), ('adm', 'ADM', 4)
on conflict (id) do nothing;
create or replace function pg_temp.tipo(p_setor text, p_nome text, p_antigos text[], p_aprov boolean, p_prazo int, p_ordem int,
                                        p_regra text, p_coop boolean, p_valor boolean, p_cat text, p_desc text, p_campos jsonb)
returns void language plpgsql as $$
declare v_id bigint;
begin
  select id into v_id from public.tipos_pedido where setor_id = p_setor and nome = any(p_antigos || p_nome)
  order by (nome = p_nome) desc, id limit 1;
  if v_id is null then
    insert into public.tipos_pedido (setor_id, nome, exige_aprovacao, prazo_dias, ordem, regra, so_cooperado, tem_valor, categoria, descricao, campos, ativo)
    values (p_setor, p_nome, p_aprov, p_prazo, p_ordem, p_regra, p_coop, p_valor, p_cat, p_desc, p_campos, true);
  else
    update public.tipos_pedido set nome = p_nome, exige_aprovacao = p_aprov, prazo_dias = p_prazo, ordem = p_ordem, regra = p_regra,
           so_cooperado = p_coop, tem_valor = p_valor, categoria = p_cat, descricao = p_desc, campos = p_campos, ativo = true
    where id = v_id;
  end if;
end;
$$;

select pg_temp.tipo('financeiro', 'Solicitação de Pagamento', '{"Solicitação de pagamento"}', false, 1, 1, 'pagamento', false, true, 'CP',
  'Feita até as 14h, é paga no mesmo dia; depois disso, no próximo dia útil.', '[
  {"chave":"valor","rotulo":"Valor (R$)","tipo":"numero","obrigatorio":true},
  {"chave":"beneficiado","rotulo":"Beneficiado","tipo":"sugestao","fonte":"beneficiado","obrigatorio":true},
  {"chave":"pix","rotulo":"Chave Pix","tipo":"pix","obrigatorio":true},
  {"chave":"projeto","rotulo":"Projeto e obra","tipo":"sugestao","fonte":"projeto","obrigatorio":true},
  {"chave":"descricao","rotulo":"Descrição","tipo":"texto_longo","obrigatorio":true}]');

select pg_temp.tipo('financeiro', 'Reembolso de Despesas | EXCLUSIVO PARA COOPERADOS', '{"Reembolso de despesa"}', false, 30, 2, 'reembolso', true, true, 'CP',
  'Pode ser pedido a qualquer momento: o reembolso cai sempre no 5º dia útil do mês seguinte.', '[
  {"chave":"valor","rotulo":"Valor (R$)","tipo":"numero","obrigatorio":true},
  {"chave":"pix","rotulo":"Chave Pix","tipo":"pix","cadastro":true,"obrigatorio":true},
  {"chave":"descricao","rotulo":"Descrição da despesa","tipo":"texto_longo","obrigatorio":true},
  {"chave":"comprovante","rotulo":"Comprovante","tipo":"arquivo","obrigatorio":true}]');

select pg_temp.tipo('financeiro', 'Adiantamento COOPERADOS', '{"Adiantamento"}', false, 3, 3, 'adiantamento', true, true, 'CP',
  'Só para cooperados novatos. Cai em até 3 dias úteis. Pode ser pedido pelo próprio cooperado, pelo RH ou pelo gestor.', '[
  {"chave":"aviso","rotulo":"O valor solicitado é descontado na folha do mês seguinte.","tipo":"aviso"},
  {"chave":"para_colab_id","rotulo":"Cooperado que vai receber","tipo":"colaborador","filtro":"cooperado","obrigatorio":true},
  {"chave":"valor","rotulo":"Valor (R$)","tipo":"numero","padrao":"350","obrigatorio":true},
  {"chave":"pix","rotulo":"Chave Pix","tipo":"pix","cadastro":true,"de":"para_colab_id","obrigatorio":true}]');

select pg_temp.tipo('financeiro', 'Tarefas Financeiras', '{}', false, 2, 4, null, false, false, 'CR', null, '[
  {"chave":"tarefa","rotulo":"Tipo de tarefa","tipo":"lista","opcoes":["Emissão ou edição de boletos","Acordo de Pagamento","Outro"],"outro":true,"obrigatorio":true},
  {"chave":"descricao","rotulo":"Descrição da tarefa","tipo":"texto_longo","obrigatorio":true},
  {"chave":"card","rotulo":"Nome do card","tipo":"texto","obrigatorio":true}]');

select pg_temp.tipo('fiscal', 'Emissão de nota fiscal', '{}', false, 2, 1, null, false, false, 'FIS', null, '[
  {"chave":"tipo_nota","rotulo":"Tipo de nota","tipo":"lista","opcoes":["NF-e de produto","NFS-e de serviço"],"obrigatorio":true},
  {"chave":"card","rotulo":"Nome do card","tipo":"texto","obrigatorio":true},
  {"chave":"af","rotulo":"Documento da AF (se necessário)","tipo":"arquivo","obrigatorio":false},
  {"chave":"particularidades","rotulo":"Particularidades","tipo":"texto_longo","obrigatorio":false}]');

select pg_temp.tipo('fiscal', 'XML/PDF do documento', '{"XML ou PDF de uma nota"}', false, 1, 2, null, false, false, 'FIS', null, '[
  {"chave":"card","rotulo":"Nome do card","tipo":"texto","obrigatorio":true},
  {"chave":"tipo_doc","rotulo":"Tipo de documento","tipo":"lista","opcoes":["XML","DANFE"],"obrigatorio":true},
  {"chave":"obs","rotulo":"Observação","tipo":"texto","obrigatorio":false}]');

select pg_temp.tipo('rh', 'Declaração ou documento', '{}', false, 3, 1, null, false, false, 'RH', null, '[
  {"chave":"descricao","rotulo":"O que você precisa","tipo":"texto_longo","obrigatorio":true}]');

select pg_temp.tipo('adm', 'Compras', '{"Compra ou contratação de serviço"}', true, 5, 1, null, false, false, 'FIS',
  'Uso e consumo. Segue para a equipe depois que o gestor do seu setor validar.', '[
  {"chave":"produto","rotulo":"Produto a ser comprado","tipo":"texto_longo","obrigatorio":true},
  {"chave":"urgencia","rotulo":"Urgência","tipo":"lista","opcoes":["Urgente, preciso pra agora","Para esta semana","Dá pra esperar"],"obrigatorio":true},
  {"chave":"link","rotulo":"Link de sugestão","tipo":"texto","obrigatorio":true}]');

select pg_temp.tipo('adm', 'Contratação de serviço', '{}', true, 5, 2, null, false, false, 'FIS',
  'Segue para a equipe depois que o gestor do seu setor validar.', '[
  {"chave":"servico","rotulo":"Serviço a contratar","tipo":"texto_longo","obrigatorio":true},
  {"chave":"urgencia","rotulo":"Urgência","tipo":"lista","opcoes":["Urgente, preciso pra agora","Para esta semana","Dá pra esperar"],"obrigatorio":true},
  {"chave":"link","rotulo":"Link de sugestão","tipo":"texto","obrigatorio":true}]');

select pg_temp.tipo('adm', 'Manutenção de veículo ou equipamento', '{}', false, 3, 3, 'manutencao', false, false, 'FIS', null, '[
  {"chave":"placa","rotulo":"Veículo (se for carro)","tipo":"placa","obrigatorio":false},
  {"chave":"motivo","rotulo":"Motivo da manutenção","tipo":"texto_longo","obrigatorio":true}]');

select pg_temp.tipo('adm', 'Iniciação', '{"Notebook, celular ou acesso a sistema"}', false, 3, 4, 'iniciacao', false, false, 'FIS',
  'Para o gestor que vai receber uma pessoa nova: marque tudo o que ela vai precisar.', '[
  {"chave":"nome_novo","rotulo":"Nome da pessoa nova","tipo":"texto","obrigatorio":true},
  {"chave":"itens","rotulo":"O que ela vai precisar","tipo":"multipla","opcoes":["Notebook","Celular","Chip","Acesso ao sistema"],"obrigatorio":true},
  {"chave":"inicio","rotulo":"Data de início","tipo":"data","obrigatorio":true},
  {"chave":"obs","rotulo":"Observações (ex.: quais sistemas)","tipo":"texto_longo","obrigatorio":false}]');

select pg_temp.tipo('adm', 'Reserva de hotel', '{"Documento da empresa"}', false, 3, 5, 'hotel', false, false, 'FIS', null, '[
  {"chave":"entrada","rotulo":"Entrada (1ª diária)","tipo":"data","obrigatorio":true},
  {"chave":"saida","rotulo":"Saída","tipo":"data","obrigatorio":true},
  {"chave":"hospedes","rotulo":"Quem vai ficar no hotel","tipo":"hospedes","obrigatorio":true},
  {"chave":"cidade","rotulo":"Cidade","tipo":"texto","obrigatorio":true},
  {"chave":"motivo","rotulo":"Motivo (ex.: prospecção, viagem longa)","tipo":"texto_longo","obrigatorio":true}]');

-- Tipos antigos: saem do portal (apaga se nunca foram usados).
delete from public.tipos_pedido t
where (t.setor_id, t.nome) in (('financeiro', 'Segunda via de boleto ou comprovante'), ('financeiro', 'Cadastro de fornecedor'),
                               ('fiscal', 'Autorização de faturamento (AF)'), ('fiscal', 'Cancelamento ou carta de correção'),
                               ('rh', 'Abertura de vaga'), ('rh', 'Substituição de quem saiu'))
  and not exists (select 1 from public.pedidos p where p.tipo_id = t.id);
update public.tipos_pedido set ativo = false
where (setor_id, nome) in (('financeiro', 'Segunda via de boleto ou comprovante'), ('financeiro', 'Cadastro de fornecedor'),
                           ('fiscal', 'Autorização de faturamento (AF)'), ('fiscal', 'Cancelamento ou carta de correção'),
                           ('rh', 'Abertura de vaga'), ('rh', 'Substituição de quem saiu'));

-- Quem recebe as tarefas no planner: Financeiro e Fiscal = Stephany e Victor; ADM = toda a equipe.
update public.setores set planner_pessoas = coalesce((
  select array_agg(id) from public.perfis
  where ativo and papel <> 'obras' and (nome ilike 'stephany%' or nome ilike 'stefany%' or nome ilike 'victor%' or nome ilike 'vitor%')), '{}')
where id in ('financeiro', 'fiscal') and planner_pessoas = '{}';
update public.setores set planner_todos = true where id = 'adm';

drop policy if exists "equipe edita setores" on public.setores;
create policy "equipe edita setores" on public.setores for update to authenticated
  using ((select public.eh_equipe())) with check ((select public.eh_equipe()));
