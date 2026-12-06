-- Pacote de 06/12/2026, parte 2 (RH).
-- 1) Comissão entra na folha quando o mês é fechado nas Comissões (decisão do usuário: só no fechamento; outubro e novembro
--    ficam como estão, anexados por PDF). Mesmo formato da leitura do recibo em PDF (plataforma.js, "Anexar recibos de comissão"):
--    linhas[colab].comissoes recebe um item {origem:'comissoes', importado:true, valor = comissão das vendas, linhasRec, vendas,
--    coopTaxa (cooperado)} e o bônus e os lançamentos viram extras C/D com origem "Comissões (Central)". Recibo, rateio e planilha
--    do Flow da folha saem como já saem com o PDF. Fechar de novo (depois de reabrir e corrigir) substitui; folha fechada não muda.
--    Pessoa das Comissões sem colaborador ligado (colab_id) fica de fora e aparece em com_folha_envios.

create table if not exists public.com_folha_envios (
  competencia text primary key,
  enviado_em  timestamptz not null default now(),
  pessoas     int not null default 0,
  valor       numeric(14,2) not null default 0,
  sem_colab   text[] not null default '{}',
  aviso       text
);
alter table public.com_folha_envios enable row level security;
drop policy if exists "equipe lê envios comissões" on public.com_folha_envios;
create policy "equipe lê envios comissões" on public.com_folha_envios for select to authenticated using ((select public.com_pode()));
grant select on public.com_folha_envios to authenticated;

-- primeira competência que vai sozinha para a folha (as anteriores foram por PDF)
create or replace function public.com_folha_desde() returns text language sql immutable as $$ select '2026-12'::text $$;

