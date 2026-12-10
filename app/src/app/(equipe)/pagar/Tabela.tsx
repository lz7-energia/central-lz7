"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { anotar } from "./acoes";

export type Conta = {
  flow_id: string; numero: string | null; parcela: number | null; vencimento: string | null; valor: number | null; fornecedor: string; fornecedor_razao: string | null;
  descricao: string | null; natureza: string | null; grupo: string | null; centro: string | null; banco: string | null; codigo_projeto: string | null;
  agendado: boolean; observacao: string | null; anotado_por: string | null; anotado_em: string | null; sincronizado_em: string;
};

const br = (d: string | null) => d ? d.split("-").reverse().join("/") : "sem data";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Tabela({ contas, hoje }: { contas: Conta[]; hoje: string }) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [busca, setBusca] = useState("");
  const [soSemAgendar, setSoSem] = useState(false);
  const [erro, setErro] = useState("");
  const lista = useMemo(() => {
    const t = sem(busca.trim());
    return contas.filter((c) => (!soSemAgendar || !c.agendado) &&
      (!t || sem([c.fornecedor, c.fornecedor_razao, c.descricao, c.natureza, c.centro, c.codigo_projeto, c.numero].filter(Boolean).join(" ")).includes(t)));
  }, [contas, busca, soSemAgendar]);
  const salvar = (c: Conta, agendado: boolean, obs: string) => start(async () => {
    const r = await anotar(c.flow_id, agendado, obs);
    if (r.erro) setErro(r.erro); else { setErro(""); router.refresh(); }
  });
  // subtotal por dia
  const dias: [string, Conta[]][] = [];
  for (const c of lista) { const d = c.vencimento ?? ""; const u = dias[dias.length - 1]; if (u && u[0] === d) u[1].push(c); else dias.push([d, [c]]); }
  const total = lista.reduce((t, c) => t + Number(c.valor || 0), 0);

  return (
    <>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <input className="campo" style={{ maxWidth: 320 }} placeholder="Buscar fornecedor, descrição, natureza, projeto…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label className="pequeno" style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={soSemAgendar} onChange={(e) => setSoSem(e.target.checked)} />Só as que faltam agendar</label>
        <span className="pequeno mudo" style={{ marginLeft: "auto" }}>{lista.length} conta(s) · <strong>{brl(total)}</strong></span>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {!lista.length ? <p className="mudo">Nenhuma conta aqui.</p> : (
        <div className="tabela-caixa cartoes-celular">
          <table>
            <thead><tr><th>Vence</th><th>Fornecedor</th><th>Descrição</th><th>Natureza · centro</th><th className="num">Valor</th><th>Agendado</th><th>Observação</th></tr></thead>
            <tbody>
              {dias.map(([d, cs]) => [
                dias.length > 1 && (
                  <tr key={"d" + d} className="linha-grupo">
                    <td colSpan={4}><strong>{br(d || null)}</strong>{d && d < hoje && <span className="etiqueta vermelho" style={{ marginLeft: 8 }}>vencida</span>}{d === hoje && <span className="etiqueta amarelo" style={{ marginLeft: 8 }}>hoje</span>}</td>
                    <td className="num"><strong>{brl(cs.reduce((t, c) => t + Number(c.valor || 0), 0))}</strong></td><td colSpan={2} className="pequeno mudo">{cs.length} conta(s)</td>
                  </tr>
                ),
                ...cs.map((c) => (
                  <tr key={c.flow_id} style={{ opacity: c.agendado ? 0.6 : 1 }}>
                    <td data-r="Vence" style={{ whiteSpace: "nowrap" }}>{br(c.vencimento)}{c.parcela ? <div className="pequeno mudo">parcela {c.parcela}</div> : null}</td>
                    <td className="cc-titulo"><strong>{c.fornecedor}</strong>{c.fornecedor_razao && c.fornecedor_razao !== c.fornecedor && <div className="pequeno mudo">{c.fornecedor_razao}</div>}</td>
                    <td data-r="Descrição" className="pequeno">{c.descricao ?? "—"}{c.codigo_projeto && <div className="mudo">{c.codigo_projeto}</div>}</td>
                    <td data-r="Natureza · centro" className="pequeno">{c.natureza ?? "—"}{c.centro && <div className="mudo">{c.centro}</div>}</td>
                    <td data-r="Valor" className="num cc-valor" style={{ whiteSpace: "nowrap" }}><strong>{brl(Number(c.valor || 0))}</strong>{c.banco && <div className="pequeno mudo">{c.banco}</div>}</td>
                    <td data-r="Agendado">
                      <label style={{ display: "flex", gap: 6, alignItems: "center" }} title={c.anotado_por ? `por ${c.anotado_por}` : ""}>
                        <input type="checkbox" checked={c.agendado} disabled={pend} onChange={(e) => salvar(c, e.target.checked, c.observacao ?? "")} />{c.agendado ? "Sim" : "Não"}
                      </label>
                    </td>
                    <td data-r="Observação">
                      <input className="campo" style={{ minWidth: 150 }} defaultValue={c.observacao ?? ""} disabled={pend}
                        onBlur={(e) => { if (e.target.value !== (c.observacao ?? "")) salvar(c, c.agendado, e.target.value); }} />
                    </td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
      <p className="pequeno mudo">&ldquo;Agendado&rdquo; e a observação ficam só na Central (o Flow não muda). Contas agendadas saem do Meu dia.</p>
    </>
  );
}
