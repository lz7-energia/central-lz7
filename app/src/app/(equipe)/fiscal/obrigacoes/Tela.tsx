"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { anexar, excluirObrigacao, prepararArquivo, salvarGuia, salvarObrigacao, type Obrigacao, type R } from "./acoes";

export type Pessoa = { id: string; nome: string };
export type Guia = {
  id: number; competencia: string; vencimento: string; valor: number | null; situacao: string; guia_nome: string | null; comprovante_nome: string | null;
  pago_em: string | null; observacao: string | null; atualizado_por: string | null; atualizado_em: string;
  fis_obrigacoes: { nome: string; empresa: string | null; tem_valor: boolean; responsavel_id: string | null; ativo: boolean } | null;
};

const SITUACOES: [string, string, string][] = [
  ["aguardando", "Aguardando guia", "cinza"], ["recebida", "Guia recebida", "azul"], ["conferida", "Conferida", "roxo"],
  ["paga", "Paga / entregue", "verde"], ["nao_se_aplica", "Não se aplica", "cinza"],
];
const br = (d: string) => d.split("-").reverse().join("/");
const brl = (v: number | null) => v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function useAcao() {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<R | null>(null);
  const rodar = (f: () => Promise<R>) => start(async () => { const r = await f(); setMsg(r); if (r.ok) router.refresh(); });
  return { pend, msg, rodar, setMsg };
}

