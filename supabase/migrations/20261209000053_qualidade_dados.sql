-- Qualidade dos dados (09/12/2026): "o que está faltando" nos cadastros, para as outras telas não errarem.
-- Uma linha por verificação: grupo, título, quantidade e até 15 exemplos ({txt, sub, link}). Lê com o RLS de quem abre (equipe).
create or replace function public.qualidade_dados()
returns table (grupo text, chave text, titulo text, dica text, qtd int, exemplos jsonb)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not public.eh_equipe() then return; end if;

  -- Clientes com título em aberto sem telefone (a cobrança por WhatsApp não funciona)
  return query
  with c as (
    select distinct r.id_cliente, coalesce(nullif(cf.apelido, ''), cf.nome, r.cliente) as nome
    from public.recebiveis r left join public.clientes_flow cf on cf.flow_id = r.id_cliente
    where r.estado in ('vencido', 'a_vencer') and r.id_cliente is not null and coalesce(btrim(cf.telefone), '') = '')
  select 'Clientes', 'cliente_sem_telefone', 'Clientes com título em aberto sem telefone', 'Cadastre o telefone no Flow; a cobrança por WhatsApp precisa dele.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', nome, 'link', '/clientes?aba=clientes&busca=' || nome)) filter (where rn <= 15), '[]')
  from (select *, row_number() over (order by nome) rn from c) x;

  -- Colaboradores ativos sem CPF, sem Pix, sem centro de custo
  return query
  with ativos as (
    select d.id, d.data from public.plat_docs d where d.colecao = 'colab' and coalesce(btrim(d.data->>'desligamento'), '') = ''),
  faltas as (
    select 'colab_sem_cpf' k, 'Colaboradores ativos sem CPF' t, 'O CPF entra nos recibos e na reserva de hotel do portal.' dc, a.id, a.data from ativos a where coalesce(btrim(a.data->>'cpf'), '') = ''
    union all select 'colab_sem_pix', 'Colaboradores ativos sem Pix', 'O Pix é usado nos pedidos de reembolso e adiantamento.', a.id, a.data from ativos a where coalesce(btrim(a.data->>'pixChave'), '') = ''
    union all select 'colab_sem_centro', 'Colaboradores ativos sem centro de custo', 'Sem centro de custo, os Valores a pagar e o rateio ficam sem destino.', a.id, a.data from ativos a where coalesce(btrim(a.data->>'centroCusto'), '') = '')
  select 'Colaboradores', f.k, f.t, f.dc, count(*)::int,
         coalesce(jsonb_agg(jsonb_build_object('txt', f.data->>'nome', 'sub', f.data->>'setor', 'link', '/colaboradores#colab=' || f.id) order by f.data->>'nome') filter (where true), '[]')
  from faltas f group by f.k, f.t, f.dc;

  -- Obras
  return query
  select 'Obras', 'obra_codigo_provisorio', 'Obras com código provisório (PV-…)', 'O código do projeto ainda não apareceu no Flow; preencha o código do projeto no pedido.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', coalesce(o.nome_card, o.codigo), 'sub', o.codigo, 'link', '/obras/cronograma#obra=' || o.codigo)) filter (where true), '[]')
  from public.obra_obras o where o.codigo_provisorio and o.fim_real is null;
  return query
  select 'Obras', 'obra_sem_equipe', 'Instalação marcada sem equipe', 'Escolha a equipe na ficha da obra.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', coalesce(o.nome_card, o.codigo), 'sub', to_char(o.inicio_previsto, 'DD/MM'), 'link', '/obras/cronograma#obra=' || o.codigo)) filter (where true), '[]')
  from public.obra_obras o where o.inicio_previsto is not null and o.equipe_id is null and o.fim_real is null;
  return query
  select 'Obras', 'obra_sem_cidade', 'Obras em aberto sem cidade', 'A cidade é usada nos filtros e no agendamento das equipes.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', coalesce(o.nome_card, o.codigo), 'link', '/obras/cronograma#obra=' || o.codigo)) filter (where true), '[]')
  from public.obra_obras o where coalesce(btrim(o.cidade), '') = '' and o.fim_real is null;

  -- Pedidos de venda aprovados sem código de projeto
  return query
  select 'Vendas', 'pedido_sem_codigo', 'Pedidos de venda sem código de projeto', 'Sem o código, a nota, a obra e os recebimentos não se ligam.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', coalesce(p.cliente_apelido, p.cliente), 'sub', 'Pedido ' || coalesce(p.numero::text, p.flow_id), 'link', '/clientes?busca=' || coalesce(p.numero::text, p.flow_id))) filter (where true), '[]')
  from public.pedidos_venda p
  where coalesce(btrim(p.codigo_projeto), '') = '' and coalesce(p.bruto->>'situacao', '') in ('Aprovado', 'Faturado') and p.data_pedido >= current_date - 365;

  -- Frota
  return query
  select 'Frota', 'carro_sem_motorista', 'Carros em uso sem motorista', 'As multas e o abastecimento ficam sem responsável.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', v.placa, 'sub', v.modelo, 'link', '/frota/' || v.id)) filter (where true), '[]')
  from public.frota_veiculos v where v.ativo and v.motorista_colab_id is null;
  return query
  select 'Frota', 'carro_sem_documento', 'Carros sem nenhum documento cadastrado', 'Cadastre licenciamento e seguro para receber o aviso de vencimento.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', v.placa, 'sub', v.modelo, 'link', '/frota/' || v.id)) filter (where true), '[]')
  from public.frota_veiculos v where v.ativo and not exists (select 1 from public.frota_documentos d where d.veiculo_id = v.id);

  -- Fiscal: notas pendentes (sem XML ou sem decisão)
  return query
  select 'Fiscal', 'nota_pendente', 'Notas pendentes no PIS e COFINS', 'Decida na tela do Fiscal (lançar, aguardar XML ou mover para despesas).',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', coalesce(n.emitente_nome, n.dest_nome, 'Nota ' || n.numero), 'sub', 'NF ' || coalesce(n.numero, '?') || ' · ' || coalesce(n.motivo, ''), 'link', '/fiscal')) filter (where true), '[]')
  from public.fiscal_notas n where n.status = 'pendente' and n.decisao is null;

  -- Pró-labore: diretor sem centro de custo
  return query
  select 'Financeiro', 'diretor_sem_centro', 'Diretores do pró-labore sem centro de custo', 'Sem o centro de custo, os gastos do Flow não aparecem para marcar.',
         count(*)::int, coalesce(jsonb_agg(jsonb_build_object('txt', d.nome, 'link', '/prolabore?aba=config')) filter (where true), '[]')
  from public.pl_diretores d where d.ativo and d.centro_id is null;
end $$;
grant execute on function public.qualidade_dados() to authenticated;
