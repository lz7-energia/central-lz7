import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/formato";
import { Catalogo, Guias, type Guia, type Pessoa } from "./Tela";
import type { Obrigacao } from "./acoes";

export const metadata: Metadata = { title: "Calendário de obrigações" };
export const dynamic = "force-dynamic";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const somaMes = (m: string, n: number) => { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export default async function Obrigacoes({ searchParams }: { searchParams: Promise<{ mes?: string; aba?: string }> }) {
  const sp = await searchParams;
  const hoje = hojeSP();
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : hoje.slice(0, 7);
  const aba = sp.aba === "catalogo" ? "catalogo" : "guias";
  const sb = await supabaseUsuario();
  // gera as guias que faltam (mês atual e anteriores) antes de mostrar
  const gerar = await sb.rpc("fis_gerar_guias");
  if (gerar.error) return (
    <div className="cartao"><h1 style={{ marginTop: 0 }}>Calendário de obrigações</h1>
      <p className="mudo">Rode o SQL <code>20261209000054_obrigacoes_fiscais.sql</code> para ligar esta tela.</p></div>
  );
  const fimMes = somaMes(mes, 1) + "-01";
  const [{ data: guias }, { data: atrasadas }, { data: obrig }, { data: pessoas }] = await Promise.all([
    sb.from("fis_guias").select("*, fis_obrigacoes(nome, empresa, tem_valor, responsavel_id, ativo)").gte("vencimento", mes + "-01").lt("vencimento", fimMes).order("vencimento"),
    sb.from("fis_guias").select("id, vencimento, competencia, fis_obrigacoes(nome)").lt("vencimento", hoje).not("situacao", "in", "(paga,nao_se_aplica)").order("vencimento"),
    sb.from("fis_obrigacoes").select("*").order("ordem").order("nome"),
    sb.from("perfis").select("id, nome").eq("ativo", true).neq("papel", "obras").order("nome"),
  ]);
  const lista = (guias ?? []) as unknown as Guia[];
  const nomes = Object.fromEntries((pessoas ?? []).map((p) => [p.id, p.nome]));
  const ligadas = (obrig ?? []).filter((o) => o.ativo).length;
  const atras = (atrasadas ?? []).filter((g) => !lista.some((l) => l.id === g.id));

  return (
    <>
      <p className="pequeno" style={{ marginBottom: 8 }}><Link href="/area/fiscal">← Fiscal</Link></p>
      <div className="cabecalho">
        <div>
          <h1>Calendário de obrigações</h1>
          <p className="sub">Guias e entregas do mês, com a guia, o comprovante e o responsável. Cada uma vira tarefa no planner de quem cuida.</p>
        </div>
      </div>
      <div className="abas" style={{ marginBottom: 14 }}>
        <Link href={`/fiscal/obrigacoes?mes=${mes}`} className={aba === "guias" ? "ativo" : ""}>Guias do mês</Link>
        <Link href={`/fiscal/obrigacoes?mes=${mes}&aba=catalogo`} className={aba === "catalogo" ? "ativo" : ""}>Obrigações<span className="contador">{ligadas}</span></Link>
      </div>
      {ligadas === 0 && (
        <div className="aviso-portal alerta-portal" style={{ marginBottom: 14 }}>
          Nenhuma obrigação ligada ainda. A lista em <Link href={`/fiscal/obrigacoes?mes=${mes}&aba=catalogo`}>Obrigações</Link> é uma sugestão:
          confira os dias com o escritório, escolha o responsável e ligue as que valem para a LZ7.
        </div>
      )}
      {aba === "guias" ? (
        <>
          {atras.length > 0 && (
            <div className="aviso-portal alerta-portal" style={{ marginBottom: 14 }}>
              <strong>{atras.length} vencida(s) sem pagar de outros meses:</strong>{" "}
              {atras.slice(0, 6).map((g, i) => {
                const o = g.fis_obrigacoes as unknown as { nome: string } | null;
                return <span key={g.id}>{i > 0 && " · "}<Link href={`/fiscal/obrigacoes?mes=${g.vencimento.slice(0, 7)}`}>{o?.nome} {g.competencia.slice(5)}/{g.competencia.slice(0, 4)}</Link></span>;
              })}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <Link className="botao secundario pequeno" href={`/fiscal/obrigacoes?mes=${somaMes(mes, -1)}`}>‹</Link>
            <strong>Vencimentos de {nomeMes(mes)}</strong>
            <Link className="botao secundario pequeno" href={`/fiscal/obrigacoes?mes=${somaMes(mes, 1)}`}>›</Link>
            {mes !== hoje.slice(0, 7) && <Link className="pequeno" href="/fiscal/obrigacoes">voltar para este mês</Link>}
          </div>
          <Guias guias={lista} hoje={hoje} nomes={nomes} />
        </>
      ) : (
        <Catalogo obrigacoes={(obrig ?? []) as unknown as Obrigacao[]} pessoas={(pessoas ?? []) as Pessoa[]} />
      )}
    </>
  );
}