export function Guias({ guias, hoje, nomes }: { guias: Guia[]; hoje: string; nomes: Record<string, string> }) {
  const { pend, msg, rodar, setMsg } = useAcao();
  const arquivo = useRef<HTMLInputElement>(null);
  const alvo = useRef<{ id: number; tipo: "guia" | "comprovante" } | null>(null);
  if (!guias.length) return <p className="mudo">Nenhuma guia vence neste mês.</p>;

  const escolher = (id: number, tipo: "guia" | "comprovante") => { alvo.current = { id, tipo }; arquivo.current?.click(); };
  const enviar = async (f: File | undefined) => {
    const a = alvo.current; if (!f || !a) return;
    setMsg({ ok: "Enviando…" });
    const p = await prepararArquivo(f.name, f.size);
    if ("erro" in p && p.erro) { setMsg({ erro: p.erro }); return; }
    const { path, url } = p as { path: string; url: string };
    const r = await fetch(url, { method: "PUT", body: f, headers: { "content-type": f.type || "application/octet-stream" } });
    if (!r.ok) { setMsg({ erro: "Não foi possível enviar o arquivo." }); return; }
    rodar(() => anexar(a.id, a.tipo, path, f.name));
  };

  return (
    <>
      <input ref={arquivo} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.xml" onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
      {msg && <p className={msg.erro ? "erro" : "pequeno mudo"}>{msg.erro || msg.ok}</p>}
      <div className="tabela-caixa">
        <table>
          <thead><tr><th>Vence</th><th>Obrigação</th><th>Competência</th><th className="num">Valor</th><th>Situação</th><th>Guia</th><th>Comprovante</th><th>Observação</th></tr></thead>
          <tbody>
            {guias.map((g) => {
              const o = g.fis_obrigacoes;
              const aberta = g.situacao !== "paga" && g.situacao !== "nao_se_aplica";
              const vencida = aberta && g.vencimento < hoje;
              const proxima = aberta && !vencida && (Date.parse(g.vencimento) - Date.parse(hoje)) / 864e5 <= 5;
              return (
                <tr key={g.id} style={{ opacity: g.situacao === "nao_se_aplica" ? 0.55 : 1 }}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {br(g.vencimento)}
                    {vencida && <div><span className="etiqueta vermelho">vencida</span></div>}
                    {proxima && <div><span className="etiqueta amarelo">{g.vencimento === hoje ? "vence hoje" : "esta semana"}</span></div>}
                  </td>
                  <td>
                    <strong>{o?.nome}</strong>{o?.empresa && <span className="mudo"> · {o.empresa}</span>}
                    <div className="pequeno mudo">{o?.responsavel_id ? nomes[o.responsavel_id] ?? "—" : "sem responsável"}{o && !o.tem_valor && " · só entrega"}</div>
                  </td>
                  <td>{g.competencia.slice(5)}/{g.competencia.slice(0, 4)}</td>
                  <td className="num">
                    {o?.tem_valor ? (
                      <input className="campo" style={{ width: 110, textAlign: "right" }} defaultValue={brl(g.valor)} placeholder="0,00" disabled={pend}
                        onBlur={(e) => { if (e.target.value !== brl(g.valor)) rodar(() => salvarGuia(g.id, { valor: e.target.value })); }} />
                    ) : <span className="mudo">—</span>}
                  </td>
                  <td>
                    <select className="campo" value={g.situacao} disabled={pend} onChange={(e) => rodar(() => salvarGuia(g.id, { situacao: e.target.value }))}>
                      {SITUACOES.filter(([v]) => o?.tem_valor || !["recebida", "conferida"].includes(v)).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                    {g.pago_em && <div className="pequeno mudo">em {br(g.pago_em)}</div>}
                    {g.atualizado_por && <div className="pequeno mudo" title={new Date(g.atualizado_em).toLocaleString("pt-BR")}>por {g.atualizado_por}</div>}
                  </td>
                  <td>
                    {g.guia_nome ? <a href={`/fiscal/obrigacoes/arquivo/${g.id}?tipo=guia`} target="_blank" rel="noreferrer" title={g.guia_nome}>Abrir</a> : null}
                    {" "}<button className="botao secundario pequeno" disabled={pend} onClick={() => escolher(g.id, "guia")}>{g.guia_nome ? "Trocar" : "Anexar"}</button>
                  </td>
                  <td>
                    {g.comprovante_nome ? <a href={`/fiscal/obrigacoes/arquivo/${g.id}?tipo=comprovante`} target="_blank" rel="noreferrer" title={g.comprovante_nome}>Abrir</a> : null}
                    {" "}<button className="botao secundario pequeno" disabled={pend} onClick={() => escolher(g.id, "comprovante")}>{g.comprovante_nome ? "Trocar" : "Anexar"}</button>
                  </td>
                  <td>
                    <input className="campo" style={{ minWidth: 160 }} defaultValue={g.observacao ?? ""} disabled={pend}
                      onBlur={(e) => { if (e.target.value !== (g.observacao ?? "")) rodar(() => salvarGuia(g.id, { observacao: e.target.value })); }} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="pequeno mudo">Anexar a guia marca &ldquo;Guia recebida&rdquo;; anexar o comprovante marca &ldquo;Paga&rdquo; e tira a tarefa do planner.</p>
    </>
  );
}

const VAZIA: Obrigacao = { nome: "", descricao: "", empresa: "", meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], meses_depois: 1, dia: 20,
  tipo_dia: "corrido", ajuste: "antecipa", tem_valor: true, responsavel_id: null, aviso_dias: 5, ativo: true };

function regra(o: Obrigacao) {
  const quando = o.meses.length === 12 ? "todo mês" : o.meses.length === 4 && [3, 6, 9, 12].every((m) => o.meses.includes(m)) ? "por trimestre" : o.meses.map((m) => MESES[m - 1]).join(", ");
  const dia = o.tipo_dia === "util" ? `${o.dia}º dia útil` : o.dia === 31 ? "último dia" : `dia ${o.dia}`;
  const depois = o.meses_depois === 0 ? "do mesmo mês" : o.meses_depois === 1 ? "do mês seguinte" : `${o.meses_depois} meses depois`;
  return `${quando} · ${dia} ${depois}${o.tipo_dia === "corrido" ? (o.ajuste === "antecipa" ? " (antecipa)" : " (posterga)") : ""}`;
}

export function Catalogo({ obrigacoes, pessoas }: { obrigacoes: Obrigacao[]; pessoas: Pessoa[] }) {
  const { pend, msg, rodar } = useAcao();
  const [edit, setEdit] = useState<Obrigacao | null>(null);
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "sem responsável";
  return (
    <>
      {msg && <p className={msg.erro ? "erro" : "pequeno mudo"}>{msg.erro || msg.ok}</p>}
      <div style={{ marginBottom: 10 }}><button className="botao pequeno" onClick={() => setEdit({ ...VAZIA })}>+ Obrigação</button></div>
      {edit && <Formulario o={edit} pessoas={pessoas} pend={pend} cancelar={() => setEdit(null)} salvar={(o) => rodar(async () => { const r = await salvarObrigacao(o); if (r.ok) setEdit(null); return r; })} />}
      <div className="tabela-caixa">
        <table>
          <thead><tr><th>Obrigação</th><th>Vencimento</th><th>Responsável</th><th>Aviso</th><th>Ligada</th><th></th></tr></thead>
          <tbody>
            {obrigacoes.map((o) => (
              <tr key={o.id} style={{ opacity: o.ativo ? 1 : 0.6 }}>
                <td><strong>{o.nome}</strong>{o.empresa && <span className="mudo"> · {o.empresa}</span>}<div className="pequeno mudo">{o.descricao}{!o.tem_valor && " · só entrega"}</div></td>
                <td className="pequeno">{regra(o)}</td>
                <td>{nome(o.responsavel_id)}</td>
                <td>{o.aviso_dias} dias antes</td>
                <td>
                  <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={o.ativo} disabled={pend} onChange={(e) => rodar(() => salvarObrigacao({ ...o, ativo: e.target.checked }))} />
                    {o.ativo ? "Sim" : "Não"}
                  </label>
                </td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="botao secundario pequeno" onClick={() => setEdit({ ...o, descricao: o.descricao ?? "", empresa: o.empresa ?? "" })}>Editar</button>{" "}
                  <button className="botao perigo pequeno" disabled={pend} onClick={() => { if (confirm(`Excluir "${o.nome}"?`)) rodar(() => excluirObrigacao(o.id!)); }}>Excluir</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pequeno mudo">Fim de semana e feriado nacional: antecipa ou posterga, conforme a regra. Feriados estaduais e municipais não entram; ajuste o dia se precisar.</p>
    </>
  );
}

function Formulario({ o: inicial, pessoas, pend, salvar, cancelar }: { o: Obrigacao; pessoas: Pessoa[]; pend: boolean; salvar: (o: Obrigacao) => void; cancelar: () => void }) {
  const [o, setO] = useState(inicial);
  const mudar = (p: Partial<Obrigacao>) => setO((x) => ({ ...x, ...p }));
  const alternar = (m: number) => mudar({ meses: o.meses.includes(m) ? o.meses.filter((x) => x !== m) : [...o.meses, m] });
  return (
    <div className="cartao" style={{ marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>{o.id ? "Editar obrigação" : "Nova obrigação"}</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        <label>Nome<input className="campo" value={o.nome} onChange={(e) => mudar({ nome: e.target.value })} /></label>
        <label>Empresa (opcional)<input className="campo" value={o.empresa ?? ""} onChange={(e) => mudar({ empresa: e.target.value })} /></label>
        <label style={{ gridColumn: "1 / -1" }}>Descrição<input className="campo" value={o.descricao ?? ""} onChange={(e) => mudar({ descricao: e.target.value })} /></label>
        <label>Dia<input className="campo" type="number" min={1} max={31} value={o.dia} onChange={(e) => mudar({ dia: Number(e.target.value) })} /></label>
        <label>Tipo de dia
          <select className="campo" value={o.tipo_dia} onChange={(e) => mudar({ tipo_dia: e.target.value as Obrigacao["tipo_dia"] })}>
            <option value="corrido">Dia do mês (31 = último dia)</option><option value="util">N-ésimo dia útil</option>
          </select>
        </label>
        <label>Quantos meses depois da competência<input className="campo" type="number" min={0} max={12} value={o.meses_depois} onChange={(e) => mudar({ meses_depois: Number(e.target.value) })} /></label>
        {o.tipo_dia === "corrido" && (
          <label>Se cair em dia sem expediente
            <select className="campo" value={o.ajuste} onChange={(e) => mudar({ ajuste: e.target.value as Obrigacao["ajuste"] })}>
              <option value="antecipa">Antecipa</option><option value="posterga">Posterga</option>
            </select>
          </label>
        )}
        <label>Responsável
          <select className="campo" value={o.responsavel_id ?? ""} onChange={(e) => mudar({ responsavel_id: e.target.value || null })}>
            <option value="">Ninguém</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <label>Avisar quantos dias antes<input className="campo" type="number" min={0} max={60} value={o.aviso_dias} onChange={(e) => mudar({ aviso_dias: Number(e.target.value) })} /></label>
      </div>
      <div style={{ marginTop: 10 }}>
        <div className="pequeno">Meses de competência que geram guia
          {" "}<button type="button" className="botao-mini" onClick={() => mudar({ meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] })}>todos</button>
          {" "}<button type="button" className="botao-mini" onClick={() => mudar({ meses: [3, 6, 9, 12] })}>trimestre</button>
          {" "}<button type="button" className="botao-mini" onClick={() => mudar({ meses: [12] })}>anual</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
          {MESES.map((m, i) => (
            <label key={m} style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={o.meses.includes(i + 1)} onChange={() => alternar(i + 1)} />{m}</label>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={o.tem_valor} onChange={(e) => mudar({ tem_valor: e.target.checked })} />Tem guia a pagar (desmarque se for só entrega)</label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={o.ativo} onChange={(e) => mudar({ ativo: e.target.checked })} />Ligada</label>
      </div>
      <p className="pequeno mudo">Regra: {regra(o)}</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="botao" disabled={pend} onClick={() => salvar(o)}>Salvar</button>
        <button className="botao secundario" onClick={cancelar}>Cancelar</button>
      </div>
    </div>
  );
}
