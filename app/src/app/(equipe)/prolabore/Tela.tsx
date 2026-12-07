"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/Avatar";
import { nomeMes, somaComp, INICIO, type ContaMes, type Diretor, type Lanc } from "@/lib/prolabore-comum";
import { addBonus, addFixo, addMovimento, apagarBonus, apagarMovimento, desmarcar, editarBonus, editarFixo, encerrarFixo, fecharMes, marcar, salvarDiretor, salvarValor, type R } from "./acoes";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (d: string) => d.split("-").reverse().join("/");
const CORES = ["#124735", "#2a78d6", "#b5651d", "#7b4bb7"];

type Props = {
  aba: "mes" | "ano" | "config"; mes: string; atual: string; diretorSel: string | null;
  diretores: Diretor[]; empresas: { id: string; nome: string; cor: string | null }[];
  contas: Record<string, ContaMes[]>; pessoas: { id: string; nome: string }[]; centros: { id: number; descricao: string }[];
  podeEditar: boolean;
};

function useAcao() {
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<R | null>(null);
  const rodar = (f: () => Promise<R>) => start(async () => { const r = await f(); setMsg(r); if (r.ok) setTimeout(() => setMsg(null), 2500); });
  return { pend, msg, rodar };
}
const Aviso = ({ msg }: { msg: R | null }) => (msg ? <span className={`pl-aviso ${msg.erro ? "erro" : ""}`}>{msg.erro ?? msg.ok}</span> : null);

export function TelaProlabore(p: Props) {
  const ativos = p.diretores.filter((d) => d.ativo);
  const q = (extra: Record<string, string | null>) => {
    const u = new URLSearchParams({ mes: p.mes, ...(p.diretorSel ? { diretor: p.diretorSel } : {}), ...(p.aba !== "mes" ? { aba: p.aba } : {}) });
    for (const [k, v] of Object.entries(extra)) { if (v === null) u.delete(k); else u.set(k, v); }
    return `/prolabore?${u}`;
  };
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Pró-labore da diretoria</h1>
          <p className="sub">Valores por empresa, bônus e descontos; conta a partir de {nomeMes(INICIO)}.{!p.podeEditar && " Só a diretoria e o administrador editam."}</p>
        </div>
        <div className="pl-abas">
          <Link className={p.aba === "mes" ? "ativa" : ""} href={q({ aba: null })}>Mês</Link>
          <Link className={p.aba === "ano" ? "ativa" : ""} href={q({ aba: "ano" })}>Ano</Link>
          <Link className={p.aba === "config" ? "ativa" : ""} href={q({ aba: "config" })}>Diretores</Link>
        </div>
      </div>

      {p.aba === "config" ? <Config {...p} /> : p.aba === "ano" ? <Ano {...p} /> : (
        <>
          <div className="pl-mesnav">
            {p.mes > INICIO ? <Link href={q({ mes: somaComp(p.mes, -1) })} aria-label="Mês anterior">‹</Link> : <span className="mudo">‹</span>}
            <strong>{nomeMes(p.mes)}</strong>
            <Link href={q({ mes: somaComp(p.mes, 1) })} aria-label="Próximo mês">›</Link>
            {p.mes !== p.atual && <Link className="pequeno" href={q({ mes: p.atual })}>voltar para o mês atual</Link>}
          </div>

          {ativos.length === 0 ? <p className="mudo">Nenhum diretor cadastrado. Veja a aba Diretores.</p> : (
            <>
              <div className="pl-cards">
                {ativos.map((d, i) => {
                  const c = p.contas[d.id]?.find((x) => x.comp === p.mes);
                  if (!c) return null;
                  return (
                    <Link key={d.id} href={q({ diretor: d.id })} className={`pl-card${d.id === p.diretorSel ? " sel" : ""}`} style={{ borderTopColor: CORES[i % CORES.length] }}>
                      <div className="pl-card-topo">
                        <Avatar nome={d.perfil_nome ?? d.nome} foto={d.foto} tamanho={40} />
                        <div><strong>{d.perfil_nome ?? d.nome}</strong><div className="pequeno mudo">{d.perfil_nome ? d.nome : "sem pessoa ligada"}</div></div>
                      </div>
                      <span className="pl-rotulo">Em haver · disponível para retirar</span>
                      <span className={`pl-grande${c.emHaver < 0 ? " negativo" : ""}`}>{brl(c.emHaver)}</span>
                      <div className="pl-linha"><span>A receber no mês</span><b>{brl(c.aReceber)}</b></div>
                      {c.totalCreditos > 0 && <div className="pl-linha"><span>Créditos no mês</span><b>{brl(c.totalCreditos)}</b></div>}
                      <div className="pl-linha"><span>Retirado no mês</span><b>{brl(c.totalRetiradas)}</b></div>
                      <div className="pl-selos">
                        {c.fechado && <span className="pl-selo ok">Mês fechado</span>}
                        {c.pendentes.length > 0 && <span className="pl-selo alerta">{c.pendentes.length} para marcar</span>}
                      </div>
                    </Link>
                  );
                })}
              </div>
              <Comparativo {...p} ativos={ativos} />
              {p.diretorSel && <Ficha {...p} diretor={p.diretores.find((d) => d.id === p.diretorSel)!} />}
            </>
          )}
        </>
      )}
    </>
  );
}

