-- Pró-labore: nada do Flow desconta sozinho (10/12/2026, pedido do usuário).
-- Antes: natureza Pró-labore virava "Já pago" e INSS/IRPF/IRRF virava imposto, os dois abatendo a conta sem ninguém marcar.
-- Agora: todo título do centro de custo do diretor entra na lista "para marcar" (desconta / não desconta),
-- menos Distribuição entre os sócios, que continua fora da conta.
create or replace view public.pl_lancamentos with (security_invoker = true) as
select l.chave, d.id as diretor_id, to_char(l.data_baixa, 'YYYY-MM') as comp, l.data_baixa, l.valor, l.pessoa, l.descricao,
       l.natureza_id, l.natureza, l.numero, l.titulo_id,
       case when l.natureza ilike 'distribuição entre os sócios%' or l.natureza ilike 'distribuicao entre os socios%' then 'fora'
            else 'gasto' end as grupo,
       m.descontar as marcado,
       s.descontar as sugestao,
       m.marcado_em
from public.dfc_lancamentos l
join public.pl_diretores d on d.centro_id = l.centro_id
left join public.pl_marcas m on m.chave = l.chave
left join public.pl_sugestoes s on s.diretor_id = d.id and s.natureza_id = l.natureza_id
                               and coalesce(l.natureza, '') not ilike 'salários, encargos%'
where l.tipo = 'pagar' and l.data_baixa >= (public.pl_inicio() || '-01')::date;
grant select on public.pl_lancamentos to authenticated;