create or replace function public.com_refletir_folha(p_comp text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ap jsonb; v jsonb; v_colab text; v_coop boolean; v_ref text; v_tipo text;
  v_lin jsonb; v_ex jsonb; v_vendas jsonb; v_valor numeric; v_taxa numeric; v_ent jsonb;
  v_desej jsonb := '{}'::jsonb; v_extras jsonb := '{}'::jsonb; v_sem text[] := '{}'; v_qtd int := 0; v_tot numeric := 0;
  v_doc jsonb; v_linhas jsonb; k text; x jsonb;
  agora text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  n2 numeric;
begin
  if p_comp < public.com_folha_desde() then return; end if;
  select data into v_ap from public.com_docs where colecao = 'apuracoes' and id = p_comp;
  if v_ap is null or v_ap->>'fechada_em' is null then return; end if;
  if public.folha_fechada(p_comp) then
    insert into public.com_folha_envios (competencia, aviso) values (p_comp, 'A folha do mês já estava fechada: nada foi alterado nela.')
    on conflict (competencia) do update set enviado_em = now(), aviso = excluded.aviso;
    return;
  end if;

  for v in select * from jsonb_array_elements(coalesce(v_ap->'resultado'->'vendedores', '[]'::jsonb)) loop
    select p.data->>'colab_id' into v_colab from public.com_docs p where p.colecao = 'pessoas' and p.id = v->>'pessoa_id';
    if coalesce((v->>'a_pagar')::numeric, 0) = 0 and coalesce((v->>'variavel_bruto')::numeric, 0) = 0
       and jsonb_array_length(coalesce(v->'lancamentos', '[]'::jsonb)) = 0 then continue; end if;
    if v_colab is null or not exists (select 1 from public.plat_docs c where c.colecao = 'colab' and c.id = v_colab) then
      v_sem := v_sem || coalesce(v->>'nome', v->>'pessoa_id'); continue;
    end if;
    select coalesce(c.data->>'contrato', '') = 'Cooperado' into v_coop from public.plat_docs c where c.colecao = 'colab' and c.id = v_colab;
    v_ref := 'central-comissoes-' || p_comp || '-' || v_colab;
    v_tipo := coalesce(v->>'tipo', 'vendedor');

    -- linhas de comissão (as mesmas do recibo das Comissões)
    v_lin := '[]'::jsonb;
    if v_tipo = 'gestor' then
      if v ? 'comissao_base_equipe' and coalesce((v->>'percentual')::numeric, 0) <> 0 then
        v_lin := v_lin || jsonb_build_object('desc', 'Comissão sobre vendas diretas', 'detalhe', coalesce(v->>'qtd_pedidos', '0') || ' venda(s)',
                   'valor', round(coalesce((v->>'comissao_diretas')::numeric, 0) + coalesce((v->>'comissao_base_diretas')::numeric, 0), 2))
                       || jsonb_build_object('desc', 'Comissão sobre vendas da equipe', 'detalhe', 'vendas da equipe, sem as diretas',
                   'valor', round(coalesce((v->>'comissao_base_equipe')::numeric, 0), 2));
      else
        v_lin := v_lin || jsonb_build_object('desc', 'Comissão sobre as vendas da unidade', 'detalhe', '', 'valor', round(coalesce((v->>'comissao_base')::numeric, 0), 2))
                       || jsonb_build_object('desc', 'Comissão sobre vendas diretas', 'detalhe', '', 'valor', round(coalesce((v->>'comissao_diretas')::numeric, 0), 2));
      end if;
    else
      v_lin := v_lin || jsonb_build_object('desc', 'Comissão sobre vendas', 'detalhe', coalesce(v->>'qtd_pedidos', '0') || ' venda(s)',
                 'valor', round(coalesce((v->>'comissao')::numeric, 0), 2));
    end if;
    select coalesce(jsonb_agg(e), '[]'::jsonb) into v_lin from jsonb_array_elements(v_lin) e where abs((e->>'valor')::numeric) >= 0.005;
    select coalesce(sum((e->>'valor')::numeric), 0) into v_valor from jsonb_array_elements(v_lin) e;

    -- vendas (para o recibo e o rateio da folha)
    select coalesce(jsonb_agg(jsonb_build_object(
             'secao', sec, 'pedido', coalesce(p->>'numero', ''),
             'cliente', concat_ws(' — ', nullif(case when p->>'numero' = p->>'codigo_projeto' then null else p->>'codigo_projeto' end, ''), nullif(p->>'cliente_nome', '')),
             'vendedor', coalesce(p->>'vendedor', ''), 'venda', round(coalesce((p->>'valor_total')::numeric, 0), 2),
             'pct', case when p ? 'percentual_comissao' then replace(trim(to_char((p->>'percentual_comissao')::numeric, 'FM990D00')), '.', ',') || '%' else '' end,
             'comissao', round(coalesce((p->>'comissao')::numeric, 0), 2))), '[]'::jsonb)
      into v_vendas
      from (select p, 'Vendas' as sec from jsonb_array_elements(coalesce(v->'pedidos', '[]'::jsonb)) p
            union all
            select p, 'Vendas da equipe' from jsonb_array_elements(coalesce(v->'pedidos_equipe', '[]'::jsonb)) p) q;

    v_taxa := round(coalesce((v->>'taxa_cooperativa')::numeric, 0), 2);
    v_ent := jsonb_build_object('origem', 'comissoes', 'importado', true, 'assetId', v_ref, 'arquivo', 'Comissões da Central — ' || p_comp,
               'tipo', 'central', 'valor', round(v_valor, 2), 'em', agora, 'numero', '', 'competencia', p_comp,
               'detalhe', 'fechamento das Comissões', 'total', round(coalesce((v->>'a_pagar')::numeric, 0), 2),
               'linhasRec', v_lin, 'vendas', v_vendas);
    if v_taxa > 0 and v_coop then v_ent := v_ent || jsonb_build_object('coopTaxa', v_taxa); end if;
    v_desej := v_desej || jsonb_build_object(v_colab, coalesce(v_desej->v_colab, '[]'::jsonb) || v_ent);

    -- bônus, taxa (não cooperado) e lançamentos viram créditos/descontos da folha
    v_ex := '[]'::jsonb;
    n2 := round(coalesce((v->>'bonus')::numeric, 0), 2);
    if n2 > 0 then
      v_ex := v_ex || jsonb_build_object('tipo', 'C', 'desc', case when v_tipo = 'gestor' then 'Bônus por faixa de vendas' else 'Bônus de performance' end,
                                         'valor', n2, 'deRecibo', v_ref, 'origem', 'Comissões (Central)');
    end if;
    if v_taxa > 0 and not v_coop then
      v_ex := v_ex || jsonb_build_object('tipo', 'D', 'desc', 'Taxa da cooperativa sobre a comissão', 'valor', v_taxa, 'deRecibo', v_ref, 'origem', 'Comissões (Central)');
    end if;
    for x in select * from jsonb_array_elements(coalesce(v->'lancamentos', '[]'::jsonb)) loop
      n2 := round(coalesce((x->>'valor')::numeric, 0), 2);
      continue when abs(n2) < 0.005;
      v_ex := v_ex || jsonb_build_object('tipo', case when n2 > 0 then 'C' else 'D' end,
                'desc', case coalesce(x->>'tipo', 'ajuste') when 'bonus' then 'Bônus extra' when 'desconto' then 'Desconto' when 'reembolso' then 'Reembolso'
                             when 'credito' then 'Outro crédito' else 'Ajuste' end || coalesce(' — ' || nullif(x->>'motivo', ''), ''),
                'valor', abs(n2), 'deRecibo', v_ref, 'origem', 'Comissões (Central)');
    end loop;
    if jsonb_array_length(v_ex) > 0 then v_extras := v_extras || jsonb_build_object(v_colab, coalesce(v_extras->v_colab, '[]'::jsonb) || v_ex); end if;
    v_qtd := v_qtd + 1; v_tot := v_tot + coalesce((v->>'a_pagar')::numeric, 0);
  end loop;

  -- grava na folha: tira o que veio das Comissões antes e põe o novo (o resto da linha fica)
  select data into v_doc from public.plat_docs where colecao = 'folhas' and id = p_comp for update;
  if v_doc is null then
    v_doc := jsonb_build_object('competencia', p_comp, 'status', 'aberta', 'linhas', '{}'::jsonb, 'criadoEm', agora);
    insert into public.plat_docs (colecao, id, data) values ('folhas', p_comp, v_doc);
  end if;
  v_linhas := coalesce(v_doc->'linhas', '{}'::jsonb);
  for k in select jsonb_object_keys(v_linhas) loop
    continue when jsonb_typeof(v_linhas->k) <> 'object';
    if jsonb_typeof(v_linhas->k->'comissoes') = 'array' then
      v_linhas := jsonb_set(v_linhas, array[k, 'comissoes'],
        (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(v_linhas->k->'comissoes') e where e->>'origem' is distinct from 'comissoes'));
    end if;
    if jsonb_typeof(v_linhas->k->'extras') = 'array' then
      v_linhas := jsonb_set(v_linhas, array[k, 'extras'],
        (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(v_linhas->k->'extras') e where e->>'origem' is distinct from 'Comissões (Central)'));
    end if;
  end loop;
  for k in select jsonb_object_keys(v_desej) loop
    if not (v_linhas ? k) or jsonb_typeof(v_linhas->k) <> 'object' then v_linhas := v_linhas || jsonb_build_object(k, '{}'::jsonb); end if;
    v_linhas := jsonb_set(v_linhas, array[k, 'comissoes'], coalesce(v_linhas->k->'comissoes', '[]'::jsonb) || (v_desej->k));
    if v_extras ? k then
      v_linhas := jsonb_set(v_linhas, array[k, 'extras'], coalesce(v_linhas->k->'extras', '[]'::jsonb) || (v_extras->k));
    end if;
  end loop;
  update public.plat_docs set data = jsonb_set(data, '{linhas}', v_linhas), atualizado_em = now() where colecao = 'folhas' and id = p_comp;

  insert into public.com_folha_envios (competencia, pessoas, valor, sem_colab, aviso)
  values (p_comp, v_qtd, round(v_tot, 2), v_sem, case when array_length(v_sem, 1) > 0 then 'Sem colaborador ligado na folha: ' || array_to_string(v_sem, ', ') end)
  on conflict (competencia) do update set enviado_em = now(), pessoas = excluded.pessoas, valor = excluded.valor, sem_colab = excluded.sem_colab, aviso = excluded.aviso;
end;
$$;
revoke all on function public.com_refletir_folha(text) from public, anon, authenticated;

-- Gatilho: mês fechado (ou fechado de novo) nas Comissões → folha. Erro aqui nunca impede o fechamento.
create or replace function public.com_apuracao_folha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.colecao = 'apuracoes' and new.data->>'fechada_em' is not null
     and (tg_op = 'INSERT' or old.data->>'fechada_em' is distinct from new.data->>'fechada_em') then
    begin
      perform public.com_refletir_folha(new.id);
    exception when others then
      insert into public.com_folha_envios (competencia, aviso) values (new.id, 'Não foi possível levar para a folha: ' || sqlerrm)
      on conflict (competencia) do update set enviado_em = now(), aviso = excluded.aviso;
    end;
  end if;
  return null;
end $$;
drop trigger if exists com_apuracao_folha on public.com_docs;
create trigger com_apuracao_folha after insert or update on public.com_docs
  for each row execute function public.com_apuracao_folha();

-- 2) Ficha do colaborador completa (só consulta): comissões dos últimos meses, pedidos do portal, conta de colaboradores e o
--    candidato de origem no Recrutamento. Comissões só para quem vê as Comissões (com_pode: equipe e admin).
create or replace function public.colab_ficha_central(p_colab text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_nome text; v_email text; v_tel text; r jsonb := '{}'::jsonb;
begin
  if not public.eh_equipe() then raise exception 'sem permissão' using errcode = '42501'; end if;
  select data->>'nome', lower(coalesce(nullif(data->>'emailPessoal', ''), data->>'emailCorp')), regexp_replace(coalesce(data->>'telPessoal', ''), '\D', '', 'g')
    into v_nome, v_email, v_tel from public.plat_docs where colecao = 'colab' and id = p_colab;
  if v_nome is null then return r; end if;

  if public.com_pode() then
    r := r || jsonb_build_object('comissoes', coalesce((
      select jsonb_agg(x order by x->>'comp' desc) from (
        select jsonb_build_object('comp', a.id, 'a_pagar', (v->>'a_pagar')::numeric, 'vendas', (v->>'total')::numeric, 'pessoa', p.id) as x
          from public.com_docs p
          join public.com_docs a on a.colecao = 'apuracoes' and a.data->>'fechada_em' is not null
          cross join lateral jsonb_array_elements(coalesce(a.data->'resultado'->'vendedores', '[]'::jsonb)) v
         where p.colecao = 'pessoas' and p.data->>'colab_id' = p_colab and v->>'pessoa_id' = p.id
         order by a.id desc limit 6) q), '[]'::jsonb));
  end if;

  r := r || jsonb_build_object('pedidos', coalesce((
    select jsonb_agg(x order by x->>'criado_em' desc) from (
      select jsonb_build_object('id', pe.id, 'protocolo', pe.protocolo, 'tipo', t.nome, 'status', pe.status, 'criado_em', pe.criado_em,
                                'valor', pe.valor, 'pago_em', pe.pago_em) as x
        from public.pedidos pe join public.tipos_pedido t on t.id = pe.tipo_id
        left join public.solicitantes s on s.id = pe.solicitante_id
       where s.colab_id = p_colab or pe.para_colab_id = p_colab
       order by pe.criado_em desc limit 8) q), '[]'::jsonb));

  r := r || jsonb_build_object('conta', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'motivo', c.motivo, 'valor', c.valor, 'parcelas', c.parcelas, 'desde', c.competencia_inicial,
                                        'ate', (select max(competencia) from public.conta_colab_parcelas where conta_id = c.id)) order by c.criado_em desc)
      from public.conta_colab c where c.colab_id = p_colab and c.cancelado_em is null), '[]'::jsonb));

  r := r || jsonb_build_object('candidato', (
    select jsonb_build_object('id', ca.id, 'vaga', concat_ws(' · ', v.cargo, v.local), 'contratado_em', ca.contratado_em, 'etapa', ca.etapa)
      from public.rh_candidatos ca join public.rh_vagas v on v.id = ca.vaga_id
     where lower(public.rh_nome_padrao(ca.nome)) = lower(public.rh_nome_padrao(v_nome))
        or (v_email <> '' and lower(ca.email) = v_email)
        or (length(v_tel) >= 8 and right(ca.whatsapp_norm, 8) = right(v_tel, 8))
     order by (ca.etapa = 'aprovado') desc, ca.criado_em desc limit 1));
  return r;
