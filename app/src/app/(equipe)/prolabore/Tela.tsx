"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/Avatar";
import { nomeMes, somaComp, valoresDoMes, INICIO, type ContaMes, type Diretor, type EmHaver, type Lanc, type Vigencia } from "@/lib/prolabore-comum";
import { addBonus, addFixo, addMovimento, apagarBonus, apagarMovimento, apagarValor, desmarcar, editarBonus, editarFixo, encerrarFixo, fecharMes, marcar,
  salvarDiretor, salvarEmHaver, salvarValor, type R } from "./acoes";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brl0 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dBR = (d: string) => d.split("-").reverse().join("/");
const num2 = (v: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "");
const CORES = ["#124735", "#2a78d6", "#b5651d", "#7b4bb7"];

type Empresa = { id: string; nome: string; cor: string | null };
type Props = {
  aba: "geral" | "ano" | "config" | "mes" | "emhaver" | "fixos"; mes: string; atual: string; diretorSel: string | null; hoje: string;
  vigencias: Vigencia[];
  diretores: Diretor[]; empresas: Empresa[];
  contas: Record<string, ContaMes[]>; emhaver: Record<string, EmHaver>;
  pessoas: { id: string; nome: string }[]; centros: { id: number; descricao: string }[];
  podeEditar: boolean;
};

function useAcao() {
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<R | null>(null);
  const rodar = (f: () => Promise<R>) => start(async () => { const r = await f(); setMsg(r); if (r.ok) setTimeout(() => setMsg(null), 2500); });
  return { pend, msg, rodar };
}
const Aviso = ({ msg }: { msg: R | null }) => (msg ? <span className={`pl-aviso ${msg.erro ? "erro" : ""}`}>{msg.erro ?? msg.ok}</span> : null);
const nomeEmp = (es: Empresa[], id: string) => es.find((e) => e.id === id)?.nome ?? "Sem empresa";
const corEmp = (es: Empresa[], id: string) => es.find((e) => e.id === id)?.cor ?? "#9aa5a1";

/* Campo de valor que salva ao sair (ou Enter) */
function CampoValor({ valor, pode, salvar, largura }: { valor: number; pode: boolean; salvar: (t: string) => void; largura?: number }) {
  if (!pode) return <b>{brl(valor)}</b>;
  return (
    <input key={valor} className="pl-campo" inputMode="decimal" defaultValue={num2(valor)} placeholder="0,00" style={largura ? { width: largura } : undefined}
      onBlur={(ev) => { const t = ev.currentTarget.value; if (t !== num2(valor)) salvar(t || "0"); }}
      onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }} />
  );
}

