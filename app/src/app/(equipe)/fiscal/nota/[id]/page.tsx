import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/server";
import { lerNfe, type Pessoa } from "@/lib/nfe-xml";
import { Imprimir } from "@/app/(equipe)/rh/candidatos/[id]/ficha/Imprimir";

export const metadata: Metadata = { title: "Nota fiscal" };
export const dynamic = "force-dynamic";

const brl = (v: number | null | undefined) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string | null | undefined) => d ? d.slice(0, 10).split("-").reverse().join("/") : "—";
const doc = (d: string | null) => !d ? "—" : d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : d;
const chaveFmt = (c: string | null) => c ? c.replace(/(\d{4})(?=\d)/g, "$1 ") : "—";
const ORIGEM: Record<string, string> = { recebida: "Nota recebida", saida_produto: "NF-e emitida (produto)", saida_servico: "NFS-e emitida (serviço)" };

function Bloco({ titulo, p }: { titulo: string; p: Pessoa }) {
  return (
    <div className="cartao" style={{ margin: 0 }}>
      <div className="pequeno mudo">{titulo}</div>
      <strong>{p.nome ?? "—"}</strong>{p.fantasia && <span className="mudo"> · {p.fantasia}</span>}
      <div className="pequeno">{doc(p.doc)}{p.ie ? ` · IE ${p.ie}` : ""}</div>
      {p.endereco && <div className="pequeno mudo">{p.endereco}</div>}
      {p.cidade && <div className="pequeno mudo">{p.cidade}</div>}
    </div>
  );
}

export default async function Nota({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseUsuario();
  const { data: n } = await sb.from("fiscal_notas").select("*").eq("id", Number(id)).maybeSingle();
  if (!n) notFound();
  const { data: x } = await sb.from("fiscal_xml").select("xml").eq("origem", n.origem).eq("flow_id", n.flow_id).maybeSingle();
  const nfe = x?.xml ? lerNfe(x.xml) : null;
  const links = (n.extras?.links ?? {}) as { danfe?: string | null; xml?: string | null };
  const p = (nome: string | null, cnpj: string | null): Pessoa => ({ nome, fantasia: null, doc: cnpj, ie: null, endereco: null, cidade: null });

  return (
    <div className="ficha">
      <div className="nao-imprimir" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <Link className="pequeno" href={`/fiscal?mes=${n.competencia ?? ""}`}>← PIS e COFINS</Link>
        <span style={{ flex: 1 }} />
        {x?.xml ? <a className="botao secundario" href={`/fiscal/nota/${n.id}/xml`}>Baixar XML</a> : <span className="pequeno mudo">XML ainda não baixado do Flow</span>}
        {links.danfe && <a className="botao secundario" href={links.danfe} target="_blank" rel="noreferrer">Abrir DANFE do Flow ↗</a>}
      </div>
      <Imprimir />
      <h1 style={{ marginBottom: 2 }}>{n.tipo_doc === "nfse" ? "NFS-e" : "NF-e"} nº {nfe?.numero ?? n.numero}{nfe?.serie ? ` · série ${nfe.serie}` : ""}</h1>
      <p className="sub" style={{ marginTop: 0 }}>
        {ORIGEM[n.origem] ?? n.origem} · emitida em {br(nfe?.emissao ?? n.data_emissao)}{nfe?.natureza ? ` · ${nfe.natureza}` : ""}
        {n.status === "cancelada" && <strong style={{ color: "var(--perigo)" }}> · CANCELADA</strong>}
      </p>
      {(nfe?.chave || n.chave) && <p className="pequeno" style={{ fontFamily: "monospace" }}>Chave: {chaveFmt(nfe?.chave ?? n.chave)}{nfe?.protocolo ? ` · Protocolo ${nfe.protocolo}` : ""}</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12, margin: "12px 0" }}>
        <Bloco titulo="Emitente" p={nfe?.emitente ?? p(n.emitente_nome, n.emitente_cnpj)} />
        <Bloco titulo="Destinatário" p={nfe?.destinatario ?? p(n.dest_nome, n.dest_cnpj)} />
      </div>
      {nfe?.itens.length ? (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CFOP</th><th className="num">Qtd.</th><th className="num">Unitário</th><th className="num">Total</th></tr></thead>
            <tbody>
              {nfe.itens.map((i, k) => (
                <tr key={k}><td className="pequeno">{i.codigo}</td><td>{i.descricao}</td><td className="pequeno">{i.ncm}</td><td className="pequeno">{i.cfop}</td>
                  <td className="num">{i.quantidade?.toLocaleString("pt-BR")} {i.unidade}</td><td className="num">{brl(i.unitario)}</td><td className="num">{brl(i.total)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : n.descricao ? <div className="cartao" style={{ margin: 0 }}><div className="pequeno mudo">Itens / serviço</div>{n.descricao}</div> : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, marginTop: 12 }}>
        {([
          ["Produtos", nfe?.totais.produtos ?? n.valor_produtos], ["Serviços", n.valor_servicos], ["Frete", nfe?.totais.frete], ["Desconto", nfe?.totais.desconto],
          ["ICMS", nfe?.totais.icms ?? n.icms_xml], ["IPI", nfe?.totais.ipi ?? n.ipi_xml], ["PIS", nfe?.totais.pis ?? n.pis_xml], ["COFINS", nfe?.totais.cofins ?? n.cofins_xml],
          ["ISS", n.iss_xml], ["Total da nota", nfe?.totais.nota ?? n.valor_total],
        ] as [string, number | null | undefined][]).filter(([, v]) => v != null && Number(v) !== 0).map(([t, v]) => (
          <div key={t} className="cartao" style={{ margin: 0, padding: 10 }}><div className="pequeno mudo">{t}</div><strong>{brl(v)}</strong></div>
        ))}
      </div>
      {nfe?.informacoes && <div className="cartao" style={{ marginTop: 12 }}><div className="pequeno mudo">Informações complementares</div><div className="pequeno" style={{ whiteSpace: "pre-wrap" }}>{nfe.informacoes}</div></div>}
      {Array.isArray(n.correcoes) && n.correcoes.length > 0 && (
        <div className="cartao" style={{ marginTop: 12 }}><div className="pequeno mudo">Cartas de correção</div>
          {n.correcoes.map((c: { numero?: string; data?: string; texto?: string }, i: number) => <p key={i} className="pequeno">Nº {c.numero}{c.data ? ` · ${br(c.data)}` : ""}: {c.texto || "texto não informado"}</p>)}</div>
      )}
      <p className="pequeno mudo" style={{ marginTop: 16 }}>Espelho montado pela Central a partir do XML guardado; não substitui o DANFE oficial.</p>
    </div>
  );
}