/* ----------------------------------------------------------- comparação e histórico */
function Comparativo(p: Props & { ativos: Diretor[] }) {
  const linhas = p.ativos.map((d, i) => ({ d, cor: CORES[i % CORES.length], c: p.contas[d.id]?.find((x) => x.comp === p.mes) }));
  const max = Math.max(1, ...linhas.flatMap((l) => (l.c ? [Math.abs(l.c.aReceber), l.c.totalRetiradas, Math.abs(l.c.emHaver)] : [])));
  const meses = (p.contas[p.ativos[0]?.id] ?? []).map((c) => c.comp).filter((c) => c <= p.mes).slice(-12);
  const maxH = Math.max(1, ...p.ativos.flatMap((d) => (p.contas[d.id] ?? []).filter((c) => meses.includes(c.comp)).map((c) => Math.abs(c.emHaver))));
  return (
    <div className="pl-graficos">
      <section className="cartao">
        <h2>Comparar diretores · {nomeMes(p.mes, true)}</h2>
        {[["A receber", "aReceber"], ["Retirado", "totalRetiradas"], ["Disponível", "emHaver"]].map(([rot, campo]) => (
          <div key={campo} className="pl-barras">
            <span className="pl-barras-rot">{rot}</span>
            <div>
              {linhas.map(({ d, cor, c }) => {
                const v = c ? Number(c[campo as "aReceber"]) : 0;
                return (
                  <div key={d.id} className="pl-barra-linha" title={`${d.perfil_nome ?? d.nome}: ${brl(v)}`}>
                    <div className="pl-barra" style={{ width: `${Math.max(1, (Math.abs(v) / max) * 100)}%`, background: cor, opacity: v < 0 ? 0.45 : 1 }} />
                    <span>{brl(v)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <Legenda ativos={p.ativos} />
      </section>
      <section className="cartao">
        <h2>Em haver (disponível) mês a mês</h2>
        <div className="pl-colunas">
          {meses.map((m) => (
            <div key={m} className="pl-coluna">
              <div className="pl-coluna-barras">
                {p.ativos.map((d, i) => {
                  const v = p.contas[d.id]?.find((c) => c.comp === m)?.emHaver ?? 0;
                  return <div key={d.id} title={`${d.perfil_nome ?? d.nome} · ${nomeMes(m, true)}: ${brl(v)}`}
                    style={{ height: `${Math.max(2, (Math.abs(v) / maxH) * 100)}%`, background: CORES[i % CORES.length], opacity: v < 0 ? 0.45 : 1 }} />;
                })}
              </div>
              <span className="pequeno mudo">{nomeMes(m, true)}</span>
            </div>
          ))}
        </div>
        <Legenda ativos={p.ativos} />
      </section>
    </div>
  );
}
const Legenda = ({ ativos }: { ativos: Diretor[] }) => (
  <div className="pl-legenda">{ativos.map((d, i) => <span key={d.id}><i style={{ background: CORES[i % CORES.length] }} />{d.perfil_nome ?? d.nome}</span>)}</div>
);

/* ----------------------------------------------------------- ficha do mês */
function Ficha(p: Props & { diretor: Diretor }) {
  const c = p.contas[p.diretor.id]?.find((x) => x.comp === p.mes);
  const { pend, msg, rodar } = useAcao();
  const [bDesc, setBDesc] = useState(""), [bVal, setBVal] = useState("");
  const [fDesc, setFDesc] = useState(""), [fVal, setFVal] = useState(""), [fAte, setFAte] = useState("");
  const hojeLocal = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const [mTipo, setMTipo] = useState<"retirada" | "credito">("retirada"), [mVal, setMVal] = useState(""), [mDesc, setMDesc] = useState("");
  const [mData, setMData] = useState(hojeLocal.slice(0, 7) === p.mes ? hojeLocal : `${p.mes}-01`);
  if (!c) return null;
  const pode = p.podeEditar && !c.fechado;
  const nome = p.diretor.perfil_nome ?? p.diretor.nome;
  const comSugestao = c.pendentes.filter((l) => l.sugestao !== null);
  const anterior = p.contas[p.diretor.id]?.find((x) => x.comp === somaComp(p.mes, -1));

  return (
    <section className="cartao pl-ficha">
      <div className="pl-ficha-topo">
        <div>
          <h2 style={{ margin: 0 }}>{nome} · {nomeMes(p.mes)}</h2>
          <p className="pequeno mudo" style={{ margin: "2px 0 0" }}>
            {c.fechado ? `Mês fechado${c.fechadoEm ? ` em ${new Date(c.fechadoEm).toLocaleDateString("pt-BR")}` : ""}.` : "Mês aberto."}
            {p.diretor.centro_id ? "" : " Sem centro de custo ligado: os títulos do Flow não aparecem (aba Diretores)."}
          </p>
        </div>
        <div className="pl-acoes">
          <Aviso msg={msg} />
          <a className="botao secundario" href={`/prolabore/recibo?diretor=${p.diretor.id}&mes=${p.mes}`} target="_blank" rel="noopener">Recibo em PDF</a>
          {p.podeEditar && (c.fechado
            ? <button className="botao secundario" disabled={pend} onClick={() => rodar(() => fecharMes(p.diretor.id, p.mes, false))}>Reabrir mês</button>
            : <button className="botao" disabled={pend || c.pendentes.length > 0} title={c.pendentes.length ? "Marque todos os títulos antes de fechar" : ""}
                onClick={() => rodar(() => fecharMes(p.diretor.id, p.mes, true))}>Fechar mês</button>)}
        </div>
      </div>

      <div className="pl-grade">
        <div>
          {/* Em haver: créditos e retiradas */}
          <div className="pl-saldo">
            <div className="pl-saldo-topo">
              <div><span className="pl-rotulo">Disponível para retirar</span><div className={`pl-grande${c.emHaver < 0 ? " negativo" : ""}`}>{brl(c.emHaver)}</div></div>
              <p className="pequeno mudo" style={{ margin: 0, maxWidth: 360 }}>O que sobra de cada mês e os créditos avulsos somam aqui; cada retirada lançada abate na hora.</p>
            </div>
            {pode && (
              <form className="pl-form" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => {
                const r = await addMovimento(p.diretor.id, mTipo, mData, mVal, mDesc);
                if (r.ok) { setMVal(""); setMDesc(""); }
                return r;
              }); }}>
                <div className="pl-toggle">
                  <button type="button" className={mTipo === "retirada" ? "on desc" : ""} onClick={() => setMTipo("retirada")}>Retirada</button>
                  <button type="button" className={mTipo === "credito" ? "on nao" : ""} onClick={() => setMTipo("credito")}>Crédito</button>
                </div>
                <input placeholder="Valor" inputMode="decimal" value={mVal} onChange={(e) => setMVal(e.target.value)} style={{ width: 120 }} />
                <input type="date" value={mData} min={`${p.mes}-01`} max={`${p.mes}-31`} onChange={(e) => setMData(e.target.value)} style={{ width: 160 }} />
                <input placeholder={mTipo === "retirada" ? "Observação (Pix, transferência…)" : "Motivo (valor combinado, lucro…)"} value={mDesc} onChange={(e) => setMDesc(e.target.value)} />
                <button className="botao" disabled={pend}>{mTipo === "retirada" ? "Registrar retirada" : "Lançar crédito"}</button>
              </form>
            )}
            {pode && mTipo === "retirada" && (() => { const v = Number(mVal.replace(/\./g, "").replace(",", ".")); return v > c.emHaver ? <p className="pequeno" style={{ color: "#b4471f", margin: "4px 0 0" }}>Essa retirada passa do disponível ({brl(c.emHaver)}). Dá para lançar mesmo assim.</p> : null; })()}
            {(c.creditos.length + c.retiradas.length) > 0 && (
              <ul className="pl-lista" style={{ marginTop: 8 }}>
                {[...c.creditos, ...c.retiradas].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id).map((m) => (
                  <li key={m.id}>
                    <span>{dBR(m.data)} · {m.tipo === "credito" ? "Crédito" : "Retirada"}{m.descricao && <span className="pequeno mudo"> · {m.descricao}</span>}</span>
                    <b className={m.tipo === "credito" ? "pos" : "neg"}>{m.tipo === "credito" ? "+" : "−"} {brl(m.valor)}</b>
                    {pode && <button className="pl-x" title="Apagar" disabled={pend} onClick={() => rodar(() => apagarMovimento(m.id))}>×</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pró-labore por empresa */}
          <h3>Pró-labore por empresa</h3>
          <div className="pl-empresas">
            {p.empresas.map((e) => {
              const v = c.porEmpresa.find((x) => x.empresa === e.id)?.valor ?? 0;
              return (
                <label key={e.id} className="pl-empresa" style={{ borderLeftColor: e.cor ?? "#999" }}>
                  <span>{e.nome}</span>
                  {pode ? (
                    <input key={`${e.id}-${v}`} inputMode="decimal" defaultValue={v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""} placeholder="0,00"
                      onBlur={(ev) => { const t = ev.currentTarget.value; if (t !== (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "")) rodar(() => salvarValor(p.diretor.id, e.id, t || "0")); }}
                      onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }} />
                  ) : <b>{brl(v)}</b>}
                </label>
              );
            })}
          </div>
          {pode && <p className="pequeno mudo">O valor vale para os meses abertos; ao fechar o mês, ele fica guardado.</p>}

          {/* Bônus */}
          <h3>Bônus</h3>
          {c.bonus.length === 0 && <p className="pequeno mudo">Nenhum bônus no mês.</p>}
          <ul className="pl-lista">
            {c.bonus.map((b) => <ItemEditavel key={b.id} descricao={b.descricao} valor={Number(b.valor)} sinal="+" pode={pode} pend={pend}
              salvar={(d, v) => rodar(() => editarBonus(b.id, d, v))} apagar={() => rodar(() => apagarBonus(b.id))} />)}
          </ul>
          {pode && (
            <form className="pl-form" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => { const r = await addBonus(p.diretor.id, p.mes, bDesc, bVal); if (r.ok) { setBDesc(""); setBVal(""); } return r; }); }}>
              <input placeholder="Descrição (meta, campanha, comissão…)" value={bDesc} onChange={(e) => setBDesc(e.target.value)} />
              <input placeholder="Valor" inputMode="decimal" value={bVal} onChange={(e) => setBVal(e.target.value)} style={{ width: 120 }} />
              <button className="botao secundario" disabled={pend}>+ Bônus</button>
            </form>
          )}

          {/* Descontos fixos */}
          <h3>Descontos fixos</h3>
          {c.fixos.length === 0 && <p className="pequeno mudo">Nenhum desconto fixo neste mês.</p>}
          <ul className="pl-lista">
            {c.fixos.map((f) => <ItemEditavel key={f.id} descricao={f.descricao} valor={Number(f.valor)} sinal="−" pode={pode} pend={pend}
              extra={` · desde ${nomeMes(f.desde, true)}${f.ate ? ` até ${nomeMes(f.ate, true)}` : ""}`} ate={f.ate ?? ""} minAte={p.mes}
              salvar={(d, v, ate) => rodar(() => editarFixo(f.id, d, v, ate ?? ""))}
              apagar={() => rodar(() => encerrarFixo(f.id, f.desde === p.mes ? null : somaComp(p.mes, -1)))}
              tituloApagar={f.desde === p.mes ? "Apagar" : "Encerrar (vale até o mês passado)"} />)}
          </ul>
          {pode && (
            <form className="pl-form" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => { const r = await addFixo(p.diretor.id, fDesc, fVal, p.mes, fAte); if (r.ok) { setFDesc(""); setFVal(""); setFAte(""); } return r; }); }}>
              <input placeholder="Descrição (plano de saúde…)" value={fDesc} onChange={(e) => setFDesc(e.target.value)} />
              <input placeholder="Valor" inputMode="decimal" value={fVal} onChange={(e) => setFVal(e.target.value)} style={{ width: 110 }} />
              <input type="month" title="Até (opcional)" value={fAte} min={p.mes} onChange={(e) => setFAte(e.target.value)} style={{ width: 150 }} />
              <button className="botao secundario" disabled={pend}>+ Desconto</button>
            </form>
          )}
        </div>

        {/* Resumo da conta */}
        <aside className="pl-resumo">
          <h3 style={{ marginTop: 0 }}>Conta do mês</h3>
          <div className="pl-r"><span>Pró-labore</span><b>{brl(c.prolabore)}</b></div>
          <div className="pl-r"><span>+ Bônus</span><b className="pos">{brl(c.totalBonus)}</b></div>
          <div className="pl-r"><span>− Gastos descontados</span><b className="neg">{brl(c.totalGastos)}</b></div>
          <div className="pl-r"><span>− Descontos fixos</span><b className="neg">{brl(c.totalFixos)}</b></div>
          <div className="pl-r"><span>− INSS / IRPF (Flow)</span><b className="neg">{brl(c.totalImpostos)}</b></div>
          <div className="pl-r total"><span>= A receber no mês</span><b>{brl(c.aReceber)}</b></div>
          <div className="pl-r"><span>+ Créditos avulsos</span><b className="pos">{brl(c.totalCreditos)}</b></div>
          <div className="pl-r"><span>− Retiradas</span><b className="neg">{brl(c.totalRetiradas)}</b></div>
          <div className="pl-r"><span>Saldo do mês</span><b>{brl(c.saldoMes)}</b></div>
          {anterior && <div className="pl-r mudo"><span>Em haver até {nomeMes(anterior.comp, true)}</span><b>{brl(anterior.emHaver)}</b></div>}
          <div className="pl-r destaque"><span>Disponível para retirar</span><b>{brl(c.emHaver)}</b></div>
          {c.totalPago > 0 && <div className="pl-r mudo pequeno"><span>Pago pelo Flow (Pró-labore), só informação</span><span>{brl(c.totalPago)}</span></div>}
        </aside>
      </div>

      {/* Títulos do Flow */}
      <TitulosFlow c={c} pode={pode} pend={pend} rodar={rodar} nome={nome} />

      <Recolhe titulo="INSS e IRPF (Flow)" n={c.impostos.length} total={c.totalImpostos}><TabelaLanc linhas={c.impostos} /></Recolhe>
      <Recolhe titulo="Pagos pelo Flow na natureza Pró-labore (só informação, não abate)" n={c.pagos.length} total={c.totalPago}><TabelaLanc linhas={c.pagos} /></Recolhe>
      <Recolhe titulo="Fora da conta (Distribuição entre os sócios)" n={c.fora.length}><TabelaLanc linhas={c.fora} /></Recolhe>
    </section>
  );
}

/* Linha de bônus / desconto fixo com edição na própria linha */
function ItemEditavel({ descricao, valor, sinal, pode, pend, salvar, apagar, extra, ate, minAte, tituloApagar }: {
  descricao: string; valor: number; sinal: "+" | "−"; pode: boolean; pend: boolean; extra?: string; ate?: string; minAte?: string; tituloApagar?: string;
  salvar: (d: string, v: string, ate?: string) => void; apagar: () => void;
}) {
  const [ed, setEd] = useState(false);
  const [d, setD] = useState(descricao), [v, setV] = useState(valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })), [a, setA] = useState(ate ?? "");
  if (ed) return (
    <li className="pl-editando">
      <input value={d} onChange={(e) => setD(e.target.value)} autoFocus />
      <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" style={{ width: 120 }} />
      {ate !== undefined && <input type="month" value={a} min={minAte} onChange={(e) => setA(e.target.value)} title="Até (opcional)" style={{ width: 150 }} />}
      <button className="botao" disabled={pend} onClick={() => { salvar(d, v, a); setEd(false); }}>Salvar</button>
      <button className="botao secundario" onClick={() => { setEd(false); setD(descricao); }}>Cancelar</button>
    </li>
  );
  return (
    <li>
      <span>{descricao}{extra && <span className="pequeno mudo">{extra}</span>}</span>
      <b className={sinal === "+" ? "pos" : "neg"}>{sinal} {brl(valor)}</b>
      {pode && <button className="pl-x" title="Editar" onClick={() => setEd(true)}>✎</button>}
      {pode && <button className="pl-x" title={tituloApagar ?? "Apagar"} disabled={pend} onClick={apagar}>×</button>}
    </li>
  );
}

