import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/paginar";
import { dataHora, hojeSP } from "@/lib/formato";
import { Tabela, type Conta } from "./Tabela";

export const metadata: Metadata = { title: "Contas a pagar" };
export const dynamic = "force-dynamic";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const somaDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ABAS = [["vencidos", "Vencidas"], ["hoje", "Hoje"], ["semana", "Próximos 7 dias"], ["mes", "Próximos 30 dias"], ["todos", "Tudo em aberto"]] as const;

export default async function Pagar({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const sp = await searchParams;
  const aba = (ABAS.find(([a]) => a === sp.aba)?.[0] ?? "hoje") as (typeof ABAS)[number][0];
  const hoje = hojeSP(), em7 = somaDias(hoje, 7), em30 = somaDias(hoje, 30);
  const sb = await supabaseUsuario();
  const teste = await sb.from("pagar_abertos_v").select("flow_id").limit(1);
  if (teste.error) return (
    <div className="cartao"><h1 style={{ marginTop: 0 }}>Contas a pagar</h1>
      <p className="mudo">Rode o SQL <code>20261209000055_contas_a_pagar.sql</code> e republique a função do DFC para ligar esta tela.</p></div>
  );
  const { data: todas } = await todasAsLinhas<Conta>((de, ate) => sb.from("pagar_abertos_v").select("*").order("vencimento", { nullsFirst: false }).order("flow_id").range(de, ate));
  const grupos = {
    vencidos: todas.filter((c) => c.vencimento && c.vencimento < hoje),
    hoje: todas.filter((c) => c.vencimento === hoje),
    semana: todas.filter((c) => c.vencimento && c.vencimento > hoje && c.vencimento <= em7),
    mes: todas.filter((c) => c.vencimento && c.vencimento > hoje && c.vencimento <= em30),
    todos: todas,
  };
  const soma = (l: Conta[]) => l.reduce((t, c) => t + Number(c.valor || 0), 0);
  const ultima = todas.map((c) => c.sincronizado_em).sort().pop();

  return (
    <>
      <p className="pequeno" style={{ marginBottom: 8 }}><Link href="/area/financeiro">← Financeiro</Link></p>
      <div className="cabecalho">
        <div>
          <h1>Contas a pagar</h1>
          <p className="sub">Títulos do contas a pagar do Flow ainda não baixados{ultima ? ` · atualizado ${dataHora(ultima)}` : ""}. Pagou no Flow, some daqui na próxima sincronização.</p>
        </div>
      </div>
      {!todas.length && <div className="aviso-portal" style={{ marginBottom: 14 }}>Nada em aberto ainda. Se acabou de rodar o SQL, a lista aparece depois da próxima rodada do DFC (republique a função).</div>}
      <div className="grade-resumo" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 14 }}>
        {([["vencidos", "Vencidas"], ["hoje", "Vencem hoje"], ["semana", "Próximos 7 dias"], ["mes", "Próximos 30 dias"]] as const).map(([k, t]) => (
          <Link key={k} href={`/pagar?aba=${k}`} className="cartao" style={{ padding: 12, margin: 0, textDecoration: "none", color: "inherit", outline: aba === k ? "2px solid var(--marca, #124735)" : undefined }}>
            <div className="pequeno mudo">{t}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: k === "vencidos" && grupos.vencidos.length ? "var(--perigo)" : undefined }}>{brl(soma(grupos[k]))}</div>
            <div className="pequeno mudo">{grupos[k].length} conta(s){k !== "mes" && grupos[k].some((c) => c.agendado) ? ` · ${grupos[k].filter((c) => c.agendado).length} agendada(s)` : ""}</div>
          </Link>
        ))}
      </div>
      <div className="abas" style={{ marginBottom: 12 }}>
        {ABAS.map(([k, t]) => <Link key={k} href={`/pagar?aba=${k}`} className={aba === k ? "ativo" : ""}>{t}<span className="contador">{grupos[k].length}</span></Link>)}
      </div>
      <Tabela contas={grupos[aba]} hoje={hoje} />
    </>
  );
}
