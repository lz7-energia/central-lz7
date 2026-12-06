import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { semCodigo } from "@/lib/recebiveis";

export const metadata: Metadata = { title: "Busca" };
export const dynamic = "force-dynamic";

type Achado = { titulo: string; detalhe?: string; href: string };
type Grupo = { nome: string; itens: Achado[] };

/** Tira caracteres que quebram o filtro do PostgREST (vírgula, parênteses, curingas). */
const limpar = (q: string) => q.replace(/[%*,()\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

export default async function Busca({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: bruto = "" } = await searchParams;
  const q = limpar(bruto);
  const digitos = q.replace(/\D/g, "");
  const grupos: Grupo[] = [];

  if (q.length >= 2) {
    const sb = await supabaseUsuario();
    const like = `%${q}%`;
    const placa = q.replace(/[^a-z0-9]/gi, "").toUpperCase();
    const [clientes, projetos, pedidos, carros, colabs, notas, docs, candidatos] = await Promise.all([
      sb.from("clientes_flow").select("flow_id, nome, apelido, cnpj_cpf")
        .or([`nome.ilike.${like}`, `apelido.ilike.${like}`, digitos.length >= 5 ? `cnpj_cpf.ilike.%${digitos}%` : ""].filter(Boolean).join(",")).limit(8),
      sb.from("pedidos_venda").select("flow_id, numero, codigo_projeto, cliente, cliente_apelido, bruto->cliente->>id")
        .or(`codigo_projeto.ilike.${like},numero.eq.${q.replace(/\D/g, "") || "0"}`).limit(8),
      sb.from("pedidos").select("id, protocolo, status, tipos_pedido(nome), solicitantes(nome)").ilike("protocolo", like).limit(8),
      placa.length >= 3 ? sb.from("frota_veiculos").select("id, placa, modelo").or(`placa.ilike.%${placa}%,modelo.ilike.${like}`).limit(8) : { data: [] },
      sb.from("plat_docs").select("id, data->>nome, data->>setor, data->>desligamento").eq("colecao", "colab").ilike("data->>nome", like).limit(8),
      digitos.length >= 3 ? sb.from("fiscal_notas").select("id, numero, origem, emitente_nome, dest_nome, data_emissao").eq("numero", digitos).limit(8) : { data: [] },
      sb.from("arq_documentos").select("id, titulo, arquivo_nome, validade").or(`titulo.ilike.${like},arquivo_nome.ilike.${like}`).limit(8),
      sb.from("rh_candidatos").select("id, nome, cidade, rh_vagas(cargo, local)").ilike("nome", like).limit(8),
    ]);
    type R = Record<string, unknown>;
    const lista = (r: { data: unknown }) => (r.data ?? []) as R[];
    const s = (v: unknown) => (v == null ? "" : String(v));

    grupos.push({ nome: "Clientes", itens: lista(clientes).map((c) => ({
      titulo: semCodigo(s(c.apelido)) || s(c.nome) || "Cliente",
      detalhe: [s(c.nome) !== (semCodigo(s(c.apelido)) || s(c.nome)) ? s(c.nome) : "", s(c.cnpj_cpf)].filter(Boolean).join(" · "),
      href: `/clientes/${encodeURIComponent(s(c.flow_id))}` })) });
    grupos.push({ nome: "Projetos e pedidos de venda", itens: lista(projetos).map((p) => ({
      titulo: `${s(p.codigo_projeto) || `Pedido ${s(p.numero)}`} · ${semCodigo(s(p.cliente_apelido)) || s(p.cliente)}`, detalhe: `Pedido de venda ${s(p.numero)}`,
      href: p.id ? `/clientes/${encodeURIComponent(s(p.id))}` : `/painel?busca=${encodeURIComponent(s(p.codigo_projeto) || s(p.numero))}` })) });
    grupos.push({ nome: "Pedidos do portal", itens: lista(pedidos).map((p) => ({
      titulo: `${s(p.protocolo)} · ${s((p.tipos_pedido as R | null)?.nome) || "Pedido"}`, detalhe: s((p.solicitantes as R | null)?.nome),
      href: `/pedidos/${s(p.id)}` })) });
    grupos.push({ nome: "Frota", itens: lista(carros).map((c) => ({ titulo: s(c.placa), detalhe: s(c.modelo), href: `/frota/${s(c.id)}` })) });
    grupos.push({ nome: "Colaboradores", itens: lista(colabs).map((c) => ({
      titulo: s(c.nome), detalhe: [s(c.setor), c.desligamento ? "desligado" : ""].filter(Boolean).join(" · "), href: "/colaboradores" })) });
    grupos.push({ nome: "Notas fiscais (PIS e COFINS)", itens: lista(notas).map((n) => ({
      titulo: `NF ${s(n.numero)} · ${s(n.origem) === "recebida" ? s(n.emitente_nome) : s(n.dest_nome)}`,
      detalhe: `${s(n.origem) === "recebida" ? "recebida" : "emitida"}${n.data_emissao ? ` em ${s(n.data_emissao).split("-").reverse().join("/")}` : ""}`,
      href: `/fiscal?mes=${s(n.data_emissao).slice(0, 7)}` })) });
    grupos.push({ nome: "Documentos da empresa", itens: lista(docs).map((d) => ({
      titulo: s(d.titulo), detalhe: [s(d.arquivo_nome), d.validade ? `vale até ${s(d.validade).split("-").reverse().join("/")}` : ""].filter(Boolean).join(" · "),
      href: `/arquivos-abrir/${s(d.id)}` })) });
    grupos.push({ nome: "Candidatos (RH)", itens: lista(candidatos).map((c) => ({
      titulo: s(c.nome), detalhe: [[s((c.rh_vagas as R | null)?.cargo), s((c.rh_vagas as R | null)?.local)].filter(Boolean).join(" · "), s(c.cidade)].filter(Boolean).join(" · "), href: `/rh/candidatos/${s(c.id)}` })) });
  }
  const achados = grupos.filter((g) => g.itens.length);

  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Busca</h1>
          <p className="sub">Clientes, projetos, protocolos do portal, placas, colaboradores, notas, documentos e candidatos.</p>
        </div>
      </div>
      <form action="/busca" className="filtros">
        <input type="search" name="q" defaultValue={bruto} placeholder="Nome, CPF/CNPJ, código do projeto, protocolo, placa, número da nota…" autoFocus
          style={{ minWidth: 360, flex: 1 }} aria-label="Buscar" />
        <button className="botao">Buscar</button>
      </form>
      {q.length < 2 ? <p className="mudo">Digite pelo menos 2 letras.</p>
        : achados.length === 0 ? <p className="mudo">Nada encontrado para “{q}”.</p>
        : (
          <div className="busca-grupos">
            {achados.map((g) => (
              <section key={g.nome} className="busca-grupo">
                <h2>{g.nome}<span className="contador">{g.itens.length}{g.itens.length === 8 ? "+" : ""}</span></h2>
                <ul>
                  {g.itens.map((i, n) => (
                    <li key={n}><Link href={i.href}><strong>{i.titulo}</strong></Link>{i.detalhe && <span className="pequeno mudo">{i.detalhe}</span>}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
    </>
  );
}