end $$;
revoke all on function public.colab_ficha_central(text) from public, anon;
grant execute on function public.colab_ficha_central(text) to authenticated;

-- 3) Contratados no Recrutamento que ainda não estão na folha (sugestão ao cadastrar um colaborador novo).
create or replace function public.rh_contratados_recentes() returns table
  (id bigint, nome text, whatsapp text, email text, cidade text, cargo text, local text, contratado_em date)
language sql stable security definer set search_path = public as $$
  select ca.id, public.rh_nome_padrao(ca.nome), ca.whatsapp, ca.email, ca.cidade, v.cargo, v.local, ca.contratado_em
    from public.rh_candidatos ca join public.rh_vagas v on v.id = ca.vaga_id
   where public.eh_equipe() and ca.etapa = 'aprovado' and not coalesce(ca.historico, false)
     and coalesce(ca.contratado_em, ca.atualizado_em::date) >= current_date - 120
     and not exists (select 1 from public.plat_docs c where c.colecao = 'colab'
                      and lower(public.rh_nome_padrao(c.data->>'nome')) = lower(public.rh_nome_padrao(ca.nome)))
   order by ca.contratado_em desc nulls last limit 15;
$$;
revoke all on function public.rh_contratados_recentes() from public, anon;
grant execute on function public.rh_contratados_recentes() to authenticated;

