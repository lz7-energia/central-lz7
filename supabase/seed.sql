-- Central LZ7 — dados iniciais do portal (catálogo a validar com o usuário).
-- Decisão de 10/11/2026: nenhum tipo exige aprovação por e-mail (aprovações raras, combinadas direto com os gestores).
-- O recurso continua no sistema: para religar num tipo, exige_aprovacao = true.
-- E-mails dos setores, aprovadores e lista de solicitantes: pendentes.

insert into public.setores (id, nome, ordem) values
  ('financeiro', 'Financeiro', 1),
  ('fiscal',     'Fiscal',     2),
  ('rh',         'RH',         3),
  ('adm',        'ADM',        4)
on conflict (id) do nothing;

-- Tipos de pedido: o catálogo vem da migração 20261201000043_pedidos_pacote.sql (01/12/2026).
