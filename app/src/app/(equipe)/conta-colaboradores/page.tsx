import type { Metadata } from "next";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/formato";
import { TelaConta, type Conta } from "./Formulario";

export const metadata: Metadata = { title: "Conta de colaboradores" };
export const dynamic = "force-dynamic";

export default async function ContaColaboradores({ searchParams }: { searchParams: Promise<{ colab?: string; valor?: string; motivo?: string }> }) {
  const q = await searchParams;
  const perfil = await perfilAtual();
  const sb = await supabaseUsuario();
  const [{ data: contas }, { data: parcelas }, { data: colabs }, { data: folhas }] = await Promise.all([
    sb.from("conta_colab").select("*").is("cancelado_em", null).order("criado_em", { ascending: false }).limit(500),
    sb.from("conta_colab_parcelas").select("conta_id, numero, competencia, valor"),
    sb.from("plat_docs").select("id, data").eq("colecao", "colab"),
    sb.from("plat_docs").select("id, data->>status").eq("colecao", "folhas"),
  ]);
  const fechadas = new Set((folhas ?? []).filter((f) => (f as unknown as { status: string }).status === "fechada").map((f) => f.id));
  const porConta = new Map<string, Conta["parcelasLista"]>();
  for (const p of parcelas ?? []) {
    porConta.set(p.conta_id, [...(porConta.get(p.conta_id) ?? []), { numero: p.numero, competencia: p.competencia, valor: p.valor, fechada: fechadas.has(p.competencia) }]);
  }
  const lista = ((contas ?? []) as Omit<Conta, "parcelasLista">[]).map((c) => ({ ...c, parcelasLista: (porConta.get(c.id) ?? []).sort((a, b) => a.numero - b.numero) }));
  const ativos = ((colabs ?? []) as { id: string; data: { nome?: string; desligamento?: string } }[])
    .filter((c) => c.data.nome && !c.data.desligamento).map((c) => ({ id: c.id, nome: String(c.data.nome) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const [a, m] = hojeSP().split("-").map(Number);
  const proxima = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Conta de colaboradores</h1>
          <p className="sub">Descontos na folha: valor, pessoa e motivo. Entra na folha do mês seguinte e aparece no recibo. Depois que a folha fecha, o desconto fica travado.</p>
        </div>
      </div>
      <TelaConta contas={lista} colabs={ativos} competenciaPadrao={proxima} podeEditar={!!perfil && ["equipe", "admin"].includes(perfil.papel)}
        inicial={q.motivo ? { colab: q.colab?.slice(0, 80), valor: q.valor?.slice(0, 20), motivo: q.motivo.slice(0, 300) } : undefined} />
    </>
  );
}