-- 4) Reembolso pago pela folha (decisão de 06/12/2026): reembolso aceito entra como crédito na folha do mês do pagamento
--    (o mês anterior ao da data prevista, que é o 5º dia útil do mês seguinte); se a folha desse mês já fechou, vai na próxima aberta.
--    Sai de "Valores a pagar" (aparece como "na folha de MM/AAAA"). Recusado/cancelado tira o crédito.
alter table public.pedidos add column if not exists folha_comp text check (folha_comp ~ '^\d{4}-\d{2}$');

create or replace function public.reembolso_refletir(p_comp text) returns void
language plpgsql security definer set search_path = public as $$
declare v_desej jsonb; v_doc jsonb; v_linhas jsonb; k text;
begin
  if p_comp is null or public.folha_fechada(p_comp) then return; end if;
  select coalesce(jsonb_object_agg(para_colab_id, itens), '{}'::jsonb) into v_desej from (
    select pe.para_colab_id, jsonb_agg(jsonb_build_object('tipo', 'C', 'desc', 'Reembolso ' || pe.protocolo || coalesce(' — ' || left(nullif(pe.dados->>'descricao', ''), 80), ''),
                                                          'valor', pe.valor, 'origem', 'Reembolso (portal)', 'pedidoId', pe.id) order by pe.id) as itens
      from public.pedidos pe
     where pe.folha_comp = p_comp and pe.para_colab_id is not null and pe.valor is not null
     group by pe.para_colab_id) x;
  select data into v_doc from public.plat_docs where colecao = 'folhas' and id = p_comp for update;
  if v_doc is null then
    if v_desej = '{}'::jsonb then return; end if;
    v_doc := jsonb_build_object('competencia', p_comp, 'status', 'aberta', 'linhas', '{}'::jsonb,
                                'criadoEm', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    insert into public.plat_docs (colecao, id, data) values ('folhas', p_comp, v_doc);
  end if;
  v_linhas := coalesce(v_doc->'linhas', '{}'::jsonb);
  for k in select jsonb_object_keys(v_linhas) loop
    if jsonb_typeof(v_linhas->k->'extras') = 'array' then
      v_linhas := jsonb_set(v_linhas, array[k, 'extras'],
        (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(v_linhas->k->'extras') e where e->>'origem' is distinct from 'Reembolso (portal)'));
    end if;
  end loop;
  for k in select jsonb_object_keys(v_desej) loop
    if not (v_linhas ? k) or jsonb_typeof(v_linhas->k) <> 'object' then v_linhas := v_linhas || jsonb_build_object(k, '{}'::jsonb); end if;
    v_linhas := jsonb_set(v_linhas, array[k, 'extras'], coalesce(v_linhas->k->'extras', '[]'::jsonb) || (v_desej->k));
  end loop;
  update public.plat_docs set data = jsonb_set(data, '{linhas}', v_linhas), atualizado_em = now() where colecao = 'folhas' and id = p_comp;
end $$;
revoke all on function public.reembolso_refletir(text) from public, anon, authenticated;

-- primeira folha aberta a partir de um mês
create or replace function public.folha_aberta_desde(p_comp text) returns text
language plpgsql stable security definer set search_path = public as $$
declare c text := p_comp; i int := 0;
begin
  while public.folha_fechada(c) and i < 24 loop c := to_char((c || '-01')::date + interval '1 month', 'YYYY-MM'); i := i + 1; end loop;
  return c;
end $$;

create or replace function public.pedidos_reembolso_folha() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_regra text; v_novo text;
begin
  select regra into v_regra from public.tipos_pedido where id = new.tipo_id;
  if v_regra is distinct from 'reembolso' then return new; end if;
  if new.status in ('em_andamento', 'aguardando', 'concluido') and new.para_colab_id is not null and new.valor is not null then
    if new.folha_comp is null then
      v_novo := to_char(coalesce(new.prazo, (now() at time zone 'America/Sao_Paulo')::date + 30) - interval '1 month', 'YYYY-MM');
      new.folha_comp := public.folha_aberta_desde(v_novo);
    end if;
  elsif new.status in ('recusado', 'cancelado') and not (new.folha_comp is not null and public.folha_fechada(new.folha_comp)) then
    new.folha_comp := null;
  end if;
  return new;
end $$;
drop trigger if exists pedidos_reembolso_folha on public.pedidos;
create trigger pedidos_reembolso_folha before insert or update of status, valor, prazo, para_colab_id on public.pedidos
  for each row execute function public.pedidos_reembolso_folha();

create or replace function public.pedidos_reembolso_refletir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' and old.folha_comp is not null and (tg_op = 'DELETE' or old.folha_comp is distinct from new.folha_comp
       or old.valor is distinct from new.valor or old.para_colab_id is distinct from new.para_colab_id) then
    perform public.reembolso_refletir(old.folha_comp);
  end if;
  if tg_op <> 'DELETE' and new.folha_comp is not null
     and (tg_op = 'INSERT' or old.folha_comp is distinct from new.folha_comp or old.valor is distinct from new.valor or old.para_colab_id is distinct from new.para_colab_id) then
    perform public.reembolso_refletir(new.folha_comp);
  end if;
  return null;