/* Todos os gastos do Flow do mês numa lista só, cada um com "Desconta / Não desconta" */
function TitulosFlow({ c, pode, pend, rodar, nome }: { c: ContaMes; pode: boolean; pend: boolean; rodar: (f: () => Promise<R>) => void; nome: string }) {
  const todos = [...c.pendentes, ...c.gastosDescontados, ...c.naoDescontados].sort((a, b) => a.data_baixa.localeCompare(b.data_baixa) || a.chave.localeCompare(b.chave));
  const [filtro, setFiltro] = useState<"todos" | "pendentes" | "desconta" | "nao">(c.pendentes.length ? "pendentes" : "todos");
  const linhas = todos.filter((l) => filtro === "todos" || (filtro === "pendentes" ? l.marcado === null : filtro === "desconta" ? l.marcado === true : l.marcado === false));
  const comSugestao = c.pendentes.filter((l) => l.sugestao !== null);
  const escolher = (l: Lanc, desc: boolean) => rodar(() => (l.marcado === desc ? desmarcar(l.chave) : marcar([l.chave], desc)));
  return (
    <>
      <h3>Títulos do Flow no mês <span className="contador">{todos.length}</span></h3>
      <p className="pequeno mudo" style={{ marginTop: 0 }}>
        Gastos do centro de custo de {nome} no Flow. Escolha em cada um se <b>desconta</b> dele ou <b>não desconta</b> (despesa da empresa).
        A escolha numa natureza vira sugestão para os próximos títulos dela.
      </p>
      <div className="pl-filtros">
        {([["pendentes", `Para marcar (${c.pendentes.length})`], ["desconta", `Descontam (${c.gastosDescontados.length})`], ["nao", `Não descontam (${c.naoDescontados.length})`], ["todos", `Todos (${todos.length})`]] as const)
          .map(([k, t]) => <button key={k} className={filtro === k ? "ativo" : ""} onClick={() => setFiltro(k)}>{t}</button>)}
        {pode && comSugestao.length > 0 && <button className="botao" style={{ marginLeft: "auto" }} disabled={pend} onClick={() => rodar(async () => {
          const sim = comSugestao.filter((l) => l.sugestao).map((l) => l.chave), nao = comSugestao.filter((l) => !l.sugestao).map((l) => l.chave);
          const a = sim.length ? await marcar(sim, true) : { ok: "" }; if (a.erro) return a;
          return nao.length ? marcar(nao, false) : a;
        })}>{comSugestao.length === 1 ? "Aceitar a sugestão" : `Aceitar as ${comSugestao.length} sugestões`}</button>}
        {pode && c.pendentes.length > 0 && <button className="botao secundario" style={comSugestao.length ? undefined : { marginLeft: "auto" }} disabled={pend}
          onClick={() => rodar(() => marcar(c.pendentes.map((l) => l.chave), false))}>Nenhum desconta</button>}
      </div>
      {linhas.length === 0 ? <p className="pequeno mudo">{filtro === "pendentes" ? "Nada para marcar." : "Nenhum título aqui."}</p> : (
        <div className="tabela-caixa"><table className="pl-tabela">
          <thead><tr><th>Baixa</th><th>Fornecedor</th><th>Natureza</th><th className="num">Valor</th><th>Entra como</th></tr></thead>
          <tbody>{linhas.map((l) => (
            <tr key={l.chave} className={l.marcado === null ? "pl-pendente" : ""}>
              <td>{dBR(l.data_baixa)}</td>
              <td>{l.pessoa ?? "—"}{l.descricao && <div className="pequeno mudo">{l.descricao.slice(0, 90)}</div>}</td>
              <td>{l.natureza ?? "—"}</td>
              <td className="num">{brl(Number(l.valor))}</td>
              <td>
                <div className={`pl-toggle${pode ? "" : " so-ler"}`}>
                  <button className={l.marcado === true ? "on desc" : l.marcado === null && l.sugestao === true ? "sug" : ""} disabled={!pode || pend}
                    onClick={() => escolher(l, true)}>Desconta</button>
                  <button className={l.marcado === false ? "on nao" : l.marcado === null && l.sugestao === false ? "sug" : ""} disabled={!pode || pend}
                    onClick={() => escolher(l, false)}>Não desconta</button>
                </div>
                {l.marcado === null && <div className="pequeno mudo">{l.sugestao === null ? "a marcar" : "sugestão destacada"}</div>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}

function Recolhe({ titulo, n, total, children }: { titulo: string; n: number; total?: number; children: React.ReactNode }) {
  if (!n) return null;
  return <details className="pl-recolhe"><summary>{titulo} <span className="contador">{n}</span>{total != null && <span className="mudo"> · {brl(total)}</span>}</summary>{children}</details>;
}

function TabelaLanc({ linhas, acoes, sugestao }: { linhas: Lanc[]; acoes?: (l: Lanc) => React.ReactNode; sugestao?: boolean }) {
  return (
    <div className="tabela-caixa"><table className="pl-tabela">
      <thead><tr><th>Baixa</th><th>Fornecedor</th><th>Natureza</th><th className="num">Valor</th>{sugestao && <th>Sugestão</th>}{acoes && <th></th>}</tr></thead>
      <tbody>{linhas.map((l) => (
        <tr key={l.chave}>
          <td>{dBR(l.data_baixa)}</td>
          <td>{l.pessoa ?? "—"}{l.descricao && <div className="pequeno mudo">{l.descricao.slice(0, 90)}</div>}</td>
          <td>{l.natureza ?? "—"}</td>
          <td className="num">{brl(Number(l.valor))}</td>
          {sugestao && <td className="pequeno">{l.sugestao === null ? <span className="mudo">—</span> : l.sugestao ? "descontar" : "não descontar"}</td>}
          {acoes && <td className="pl-acao-cel">{acoes(l)}</td>}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

/* ----------------------------------------------------------- ano */
function Ano(p: Props) {
  const ano = p.mes.slice(0, 4);
  const ativos = p.diretores.filter((d) => d.ativo);
  const linhasDe = (id: string) => (p.contas[id] ?? []).filter((c) => c.comp.startsWith(ano) && c.comp <= p.atual);
  const sum = (l: ContaMes[], f: (c: ContaMes) => number) => l.reduce((s, c) => s + f(c), 0);
  const exportar = () => {
    const cab = ["Diretor", "Mês", ...p.empresas.map((e) => e.nome), "Pró-labore", "Bônus", "Gastos descontados", "Descontos fixos", "INSS/IRPF", "A receber", "Créditos", "Retiradas", "Saldo do mês", "Em haver (disponível)", "Pago pelo Flow (informação)"];
    const n = (v: number) => v.toFixed(2).replace(".", ",");
    const rows = ativos.flatMap((d) => linhasDe(d.id).map((c) => [d.perfil_nome ?? d.nome, c.comp, ...c.porEmpresa.map((x) => n(x.valor)), n(c.prolabore), n(c.totalBonus), n(c.totalGastos), n(c.totalFixos), n(c.totalImpostos), n(c.aReceber), n(c.totalCreditos), n(c.totalRetiradas), n(c.saldoMes), n(c.emHaver), n(c.totalPago)]));
    const csv = "﻿" + [cab, ...rows].map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `prolabore-${ano}.csv`; a.click();
  };
  return (
    <>
      <div className="pl-mesnav">
        {Number(ano) > Number(INICIO.slice(0, 4)) ? <Link href={`/prolabore?aba=ano&mes=${Number(ano) - 1}-12`}>‹</Link> : <span className="mudo">‹</span>}
        <strong>{ano}</strong>
        <Link href={`/prolabore?aba=ano&mes=${Number(ano) + 1}-01`}>›</Link>
        <button className="botao secundario" style={{ marginLeft: "auto" }} onClick={exportar}>Exportar planilha</button>
      </div>
      <div className="pl-cards">
        {ativos.map((d, i) => {
          const l = linhasDe(d.id);
          return (
            <div key={d.id} className="pl-card" style={{ borderTopColor: CORES[i % CORES.length] }}>
              <div className="pl-card-topo"><Avatar nome={d.perfil_nome ?? d.nome} foto={d.foto} tamanho={36} /><strong>{d.perfil_nome ?? d.nome}</strong></div>
              <span className="pl-rotulo">Disponível no fim do período</span>
              <span className="pl-grande">{brl(l.at(-1)?.emHaver ?? 0)}</span>
              <div className="pl-linha"><span>Pró-labore</span><b>{brl(sum(l, (c) => c.prolabore))}</b></div>
              <div className="pl-linha"><span>Bônus</span><b>{brl(sum(l, (c) => c.totalBonus))}</b></div>
              <div className="pl-linha"><span>Descontos e impostos</span><b>{brl(sum(l, (c) => c.totalGastos + c.totalFixos + c.totalImpostos))}</b></div>
              <div className="pl-linha"><span>Créditos avulsos</span><b>{brl(sum(l, (c) => c.totalCreditos))}</b></div>
              <div className="pl-linha"><span>Retiradas</span><b>{brl(sum(l, (c) => c.totalRetiradas))}</b></div>
              {p.empresas.map((e) => <div key={e.id} className="pl-linha pequeno mudo"><span>{e.nome}</span><span>{brl(sum(l, (c) => c.porEmpresa.find((x) => x.empresa === e.id)?.valor ?? 0))}</span></div>)}
            </div>
          );
        })}
      </div>
      {ativos.map((d) => {
        const l = linhasDe(d.id);
        if (!l.length) return null;
        return (
          <section key={d.id} className="cartao" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0 }}>{d.perfil_nome ?? d.nome}</h2>
            <div className="tabela-caixa"><table className="pl-tabela">
              <thead><tr><th>Mês</th><th className="num">Pró-labore</th><th className="num">Bônus</th><th className="num">Descontos</th><th className="num">INSS/IRPF</th><th className="num">A receber</th><th className="num">Créditos</th><th className="num">Retiradas</th><th className="num">Disponível</th><th></th></tr></thead>
              <tbody>
                {l.map((c) => (
                  <tr key={c.comp}>
                    <td><Link href={`/prolabore?mes=${c.comp}&diretor=${d.id}`}>{nomeMes(c.comp)}</Link></td>
                    <td className="num">{brl(c.prolabore)}</td><td className="num">{brl(c.totalBonus)}</td><td className="num">{brl(c.totalGastos + c.totalFixos)}</td>
                    <td className="num">{brl(c.totalImpostos)}</td><td className="num"><b>{brl(c.aReceber)}</b></td><td className="num">{brl(c.totalCreditos)}</td><td className="num">{brl(c.totalRetiradas)}</td>
                    <td className="num"><b>{brl(c.emHaver)}</b></td><td className="pequeno">{c.fechado ? "fechado" : c.pendentes.length ? `${c.pendentes.length} p/ marcar` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        );
      })}
    </>
  );
}

/* ----------------------------------------------------------- diretores */
function Config(p: Props) {
  return (
    <section className="cartao">
      <h2 style={{ marginTop: 0 }}>Diretores</h2>
      <p className="pequeno mudo">Cada diretor é um centro de custo do Flow: os gastos desse centro aparecem para marcar e o que ele retira é lançado na ficha (Registrar retirada).</p>
      {p.diretores.map((d) => <LinhaDiretor key={d.id} d={d} {...p} />)}
    </section>
  );
}
function LinhaDiretor({ d, pessoas, centros, podeEditar }: Props & { d: Diretor }) {
  const [nome, setNome] = useState(d.nome), [perfil, setPerfil] = useState(d.perfil_id ?? ""), [centro, setCentro] = useState(d.centro_id ? String(d.centro_id) : ""), [ativo, setAtivo] = useState(d.ativo);
  const { pend, msg, rodar } = useAcao();
  return (
    <form className="pl-dir" onSubmit={(e) => { e.preventDefault(); rodar(() => salvarDiretor(d.id, { nome, perfil_id: perfil || null, centro_id: centro ? Number(centro) : null, ativo })); }}>
      <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} disabled={!podeEditar} /></label>
      <label>Pessoa (diretoria)<select value={perfil} onChange={(e) => setPerfil(e.target.value)} disabled={!podeEditar}>
        <option value="">— ninguém —</option>{pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
      <label>Centro de custo no Flow<select value={centro} onChange={(e) => setCentro(e.target.value)} disabled={!podeEditar}>
        <option value="">— nenhum —</option>{centros.map((x) => <option key={x.id} value={x.id}>{x.descricao}</option>)}</select></label>
      <label className="pl-check"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} disabled={!podeEditar} /> Ativo</label>
      {podeEditar && <button className="botao secundario" disabled={pend}>Salvar</button>}
      <Aviso msg={msg} />
    </form>
  );
}
