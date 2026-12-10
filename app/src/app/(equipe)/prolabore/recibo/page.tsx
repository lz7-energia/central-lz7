import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/formato";
import { carregarProlabore, contaDoDiretor, emHaverDoDiretor, nomeMes, INICIO } from "@/lib/prolabore";
import { Imprimir } from "../../rh/candidatos/[id]/ficha/Imprimir";

export const metadata: Metadata = { title: "Recibo de pró-labore" };
export const dynamic = "force-dynamic";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (d: string) => d.split("-").reverse().join("/");

export default async function Recibo({ searchParams }: { searchParams: Promise<{ diretor?: string; mes?: string }> }) {
  const q = await searchParams;
  if (!q.diretor || !q.mes || !/^\d{4}-\d{2}$/.test(q.mes) || q.mes < INICIO) notFound();
  const sb = await supabaseUsuario();
  const dados = await carregarProlabore(sb, q.mes);
  const d = dados.diretores.find((x) => x.id === q.diretor);
  const c = d ? contaDoDiretor(dados, d.id, q.mes).find((x) => x.comp === q.mes) : null;
  if (!d || !c) notFound();
  const eh = emHaverDoDiretor(dados, d.id, Number(q.mes.slice(0, 4)));
  const nomeE = (id: string) => dados.empresas.find((e) => e.id === id)?.nome ?? "Sem empresa";
  const nome = d.perfil_nome ?? d.nome;
  const empresas = dados.empresas.map((e) => ({ ...e, valor: c.porEmpresa.find((x) => x.empresa === e.id)?.valor ?? 0 })).filter((e) => e.valor > 0);
  return (
    <div className="ficha">
      <Imprimir />
      <div className="ficha-topo">
        <div><span className="pequeno mudo">Recibo de pró-labore</span><h1>{nome}</h1></div>
        <div style={{ textAlign: "right" }}><strong>{nomeMes(q.mes)}</strong><div className="pequeno mudo">{d.nome}</div></div>
      </div>
      {!c.fechado && <p className="pequeno" style={{ color: "#b4471f" }}>Mês ainda aberto: os valores podem mudar até o fechamento.</p>}
      <h2>Pró-labore por empresa</h2>
      <table className="pl-rec"><tbody>
        {empresas.length ? empresas.map((e) => <tr key={e.id}><td>{e.nome}</td><td className="num">{brl(e.valor)}</td></tr>) : <tr><td colSpan={2} className="mudo">Sem valor cadastrado.</td></tr>}
        <tr className="tot"><td>Total do pró-labore</td><td className="num">{brl(c.prolabore)}</td></tr>
      </tbody></table>
      {c.bonus.length > 0 && <><h2>Bônus</h2><table className="pl-rec"><tbody>
        {c.bonus.map((b) => <tr key={b.id}><td>{b.descricao}</td><td className="num">+ {brl(Number(b.valor))}</td></tr>)}
      </tbody></table></>}
      {(c.gastosDescontados.length + c.fixos.length + c.impostos.length) > 0 && <><h2>Descontos</h2><table className="pl-rec"><tbody>
        {c.fixos.map((f) => <tr key={`f${f.id}`}><td>{f.descricao}</td><td className="num">− {brl(Number(f.valor))}</td></tr>)}
        {c.impostos.map((l) => <tr key={l.chave}><td>{l.natureza} ({dBR(l.data_baixa)})</td><td className="num">− {brl(Number(l.valor))}</td></tr>)}
        {c.gastosDescontados.map((l) => <tr key={l.chave}><td>{l.natureza} · {l.pessoa ?? ""} ({dBR(l.data_baixa)})</td><td className="num">− {brl(Number(l.valor))}</td></tr>)}
      </tbody></table></>}
      <h2>Resumo</h2>
      <table className="pl-rec"><tbody>
        <tr><td>A receber no mês</td><td className="num"><b>{brl(c.aReceber)}</b></td></tr>
        {c.totalPago !== 0 && <>
        <tr><td>Já pago pelo Flow</td><td className="num">{brl(c.totalPago)}</td></tr>
        <tr className="tot"><td>{c.faltaPagar < 0 ? "Pago a mais" : "Falta pagar"}</td><td className="num">{brl(Math.abs(c.faltaPagar))}</td></tr>
        </>}
      </tbody></table>
      {eh.combinado > 0 && <><h2>Em haver de {eh.ano}</h2><table className="pl-rec"><tbody>
        <tr><td className="mudo">Empresa</td><td className="num mudo">Combinado</td><td className="num mudo">Retirado</td><td className="num mudo">Ainda pode tirar</td></tr>
        {eh.porEmpresa.filter((x) => x.combinado || x.retirado).map((x) => <tr key={x.empresa || "sem"}><td>{nomeE(x.empresa)}</td><td className="num">{brl(x.combinado)}</td><td className="num">{brl(x.retirado)}</td><td className="num">{brl(x.disponivel)}</td></tr>)}
        <tr className="tot"><td>Total</td><td className="num">{brl(eh.combinado)}</td><td className="num">{brl(eh.retirado)}</td><td className="num">{brl(eh.disponivel)}</td></tr>
      </tbody></table></>}
      <div className="pl-assinatura"><div /><span>{nome}</span></div>
      <p className="pequeno mudo" style={{ marginTop: 24 }}>Emitido pela Central LZ7 em {dBR(hojeSP())}.</p>
    </div>
  );
}