end $$;
drop trigger if exists pedidos_reembolso_refletir on public.pedidos;
create trigger pedidos_reembolso_refletir after insert or update or delete on public.pedidos
  for each row execute function public.pedidos_reembolso_refletir();

-- Valores a pagar: reembolso que vai na folha sai do "a pagar" (a view ganha folha_comp)
create or replace view public.pedidos_valores with (security_invoker = true) as
select p.id, p.protocolo, p.status, p.prazo, p.criado_em, p.pago_em, p.pago_por, p.valor, p.beneficiado,
       t.nome as tipo, t.regra, s.nome as solicitante, s.colab_id as solicitante_colab, p.para_colab_id,
       coalesce(nullif(btrim(cp.data->>'centroCusto'), ''), nullif(btrim(cs.data->>'centroCusto'), '')) as centro_custo,
       exists (select 1 from public.pedidos o
               where o.id <> p.id and o.valor = p.valor and lower(btrim(o.beneficiado)) = lower(btrim(p.beneficiado))
                 and (o.criado_em at time zone 'America/Sao_Paulo')::date = (p.criado_em at time zone 'America/Sao_Paulo')::date
                 and o.status not in ('recusado', 'cancelado')) as duplicado,
       p.folha_comp
from public.pedidos p
join public.tipos_pedido t on t.id = p.tipo_id
left join public.solicitantes s on s.id = p.solicitante_id
left join public.plat_docs cs on cs.colecao = 'colab' and cs.id = s.colab_id
left join public.plat_docs cp on cp.colecao = 'colab' and cp.id = p.para_colab_id
where t.tem_valor and p.valor is not null;
grant select on public.pedidos_valores to authenticated;