export function TelaProlabore(p: Props) {
  const ativos = p.diretores.filter((d) => d.ativo);
  const ano = Number(p.mes.slice(0, 4));
  const dir = p.diretorSel ? p.diretores.find((d) => d.id === p.diretorSel) ?? null : null;
  const link = (diretor: string | null, aba: string | null) => {
    const u = new URLSearchParams({ mes: p.mes });
    if (diretor) u.set("diretor", diretor);
    if (aba) u.set("aba", aba);
    return `/prolabore?${u}`;
  };
  const nomeDir = (d: Diretor) => d.perfil_nome ?? d.nome;
  const pendDir = (d: Diretor) => p.contas[d.id]?.find((x) => x.comp === p.mes)?.pendentes.length ?? 0;
  return (
    <div className="pl">
      <div className="cabecalho">
        <div>
          <h1>Pró-labore da diretoria</h1>
          {!p.podeEditar && <p className="sub">Só a diretoria e o administrador editam.</p>}
        </div>
      </div>

      <nav className="pl-nav" aria-label="Escolher o que ver">
        <div className="pl-quem">
          <Link href={link(null, null)} className={!dir ? "ativo" : ""}>Todos</Link>
          {ativos.map((d) => (
            <Link key={d.id} href={link(d.id, p.aba === "emhaver" || p.aba === "fixos" ? p.aba : null)} className={dir?.id === d.id ? "ativo" : ""}>
              <Avatar nome={nomeDir(d)} foto={d.foto} tamanho={24} />{nomeDir(d)}
              {pendDir(d) > 0 && <span className="contador">{pendDir(d)}</span>}
            </Link>
          ))}
        </div>
        <div className="abas abas-rolar">
          {dir ? (<>
            <Link href={link(dir.id, null)} className={p.aba === "mes" ? "ativo" : ""}>Mês</Link>
            <Link href={link(dir.id, "emhaver")} className={p.aba === "emhaver" ? "ativo" : ""}>Em haver {ano}</Link>
            <Link href={link(dir.id, "fixos")} className={p.aba === "fixos" ? "ativo" : ""}>Valores fixos</Link>
          </>) : (<>
            <Link href={link(null, null)} className={p.aba === "geral" ? "ativo" : ""}>Visão geral</Link>
            <Link href={link(null, "ano")} className={p.aba === "ano" ? "ativo" : ""}>Ano</Link>
            <Link href={link(null, "config")} className={p.aba === "config" ? "ativo" : ""}>Diretores</Link>
          </>)}
        </div>
      </nav>

      {dir ? (
        p.aba === "emhaver" ? <EmHaverBloco {...p} diretor={dir} nome={nomeDir(dir)} />
        : p.aba === "fixos" ? <Fixos {...p} diretor={dir} nome={nomeDir(dir)} />
        : <MesBloco {...p} diretor={dir} nome={nomeDir(dir)} />
      ) : p.aba === "config" ? <Config {...p} /> : p.aba === "ano" ? <Ano {...p} /> : ativos.length === 0 ? (
        <p className="mudo">Nenhum diretor cadastrado. Veja a aba Diretores.</p>
      ) : (
        <div className="pl-cards">
          {ativos.map((d, i) => {
            const c = p.contas[d.id]?.find((x) => x.comp === p.mes);
            const e = p.emhaver[d.id];
            const pct = e && e.combinado > 0 ? Math.min(100, Math.max(0, (e.retirado / e.combinado) * 100)) : 0;
            return (
              <Link key={d.id} href={link(d.id, null)} className="pl-card" style={{ borderTopColor: CORES[i % CORES.length] }}>
                <div className="pl-card-topo">
                  <Avatar nome={nomeDir(d)} foto={d.foto} tamanho={44} />
                  <div><strong>{nomeDir(d)}</strong><div className="pequeno mudo">{d.perfil_nome ? d.nome : ""}</div></div>
                  {c && c.pendentes.length > 0 && <span className="pl-selo alerta" style={{ marginLeft: "auto" }}>{c.pendentes.length} para marcar</span>}
                </div>
                {c && (
                  <div className="pl-card-mes">
                    <span>Pró-labore de {nomeMes(p.mes, true)}</span>
                    <b>{brl(c.aReceber)}</b>
                    <span className="pequeno mudo">{c.prolabore === 0 ? "sem valor fixo cadastrado" : c.pendentes.length ? "a receber, com títulos para marcar" : "a receber"}</span>
                  </div>
                )}
                <span className="pl-rotulo">Em haver {ano} · ainda pode tirar</span>
                <span className={`pl-grande${e && e.disponivel < 0 ? " negativo" : ""}`}>{brl0(e?.disponivel ?? 0)}</span>
                <div className="pl-barra-progresso" title={`Retirado ${brl(e?.retirado ?? 0)} de ${brl(e?.combinado ?? 0)}`}><div style={{ width: `${pct}%` }} /></div>
                <span className="pequeno mudo">{e && e.combinado > 0 ? `${brl0(e.retirado)} retirados de ${brl0(e.combinado)} combinados` : "Nenhum valor combinado para o ano"}</span>
                <span className="pl-card-abrir">Abrir →</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- valores fixos do diretor */
function Fixos(p: Props & { diretor: Diretor; nome: string }) {
  const { pend, msg, rodar } = useAcao();
  const pode = p.podeEditar;
  const minhas = p.vigencias.filter((v) => v.diretor_id === p.diretor.id);
  const agora = valoresDoMes(p.vigencias, p.diretor.id, p.atual);
  const totalAgora = Object.values(agora).reduce((a, b) => a + b, 0);
  const [emp, setEmp] = useState(p.empresas[0]?.id ?? ""), [val, setVal] = useState(""), [desde, setDesde] = useState(p.atual);
  const c = p.contas[p.diretor.id]?.find((x) => x.comp === p.atual);
  const [fDesc, setFDesc] = useState(""), [fVal, setFVal] = useState(""), [fDesde, setFDesde] = useState(p.atual), [fAte, setFAte] = useState("");
  const fixos = c?.fixos ?? [];
  return (
    <>
      <section className="cartao pl-bloco">
        <div className="pl-bloco-topo">
          <div>
            <h2>Pró-labore fixo por empresa · {p.nome}</h2>
            <p className="pequeno mudo">Quanto {p.nome} tira por mês em cada empresa. Cada valor vale a partir do mês escolhido, até você cadastrar outro.</p>
          </div>
          <div className="pl-total-grande"><span>Por mês hoje</span><strong>{brl(totalAgora)}</strong></div>
        </div>

        <div className="pl-emp-grade">
          {p.empresas.map((e) => {
            const hist = minhas.filter((v) => v.empresa_id === e.id).sort((a, b) => b.desde.localeCompare(a.desde));
            const atualV = agora[e.id] ?? 0;
            const proximo = hist.find((v) => v.desde > p.atual);
            const vigente = hist.find((v) => v.desde <= p.atual);
            return (
              <div key={e.id} className="pl-emp-card" style={{ borderTopColor: e.cor ?? "#9aa5a1" }}>
                <span className="pl-emp-nome">{e.nome}</span>
                <span className="pl-emp-disp">{atualV ? `${brl(atualV)}/mês` : <span className="mudo">não tira</span>}</span>
                <span className="pequeno mudo">{vigente ? `desde ${nomeMes(vigente.desde, true)}` : "nenhum valor cadastrado"}</span>
                {proximo && <span className="pequeno" style={{ color: "var(--marca)" }}>muda para {brl(proximo.valor)} em {nomeMes(proximo.desde, true)}</span>}
                {pode && <button type="button" className="botao secundario pequeno" style={{ marginTop: 8 }} onClick={() => { setEmp(e.id); setVal(atualV ? num2(atualV) : ""); setDesde(p.atual); document.getElementById("pl-novo-valor")?.focus(); }}>Mudar valor</button>}
                {hist.length > 1 && (
                  <details className="pl-recolhe" style={{ marginTop: 8 }}>
                    <summary>Histórico <span className="contador">{hist.length}</span></summary>
                    <ul className="pl-lista">
                      {hist.map((v) => (
                        <li key={v.desde}><span>a partir de {nomeMes(v.desde, true)}</span><b>{brl(v.valor)}</b>
                          {pode && <button className="pl-x" title="Apagar este valor" disabled={pend} onClick={() => rodar(() => apagarValor(p.diretor.id, e.id, v.desde))}>×</button>}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          })}
        </div>

        {pode && (
          <form className="pl-retirada" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => { const r = await salvarValor(p.diretor.id, emp, val || "0", desde); if (r.ok) setVal(""); return r; }); }}>
            <strong>Cadastrar valor fixo</strong>
            <select value={emp} onChange={(ev) => setEmp(ev.target.value)} aria-label="Empresa">
              {p.empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
            <input id="pl-novo-valor" placeholder="Valor por mês" inputMode="decimal" value={val} onChange={(ev) => setVal(ev.target.value)} style={{ width: 140 }} />
            <label className="pequeno mudo" style={{ display: "flex", alignItems: "center", gap: 6 }}>vale a partir de
              <input type="month" value={desde} min={INICIO} onChange={(ev) => setDesde(ev.target.value)} style={{ width: 150 }} /></label>
            <button className="botao" disabled={pend}>Salvar</button>
            <Aviso msg={msg} />
            <span className="pequeno mudo" style={{ flexBasis: "100%" }}>Para parar de tirar por uma empresa, salve 0. Meses já fechados não mudam.</span>
          </form>
        )}
        {!pode && <Aviso msg={msg} />}
      </section>

      <section className="cartao pl-bloco">
        <h2>Descontos fixos · {p.nome}</h2>
        <p className="pequeno mudo">Saem todo mês do pró-labore (plano de saúde, por exemplo), do mês de início até o fim, se tiver.</p>
        {fixos.length === 0 && <p className="pequeno mudo">Nenhum desconto fixo valendo em {nomeMes(p.atual, true)}.</p>}
        <ul className="pl-lista">
          {fixos.map((f) => <ItemEditavel key={f.id} descricao={f.descricao} valor={Number(f.valor)} sinal="−" pode={pode} pend={pend}
            extra={` · desde ${nomeMes(f.desde, true)}${f.ate ? ` até ${nomeMes(f.ate, true)}` : ""}`} ate={f.ate ?? ""} minAte={p.atual}
            salvar={(d, v, ate) => rodar(() => editarFixo(f.id, d, v, ate ?? ""))}
            apagar={() => rodar(() => encerrarFixo(f.id, f.desde === p.atual ? null : somaComp(p.atual, -1)))}
            tituloApagar={f.desde === p.atual ? "Apagar" : "Encerrar (vale até o mês passado)"} />)}
        </ul>
        {pode && (
          <form className="pl-form" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => { const r = await addFixo(p.diretor.id, fDesc, fVal, fDesde, fAte); if (r.ok) { setFDesc(""); setFVal(""); setFAte(""); } return r; }); }}>
            <input placeholder="Descrição (plano de saúde…)" value={fDesc} onChange={(e) => setFDesc(e.target.value)} />
            <input placeholder="Valor" inputMode="decimal" value={fVal} onChange={(e) => setFVal(e.target.value)} style={{ width: 110 }} />
            <input type="month" title="Desde" value={fDesde} min={INICIO} onChange={(e) => setFDesde(e.target.value)} style={{ width: 150 }} />
            <input type="month" title="Até (opcional)" value={fAte} min={fDesde} onChange={(e) => setFAte(e.target.value)} style={{ width: 150 }} />
            <button className="botao secundario" disabled={pend}>+ Desconto</button>
          </form>
        )}
      </section>
    </>
  );
}

function EmHaverBloco(p: Props & { diretor: Diretor; nome: string }) {
  const e = p.emhaver[p.diretor.id];
  const ano = e.ano;
  const { pend, msg, rodar } = useAcao();
  const pode = p.podeEditar;
  const hojeNoAno = p.hoje.startsWith(String(ano)) ? p.hoje : `${ano}-01-01`;
  const [emp, setEmp] = useState(""), [val, setVal] = useState(""), [data, setData] = useState(hojeNoAno), [obs, setObs] = useState("");
  const dispEmp = e.porEmpresa.find((x) => x.empresa === emp)?.disponivel ?? 0;
  const valNum = Number(val.replace(/\s|R\$/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return (
    <section className="cartao pl-bloco">
      <div className="pl-bloco-topo">
        <div>
          <h2>Em haver de {ano} · {p.nome}</h2>
          <p className="pequeno mudo">Valor combinado para tirar a mais no ano, por empresa. Cada retirada abate da empresa de onde saiu.</p>
        </div>
        <div className="pl-total-grande">
          <span>Ainda pode tirar</span>
          <strong className={e.disponivel < 0 ? "negativo" : ""}>{brl(e.disponivel)}</strong>
        </div>
      </div>

      <div className="pl-emp-grade">
        {e.porEmpresa.map((x) => {
          const pct = x.combinado > 0 ? Math.min(100, Math.max(0, (x.retirado / x.combinado) * 100)) : 0;
          return (
            <div key={x.empresa || "sem"} className="pl-emp-card" style={{ borderTopColor: corEmp(p.empresas, x.empresa) }}>
              <span className="pl-emp-nome">{nomeEmp(p.empresas, x.empresa)}</span>
              <span className={`pl-emp-disp${x.disponivel < 0 ? " negativo" : ""}`}>{brl(x.disponivel)}</span>
              <div className="pl-barra-progresso fina"><div style={{ width: `${pct}%`, background: corEmp(p.empresas, x.empresa) }} /></div>
              <div className="pl-emp-linha"><span>Combinado</span>
                {x.empresa ? <CampoValor valor={x.combinado} pode={pode} largura={110} salvar={(t) => rodar(() => salvarEmHaver(p.diretor.id, ano, x.empresa, t))} /> : <b>{brl(x.combinado)}</b>}
              </div>
              <div className="pl-emp-linha"><span>Retirado</span><b>{brl(x.retirado)}</b></div>
            </div>
          );
        })}
      </div>

      {pode && (
        <form className="pl-retirada" onSubmit={(ev) => { ev.preventDefault(); rodar(async () => {
          const r = await addMovimento(p.diretor.id, "retirada", data, val, obs, emp);
          if (r.ok) { setVal(""); setObs(""); }
          return r;
        }); }}>
          <strong>Registrar retirada</strong>
          <select value={emp} onChange={(ev) => setEmp(ev.target.value)}>
            <option value="">De qual empresa?</option>
            {p.empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
          <input placeholder="Valor" inputMode="decimal" value={val} onChange={(ev) => setVal(ev.target.value)} style={{ width: 120 }} />
          <input type="date" value={data} min={`${ano}-01-01`} max={`${ano}-12-31`} onChange={(ev) => setData(ev.target.value)} style={{ width: 160 }} />
          <input placeholder="Observação (Pix, transferência…)" value={obs} onChange={(ev) => setObs(ev.target.value)} />
          <button className="botao" disabled={pend}>Registrar</button>
          <Aviso msg={msg} />
          {emp && valNum > dispEmp && <span className="pl-aviso erro" style={{ flexBasis: "100%" }}>Passa do que ainda pode tirar da {nomeEmp(p.empresas, emp)} ({brl(dispEmp)}). Dá para registrar mesmo assim.</span>}
        </form>
      )}
      {!pode && <Aviso msg={msg} />}

      <details className="pl-recolhe" open={e.retiradas.length > 0 && e.retiradas.length <= 6}>
        <summary>Retiradas de {ano} <span className="contador">{e.retiradas.length}</span>{e.retirado > 0 && <span className="mudo"> · {brl(e.retirado)}</span>}</summary>
        {e.retiradas.length === 0 ? <p className="pequeno mudo">Nenhuma retirada no ano.</p> : (
          <ul className="pl-lista">
            {e.retiradas.map((m) => (
              <li key={m.id}>
                <span>{dBR(m.data)} · <b>{nomeEmp(p.empresas, m.empresa_id ?? "")}</b>{m.descricao && <span className="pequeno mudo"> · {m.descricao}</span>}</span>
                <b className="neg">− {brl(m.valor)}</b>
                {pode && <button className="pl-x" title="Apagar" disabled={pend} onClick={() => rodar(() => apagarMovimento(m.id))}>×</button>}
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

/* ----------------------------------------------------------- pró-labore do mês */
function MesBloco(p: Props & { diretor: Diretor; nome: string }) {
  const c = p.contas[p.diretor.id]?.find((x) => x.comp === p.mes);
  const { pend, msg, rodar } = useAcao();
  const [bDesc, setBDesc] = useState(""), [bVal, setBVal] = useState("");
  if (!c) return null;
  const pode = p.podeEditar && !c.fechado;
  const lk = (m: string) => `/prolabore?mes=${m}&diretor=${p.diretor.id}`;

  return (
    <section className="cartao pl-bloco">
      <div className="pl-bloco-topo">
        <div>
          <div className="pl-mesnav">
            {p.mes > INICIO ? <Link href={lk(somaComp(p.mes, -1))} aria-label="Mês anterior">‹</Link> : <span className="mudo">‹</span>}
            <h2 style={{ margin: 0 }}>Pró-labore de {nomeMes(p.mes)}</h2>
            <Link href={lk(somaComp(p.mes, 1))} aria-label="Próximo mês">›</Link>
          </div>
          <p className="pequeno mudo">
            {c.fechado ? `Mês fechado${c.fechadoEm ? ` em ${new Date(c.fechadoEm).toLocaleDateString("pt-BR")}` : ""}.` : "Mês aberto."}
            {p.diretor.centro_id ? "" : " Sem centro de custo ligado: os títulos do Flow não aparecem (aba Diretores)."}
            {p.mes !== p.atual && <> <Link href={lk(p.atual)}>Ir para o mês atual</Link></>}
          </p>
        </div>
        <div className="pl-acoes">
          <Aviso msg={msg} />
          <a className="botao secundario" href={`/prolabore/recibo?diretor=${p.diretor.id}&mes=${p.mes}`} target="_blank" rel="noopener">Recibo</a>
          {p.podeEditar && (c.fechado
            ? <button className="botao secundario" disabled={pend} onClick={() => rodar(() => fecharMes(p.diretor.id, p.mes, false))}>Reabrir mês</button>
            : <button className="botao" disabled={pend || c.pendentes.length > 0} title={c.pendentes.length ? "Marque todos os títulos antes de fechar" : ""}
                onClick={() => rodar(() => fecharMes(p.diretor.id, p.mes, true))}>Fechar mês</button>)}
        </div>
      </div>

      <div className="pl-grade">
        <div>
          <h3>Pró-labore por empresa</h3>
          <div className="pl-empresas">
            {c.porEmpresa.filter((x) => x.valor > 0).map((x) => (
              <div key={x.empresa} className="pl-empresa" style={{ borderLeftColor: corEmp(p.empresas, x.empresa) }}>
                <span>{nomeEmp(p.empresas, x.empresa)}</span><b>{brl(x.valor)}</b>
              </div>
            ))}
            {c.prolabore === 0 && <p className="pequeno mudo">Nenhum valor fixo cadastrado para este mês.</p>}
          </div>
          <p className="pequeno" style={{ margin: "6px 0 0" }}>
            {c.fechado ? <span className="mudo">Mês fechado: valores guardados no fechamento.</span> : <Link href={`/prolabore?mes=${p.mes}&diretor=${p.diretor.id}&aba=fixos`}>Mudar os valores fixos →</Link>}
          </p>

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

          <h3>Descontos fixos</h3>
          {c.fixos.length === 0 ? <p className="pequeno mudo">Nenhum neste mês.</p> : (
            <ul className="pl-lista">
              {c.fixos.map((f) => <li key={f.id}><span>{f.descricao}</span><b className="neg">− {brl(Number(f.valor))}</b></li>)}
            </ul>
          )}
        </div>

        <aside className="pl-resumo">
          <h3 style={{ marginTop: 0 }}>Conta do mês</h3>
          <div className="pl-r"><span>Pró-labore</span><b>{brl(c.prolabore)}</b></div>
          <div className="pl-r"><span>+ Bônus</span><b className="pos">{brl(c.totalBonus)}</b></div>
          <div className="pl-r"><span>− Descontados do Flow</span><b className="neg">{brl(c.totalGastos)}</b></div>
          <div className="pl-r"><span>− Descontos fixos</span><b className="neg">{brl(c.totalFixos)}</b></div>
          {c.totalImpostos !== 0 && <div className="pl-r"><span>− INSS / IRPF (Flow)</span><b className="neg">{brl(c.totalImpostos)}</b></div>}
          <div className="pl-r destaque"><span>A receber</span><b>{brl(c.aReceber)}</b></div>
          {c.totalPago !== 0 && <>
          <div className="pl-r"><span>− Já pago (Flow)</span><b>{brl(c.totalPago)}</b></div>
          <div className={`pl-r total${c.faltaPagar < -0.004 ? " neg" : ""}`}><span>{c.faltaPagar < -0.004 ? "Pago a mais" : "Falta pagar"}</span><b>{brl(Math.abs(c.faltaPagar))}</b></div>
          </>}
        </aside>
      </div>

      <TitulosFlow c={c} pode={pode} pend={pend} rodar={rodar} nome={p.nome} />
      <Recolhe titulo="INSS e IRPF (Flow)" n={c.impostos.length} total={c.totalImpostos}><TabelaLanc linhas={c.impostos} /></Recolhe>
      <Recolhe titulo="Pagos pelo Flow (natureza Pró-labore)" n={c.pagos.length} total={c.totalPago}><TabelaLanc linhas={c.pagos} /></Recolhe>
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
        Tudo o que saiu no centro de custo de {nome} no Flow, inclusive o próprio pró-labore e o INSS/IRPF: nada desconta sozinho.
        Escolha em cada um se <b>desconta</b> do pró-labore dele ou <b>não desconta</b> (despesa da empresa).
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
  const max = Math.max(1, ...ativos.map((d) => p.emhaver[d.id]?.combinado ?? 0));
  const exportar = () => {
    const n = (v: number) => v.toFixed(2).replace(".", ",");
    const cab = ["Diretor", "Mês", ...p.empresas.map((e) => e.nome), "Pró-labore", "Bônus", "Gastos descontados", "Descontos fixos", "INSS/IRPF", "A receber", "Pago (Flow)", "Falta pagar"];
    const rows = ativos.flatMap((d) => linhasDe(d.id).map((c) => [d.perfil_nome ?? d.nome, c.comp, ...c.porEmpresa.map((x) => n(x.valor)), n(c.prolabore), n(c.totalBonus), n(c.totalGastos), n(c.totalFixos), n(c.totalImpostos), n(c.aReceber), n(c.totalPago), n(c.faltaPagar)]));
    const cab2 = ["Diretor", "Empresa", "Em haver combinado", "Retirado", "Ainda pode tirar"];
    const rows2 = ativos.flatMap((d) => (p.emhaver[d.id]?.porEmpresa ?? []).map((x) => [d.perfil_nome ?? d.nome, nomeEmp(p.empresas, x.empresa), n(x.combinado), n(x.retirado), n(x.disponivel)]));
    const linha = (r: string[]) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";");
    const csv = "﻿" + [cab, ...rows].map(linha).join("\r\n") + "\r\n\r\n" + [cab2, ...rows2].map(linha).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `prolabore-${ano}.csv`; a.click();
  };
  return (
    <>
      <div className="pl-mesnav" style={{ marginBottom: 16 }}>
        {Number(ano) > Number(INICIO.slice(0, 4)) ? <Link href={`/prolabore?aba=ano&mes=${Number(ano) - 1}-12`}>‹</Link> : <span className="mudo">‹</span>}
        <h2 style={{ margin: 0 }}>{ano}</h2>
        <Link href={`/prolabore?aba=ano&mes=${Number(ano) + 1}-01`}>›</Link>
        <button className="botao secundario" style={{ marginLeft: "auto" }} onClick={exportar}>Exportar planilha</button>
      </div>

      <section className="cartao pl-bloco">
        <h2>Em haver de {ano}: comparar diretores</h2>
        {ativos.map((d, i) => {
          const e = p.emhaver[d.id];
          if (!e) return null;
          return (
            <div key={d.id} className="pl-comp">
              <span className="pl-comp-nome">{d.perfil_nome ?? d.nome}</span>
              <div className="pl-comp-barra" title={`Combinado ${brl(e.combinado)} · retirado ${brl(e.retirado)}`}>
                <div className="pl-comp-total" style={{ width: `${(e.combinado / max) * 100}%`, borderColor: CORES[i % CORES.length] }}>
                  <div style={{ width: `${e.combinado > 0 ? Math.min(100, (e.retirado / e.combinado) * 100) : 0}%`, background: CORES[i % CORES.length] }} />
                </div>
              </div>
              <span className="pl-comp-val"><b>{brl0(e.disponivel)}</b> para tirar<br /><span className="pequeno mudo">{brl0(e.retirado)} de {brl0(e.combinado)}</span></span>
            </div>
          );
        })}
        <div className="pl-legenda"><span><i style={{ background: "#124735" }} />Retirado</span><span><i style={{ background: "#fff", border: "2px solid #124735" }} />Combinado</span></div>
      </section>

      {ativos.map((d) => {
        const l = linhasDe(d.id);
        const e = p.emhaver[d.id];
        return (
          <section key={d.id} className="cartao pl-bloco">
            <h2>{d.perfil_nome ?? d.nome}</h2>
            <div className="tabela-caixa"><table className="pl-tabela">
              <thead><tr><th>Empresa</th><th className="num">Em haver combinado</th><th className="num">Retirado</th><th className="num">Ainda pode tirar</th><th className="num">Pró-labore no ano</th></tr></thead>
              <tbody>
                {(e?.porEmpresa ?? []).map((x) => (
                  <tr key={x.empresa || "sem"}><td>{nomeEmp(p.empresas, x.empresa)}</td><td className="num">{brl(x.combinado)}</td><td className="num">{brl(x.retirado)}</td>
                    <td className="num"><b>{brl(x.disponivel)}</b></td><td className="num">{brl(sum(l, (c) => c.porEmpresa.find((y) => y.empresa === x.empresa)?.valor ?? 0))}</td></tr>
                ))}
                {e && <tr className="pl-tot"><td>Total</td><td className="num">{brl(e.combinado)}</td><td className="num">{brl(e.retirado)}</td><td className="num"><b>{brl(e.disponivel)}</b></td><td className="num">{brl(sum(l, (c) => c.prolabore))}</td></tr>}
              </tbody>
            </table></div>
            {l.length > 0 && (
              <div className="tabela-caixa" style={{ marginTop: 12 }}><table className="pl-tabela">
                <thead><tr><th>Mês</th><th className="num">Pró-labore</th><th className="num">Bônus</th><th className="num">Descontos</th><th className="num">INSS/IRPF</th><th className="num">A receber</th><th className="num">Pago (Flow)</th><th className="num">Falta pagar</th><th></th></tr></thead>
                <tbody>
                  {l.map((c) => (
                    <tr key={c.comp}>
                      <td><Link href={`/prolabore?mes=${c.comp}&diretor=${d.id}`}>{nomeMes(c.comp)}</Link></td>
                      <td className="num">{brl(c.prolabore)}</td><td className="num">{brl(c.totalBonus)}</td><td className="num">{brl(c.totalGastos + c.totalFixos)}</td>
                      <td className="num">{brl(c.totalImpostos)}</td><td className="num"><b>{brl(c.aReceber)}</b></td><td className="num">{brl(c.totalPago)}</td>
                      <td className="num">{brl(c.faltaPagar)}</td><td className="pequeno">{c.fechado ? "fechado" : c.pendentes.length ? `${c.pendentes.length} p/ marcar` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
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
