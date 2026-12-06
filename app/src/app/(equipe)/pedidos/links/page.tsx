import type { Metadata } from "next";
import { LinkPortalGeral } from "@/components/LinkPortalGeral";
import { antirroboLigado } from "@/lib/antirrobo";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { dataHora } from "@/lib/formato";
import { LinkPessoal } from "../[id]/Extras";

export const metadata: Metadata = { title: "Links do portal" };
export const dynamic = "force-dynamic";

type Colab = { id: string; data: { nome?: string; setor?: string; unidade?: string; desligamento?: string; telCorp?: string; telPessoal?: string } };
type Setor = { data: { nome?: string; coordenadorId?: string; porUnidade?: boolean; coordenadores?: Record<string, string> } };

export default async function LinksPortal({ searchParams }: { searchParams: Promise<{ ver?: string; busca?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseUsuario();
  const [{ data: colabs }, { data: setores }, { data: links }, { data: espera }] = await Promise.all([
    sb.from("plat_docs").select("id, data").eq("colecao", "colab"),
    sb.from("plat_docs").select("data").eq("colecao", "setores"),
    sb.from("portal_links").select("colab_id, criado_em, criado_por"),
    sb.from("pedidos").select("gestor_colab_id").eq("status", "aguardando_aprovacao"),
  ]);
  const gestorDe = new Map<string, string[]>(); // colab → setores que coordena
  for (const s of (setores ?? []) as Setor[]) {
    const ids = s.data.porUnidade ? Object.entries(s.data.coordenadores ?? {}).map(([u, id]) => [id, `${s.data.nome} (${u})`]) : [[s.data.coordenadorId, s.data.nome]];
    for (const [id, nome] of ids) if (id) gestorDe.set(id, [...(gestorDe.get(id) ?? []), String(nome ?? "")]);
  }
  const link = new Map((links ?? []).map((l) => [l.colab_id, l]));
  const aguardando = new Map<string, number>();
  for (const p of espera ?? []) if (p.gestor_colab_id) aguardando.set(p.gestor_colab_id, (aguardando.get(p.gestor_colab_id) ?? 0) + 1);
  const busca = (sp.busca || "").trim().toLowerCase();
  const soGestores = sp.ver === "gestores";
  const pessoas = ((colabs ?? []) as Colab[])
    .filter((c) => c.data.nome && !c.data.desligamento)
    .filter((c) => !soGestores || gestorDe.has(c.id))
    .filter((c) => !busca || [c.data.nome, c.data.setor].some((x) => (x || "").toLowerCase().includes(busca)))
    .sort((a, b) => (aguardando.get(b.id) ?? 0) - (aguardando.get(a.id) ?? 0) || String(a.data.nome).localeCompare(String(b.data.nome), "pt-BR"));

  return (
    <>
      <p className="pequeno" style={{ marginBottom: 8 }}><Link href="/pedidos">← Pedidos</Link></p>
      <div className="cabecalho">
        <div>
          <h1>Links do portal</h1>
          <p className="sub">Cada pessoa tem um link só dela, sem senha: vê os pedidos que fez e, se for coordenadora de setor, valida os pedidos de compra e serviço da equipe dela. Mande por WhatsApp uma vez; ela guarda.</p>
        </div>
      </div>
      <LinkPortalGeral antirrobo={antirroboLigado()} />
      <div className="filtros">
        <div className="abas">
          <Link href="/pedidos/links" className={!soGestores ? "ativo" : ""}>Todos</Link>
          <Link href="/pedidos/links?ver=gestores" className={soGestores ? "ativo" : ""}>Gestores<span className="contador">{gestorDe.size}</span></Link>
        </div>
        <form action="/pedidos/links" className="filtros" style={{ margin: 0 }}>
          {soGestores && <input type="hidden" name="ver" value="gestores" />}
          <input type="search" name="busca" placeholder="Nome ou setor" defaultValue={sp.busca} aria-label="Buscar" />
        </form>
      </div>
      <div className="tabela-caixa">
        <table>
          <thead><tr><th>Pessoa</th><th>Setor</th><th>Link</th><th>Enviar</th></tr></thead>
          <tbody>
            {pessoas.length === 0 && <tr><td colSpan={4} className="vazio">Ninguém aqui. O cadastro vem de Colaboradores e folha (os gestores são os coordenadores dos setores).</td></tr>}
            {pessoas.map((c) => {
              const l = link.get(c.id);
              const n = aguardando.get(c.id) ?? 0;
              return (
                <tr key={c.id}>
                  <td>
                    <strong>{c.data.nome}</strong>
                    {gestorDe.has(c.id) && <div className="pequeno mudo">Gestor de {gestorDe.get(c.id)!.join(", ")}</div>}
                    {n > 0 && <div><span className="etiqueta roxo">{n} para validar</span></div>}
                  </td>
                  <td className="pequeno">{[c.data.setor, c.data.unidade].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="pequeno mudo">{l ? `criado em ${dataHora(l.criado_em)}${l.criado_por ? ` por ${l.criado_por}` : ""}` : "ainda não criado"}</td>
                  <td><LinkPessoal colabId={c.id} nome={String(c.data.nome)} telefone={c.data.telCorp || c.data.telPessoal} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
