"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { BotaoPago } from "../[id]/Extras";

export type LinhaValor = {
  id: number; protocolo: string; status: string; prazo: string | null; criado_em: string; pago_em: string | null; pago_por: string | null;
  valor: number; beneficiado: string | null; tipo: string; regra: string | null; solicitante: string | null; centro_custo: string | null;
  duplicado: boolean; folha_comp: string | null;
};

const moeda = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const diaSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

type Periodo = "mes" | "mes_passado" | "ano" | "tudo" | "datas";
type Visao = "solicitante" | "beneficiado" | "centro";

function limites(p: Periodo, hoje: string, de: string, ate: string): [string, string] {
  const [a, m] = hoje.split("-").map(Number);
  const fim = (y: number, mm: number) => new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
  if (p === "mes") return [`${hoje.slice(0, 8)}01`, fim(a, m)];
  if (p === "mes_passado") { const y = m === 1 ? a - 1 : a, mm = m === 1 ? 12 : m - 1; return [`${y}-${String(mm).padStart(2, "0")}-01`, fim(y, mm)]; }
  if (p === "ano") return [`${a}-01-01`, `${a}-12-31`];
  if (p === "datas") return [de || "0000-01-01", ate || "9999-12-31"];
  return ["0000-01-01", "9999-12-31"];
}

/** Reembolso que vai na folha (folha_comp) não entra no "a pagar": quem paga é a folha do mês. */
const resolvido = (l: { pago_em: string | null; folha_comp: string | null }) => !!l.pago_em || !!l.folha_comp;
const mesFolha = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