-- 5) Pedidos das Comissões vindos da Central (cópia do Flow), no formato da planilha. A planilha continua como conferência:
--    importar a planilha depois mostra, pedido a pedido, o que é diferente antes de gravar.
--    O Flow guarda o vendedor só como número (bruto.idUsuarioVendedor); o nome sai das planilhas já importadas (mesmo pedido →
--    vendedor da planilha). Número sem nome conhecido vem como "Vendedor <n> (Flow)" (dá para pôr isso em "Nomes no Flow").
create or replace function public.com_pedidos_central(p_mes text)
returns table (id text, numero text, cliente text, codigo_cliente text, codigo_projeto text, valor_total numeric, consultor text,
               situacao text, etapa_os text, data_emissao date, data_aprovacao date, data_cancelamento date)
language sql stable security definer set search_path = public as $$
  with itens as (
    select e.value as it from public.com_docs d, jsonb_each(coalesce(d.data->'itens', '{}'::jsonb)) e
     where d.colecao = 'pedidos' and coalesce(e.value->>'vendedor_flow', '') <> ''
  ), votos as (
    select pv.bruto->>'idUsuarioVendedor' as uid, i.it->>'vendedor_flow' as nome, count(*) as n
      from itens i join public.pedidos_venda pv
        on pv.numero = i.it->>'numero' or (pv.codigo_projeto is not null and pv.codigo_projeto = i.it->>'codigo_projeto')
     where coalesce(pv.bruto->>'idUsuarioVendedor', '') <> ''
     group by 1, 2
  ), mapa as (
    select distinct on (uid) uid, nome from votos order by uid, n desc, nome
  )
  select pv.flow_id, pv.numero, coalesce(nullif(pv.cliente_apelido, ''), pv.cliente), pv.bruto->'cliente'->>'id', pv.codigo_projeto,
         pv.valor_total,
         case when coalesce(pv.bruto->>'idUsuarioVendedor', '') = '' then null
              else coalesce(m.nome, 'Vendedor ' || (pv.bruto->>'idUsuarioVendedor') || ' (Flow)') end,
         pv.bruto->>'situacao',
         (select os.status from public.ordens_servico os where os.pedido_flow_id = pv.flow_id order by os.status_desde desc nulls last limit 1),
         pv.data_pedido,
         nullif(left(coalesce(pv.bruto->>'dataAprovacao', ''), 10), '')::date,
         nullif(left(coalesce(pv.bruto->>'dataCancelamento', ''), 10), '')::date
    from public.pedidos_venda pv
    left join mapa m on m.uid = pv.bruto->>'idUsuarioVendedor'
   where public.com_pode() and p_mes ~ '^\d{4}-\d{2}$'
     and pv.data_pedido >= (p_mes || '-01')::date and pv.data_pedido < (p_mes || '-01')::date + interval '1 month'
   order by pv.numero;
$$;
revoke all on function public.com_pedidos_central(text) from public, anon;
grant execute on function public.com_pedidos_central(text) to authenticated;