export function Valores({ linhas, hoje }: { linhas: LinhaValor[]; hoje: string }) {
  const [situacao, setSituacao] = useState<"a_pagar" | "pago" | "todos">("a_pagar");
  const [periodo, setPeriodo] = useState<Periodo>("tudo");
  const [de, setDe] = useState(hoje.slice(0, 8) + "01");
  const [ate, setAte] = useState(hoje);
  const [tipo, setTipo] = useState("");
  const [centro, setCentro] = useState("");
  const [busca, setBusca] = useState("");
  const [visao, setVisao] = useState<Visao>("solicitante");

  const tipos = useMemo(() => [...new Set(linhas.map((l) => l.tipo))].sort(), [linhas]);
  const centros = useMemo(() => [...new Set(linhas.map((l) => l.centro_custo || "Sem centro de custo"))].sort(), [linhas]);
  const [ini, fim] = limites(periodo, hoje, de, ate);
  const ref = (l: LinhaValor) => (l.pago_em ? diaSP(l.pago_em) : l.prazo || diaSP(l.criado_em)); // pago: data do pagamento; a pagar: data prevista

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas.filter((l) =>
      (situacao === "todos" || (situacao === "pago" ? resolvido(l) : !resolvido(l))) &&
      ref(l) >= ini && ref(l) <= fim && (!tipo || l.tipo === tipo) &&
      (!centro || (l.centro_custo || "Sem centro de custo") === centro) &&
      (!q || [l.protocolo, l.solicitante, l.beneficiado].some((x) => (x || "").toLowerCase().includes(q))),
    ).sort((a, b) => {
      // a pagar: Atrasados, Hoje, Próximos (sem data prevista no fim), cada grupo pela data
      if (situacao === "a_pagar") {
        const g = (x: LinhaValor) => (!x.prazo ? 3 : x.prazo < hoje ? 0 : x.prazo === hoje ? 1 : 2);
        return g(a) - g(b) || ref(a).localeCompare(ref(b));
      }
      return ref(b).localeCompare(ref(a));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, situacao, ini, fim, tipo, centro, busca, hoje]);

  const total = filtradas.reduce((t, l) => t + Number(l.valor), 0);
  const aPagarTotal = linhas.filter((l) => !resolvido(l)).reduce((t, l) => t + Number(l.valor), 0);
  const vencido = linhas.filter((l) => !resolvido(l) && l.prazo && l.prazo < hoje);
  const hojeLista = linhas.filter((l) => !resolvido(l) && l.prazo === hoje);
  const grupos = useMemo(() => {
    const m = new Map<string, { qtd: number; total: number }>();
    for (const l of filtradas) {
      const k = (visao === "solicitante" ? l.solicitante : visao === "beneficiado" ? l.beneficiado : l.centro_custo) || "—";
      const g = m.get(k) ?? { qtd: 0, total: 0 };
      g.qtd++; g.total += Number(l.valor); m.set(k, g);
    }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [filtradas, visao]);

  return (
    <>
      <div className="resumo">
        <div className="indicador"><div className="rotulo">A pagar (tudo)</div><div className="numero" style={{ fontSize: "1.4rem" }}>{moeda(aPagarTotal)}</div>
          <div className="detalhe">{linhas.filter((l) => !resolvido(l)).length} pedido(s)</div></div>
        <div className="indicador"><div className="rotulo">Para hoje</div><div className="numero" style={{ fontSize: "1.4rem" }}>{moeda(hojeLista.reduce((t, l) => t + Number(l.valor), 0))}</div>
          <div className="detalhe">{hojeLista.length} pedido(s)</div></div>
        <div className="indicador"><div className="rotulo">Atrasados</div><div className="numero" style={{ fontSize: "1.4rem", color: vencido.length ? "var(--perigo)" : undefined }}>{moeda(vencido.reduce((t, l) => t + Number(l.valor), 0))}</div>
          <div className="detalhe">{vencido.length} pedido(s) com a data prevista passada</div></div>
      </div>

      <div className="filtros">
        <div className="abas">
          {([["a_pagar", "A pagar"], ["pago", "Pagos"], ["todos", "Todos"]] as const).map(([v, r]) => (
            <a key={v} href="#" className={situacao === v ? "ativo" : ""} onClick={(e) => { e.preventDefault(); setSituacao(v); }}>{r}</a>
          ))}
        </div>
        <input type="search" placeholder="Pessoa, beneficiado ou protocolo" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <details className="ver-mais" open={periodo !== "tudo" || !!tipo || !!centro || undefined}>
        <summary>Filtrar por período, tipo ou centro de custo{periodo !== "tudo" || tipo || centro ? " (filtro ligado)" : ""}</summary>
      <div className="filtros">
        <div className="abas">
          {([["mes", "Este mês"], ["mes_passado", "Mês passado"], ["ano", "Este ano"], ["tudo", "Tudo"], ["datas", "Escolher datas"]] as const).map(([v, r]) => (
            <a key={v} href="#" className={periodo === v ? "ativo" : ""} onClick={(e) => { e.preventDefault(); setPeriodo(v); }}>{r}</a>
          ))}
        </div>
        {periodo === "datas" && (
          <span className="intervalo">
            <label htmlFor="v-de">de</label><input id="v-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
            <label htmlFor="v-ate">até</label><input id="v-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
          </span>
        )}
      </div>
      <div className="filtros">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo"><option value="">Todos os tipos</option>{tipos.map((t) => <option key={t}>{t}</option>)}</select>
        <select value={centro} onChange={(e) => setCentro(e.target.value)} aria-label="Centro de custo"><option value="">Todos os centros de custo</option>{centros.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <p className="pequeno mudo" style={{ margin: "-4px 0 12px" }}>O período usa a data do pagamento nos pagos e a data prevista nos que estão a pagar.</p>
      </details>

      <details className="ver-mais">
        <summary>Ver quanto para cada um (por pessoa ou centro de custo)</summary>
      <div className="cartao">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>Quanto para cada um</h2>
          <div className="abas">
            {([["solicitante", "Por quem pediu"], ["beneficiado", "Por quem recebeu"], ["centro", "Por centro de custo"]] as const).map(([v, r]) => (
              <a key={v} href="#" className={visao === v ? "ativo" : ""} onClick={(e) => { e.preventDefault(); setVisao(v); }}>{r}</a>
            ))}
          </div>
        </div>
        <table style={{ marginTop: 10 }}>
          <thead><tr><th>{visao === "centro" ? "Centro de custo" : "Pessoa"}</th><th className="num">Pedidos</th><th className="num">Total</th><th style={{ width: "34%" }}>% do total</th></tr></thead>
          <tbody>
            {grupos.length === 0 && <tr><td colSpan={4} className="vazio">Nada nesta seleção.</td></tr>}
            {grupos.map(([k, g]) => {
              const pct = total ? (g.total / total) * 100 : 0;
              return (
                <tr key={k}>
                  <td>{k}</td><td className="num">{g.qtd}</td><td className="num">{moeda(g.total)}</td>
                  <td><div className="barra-pct"><span style={{ width: `${pct}%` }} /><em>{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</em></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </details>

      <div className="titulo-lista-linha"><h2 className="titulo-lista">{situacao === "a_pagar" ? "A pagar" : situacao === "pago" ? "Pagos" : "Todos"}</h2>
        <span className="mudo">{filtradas.length} pedido(s) · <strong>{moeda(total)}</strong></span></div>
      <div className="tabela-caixa cartoes-celular">
        <table>
          <thead><tr><th>{situacao === "pago" ? "Pago em" : situacao === "a_pagar" ? "Previsto" : "Data (prevista ou paga)"}</th><th>Pedido</th><th>Quem pediu</th><th>Quem recebe</th><th>Centro de custo</th><th className="num">Valor</th><th>Situação</th></tr></thead>
          <tbody>
            {filtradas.length === 0 && <tr><td colSpan={7} className="vazio">Nada nesta seleção.</td></tr>}
            {filtradas.slice(0, 500).map((l, n, arr) => {
              const atrasado = !resolvido(l) && l.prazo && l.prazo < hoje;
              // a pagar: separa Atrasados / Hoje / Próximos
              const grupoDe = (x: LinhaValor) => (!x.prazo ? "Sem data prevista" : x.prazo < hoje ? "Atrasados" : x.prazo === hoje ? "Hoje" : "Próximos");
              const titulo = situacao === "a_pagar" && (n === 0 || grupoDe(arr[n - 1]) !== grupoDe(l)) ? grupoDe(l) : null;
              return (
                <Fragment key={l.id}>
                {titulo && <tr className={`linha-grupo${titulo === "Atrasados" ? " atrasado" : ""}`}><td colSpan={7}>{titulo}</td></tr>}
                <tr>
                  <td data-r={situacao === "pago" ? "Pago em" : "Previsto"} className={atrasado ? "atrasado" : ""}>{br(ref(l))}{atrasado && <div className="pequeno">atrasado</div>}</td>
                  <td className="cc-titulo"><Link className="linha" href={`/pedidos/${l.id}`}>{l.protocolo}</Link><div className="pequeno mudo">{l.tipo}</div></td>
                  <td data-r="Quem pediu">{l.solicitante ?? "—"}</td>
                  <td data-r="Quem recebe">{l.beneficiado ?? "—"}{l.duplicado && <div><span className="etiqueta amarelo" title="Mesmo valor, mesmo beneficiado, mesmo dia">possível duplicado</span></div>}</td>
                  <td data-r="Centro de custo" className="pequeno">{l.centro_custo ?? <span className="mudo">—</span>}</td>
                  <td data-r="Valor" className="num cc-valor">{moeda(l.valor)}</td>
                  <td>{l.pago_em ? <span className="etiqueta verde">Pago</span>
                    : l.folha_comp ? <span className="etiqueta azul" title="Reembolso pago junto com a folha">Na folha de {mesFolha(l.folha_comp)}</span>
                    : <BotaoPago pedidoId={l.id} pago={false} />}</td>
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {filtradas.length > 500 && <p className="pequeno mudo" style={{ padding: 10 }}>Mostrando 500 de {filtradas.length}. Use os filtros para ver o resto.</p>}
      </div>
    </>
  );
}
