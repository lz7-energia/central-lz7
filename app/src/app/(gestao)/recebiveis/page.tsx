import type { Metadata } from "next";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import type { Atualizacao, EstadoPeticao, Interacao, Peticao, Recebivel, Situacao } from "@/lib/recebiveis";
import { dataHora, hojeSP } from "@/lib/formato";
import { Tabela } from "./Tabela";
import { todasAsLinhas } from "@/lib/paginar";

export const metadata: Metadata = { title: "Recebíveis" };
export const dynamic = "force-dynamic";

const ABAS = ["vencidos", "a_vencer", "recebidos", "excluidos"] as const;

/** Dia útil anterior (seg–sex) a uma data ISO. */
function diaUtilAnterior(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() - 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

export default async function Recebiveis({ searchParams }: { searchParams: Promise<{ aba?: string; busca?: string; peticao?: string }> }) {
  const q = await searchParams;
  const abaInicial = ABAS.find((a) => a === q.aba);
  const perfil = await perfilAtual();
  const sb = await supabaseUsuario();
  const hoje = hojeSP();

  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const fimDeSemana = dow === 0 || dow === 6;
  const [{ data, error }, { data: atualizacoes }, { data: sinc }, { data: sits }, { data: pets }, { data: listaPet }, { data: ints }, { data: fones }] = await Promise.all([
    todasAsLinhas<Recebivel>((de, ate) => sb.from("recebiveis").select("*").order("flow_id").range(de, ate)),
    sb.from("cobranca_atualizacoes").select("*").order("concluida_em", { ascending: false }).limit(6),
    sb.from("titulos_receber").select("sincronizado_em").order("sincronizado_em", { ascending: false }).limit(1),
    sb.from("cobranca_situacoes").select("*").order("ordem").order("rotulo"),
    sb.from("cobranca_peticoes").select("*").order("dia", { ascending: false }).limit(15),
    sb.rpc("cobranca_peticao_lista"),
    todasAsLinhas<{ titulo_flow_id: string } & Interacao>((de, ate) =>
      sb.from("cobranca_ultima_interacao").select("titulo_flow_id, em, tipo, por").order("titulo_flow_id").range(de, ate)),
    todasAsLinhas<{ flow_id: string; telefone: string }>((de, ate) =>
      sb.from("clientes_flow").select("flow_id, telefone").not("telefone", "is", null).order("flow_id").range(de, ate)),
  ]);
  // telefone (para o WhatsApp) só dos clientes com título em aberto
  const emAberto = new Set(data.filter((t) => t.estado === "vencido" || t.estado === "a_vencer").map((t) => t.id_cliente));
  const telefones: Record<string, string> = Object.fromEntries(fones
    .filter((f) => emAberto.has(f.flow_id) && f.telefone.replace(/\D/g, "").length >= 10).map((f) => [f.flow_id, f.telefone]));
  // Petição de cobrança: a de hoje e a do dia útil anterior, se não foi finalizada (ou nem feita, depois que a rotina começou a ser usada)
  const peticoes = (pets ?? []) as Peticao[];
  const ant = diaUtilAnterior(hoje);
  const pAnt = peticoes.find((p) => p.dia === ant);
  const usada = peticoes.some((p) => p.dia < ant);
  // sábado e domingo não têm petição (nem aviso da de sexta)
  const peticao: EstadoPeticao = fimDeSemana ? { hoje: null, anterior: null, lista: {} } : {
    hoje: peticoes.find((p) => p.dia === hoje) ?? null,
    anterior: pAnt ? (pAnt.finalizada_em ? null : { dia: ant, iniciada: true, faltaram: null }) : usada ? { dia: ant, iniciada: false, faltaram: null } : null,
    lista: Object.fromEntries(((listaPet ?? []) as { flow_id: string; feito: boolean }[]).map((l) => [l.flow_id, l.feito])),
  };
  const interacoes: Record<string, Interacao> = Object.fromEntries(ints.map((i) => [i.titulo_flow_id, { em: i.em, tipo: i.tipo, por: i.por }]));
  const titulos = data;
  const historico = (atualizacoes ?? []) as Atualizacao[];
  const ultima = historico[0];

  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Recebíveis e inadimplência</h1>
          <p className="sub">Títulos do Contas a Receber do Flow, com as anotações de cobrança da equipe.</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p className="pequeno mudo" style={{ margin: "6px 0 0" }}>
            {sinc?.[0] ? `Dados do Flow de ${dataHora(sinc[0].sincronizado_em)}` : "Sem dados do Flow ainda"}
          </p>
        </div>
      </div>
      {error && <div className="erro">Não foi possível carregar os títulos.</div>}
      <div className={`faixa-atualizacao${ultima ? "" : " pendente"}`}>
        {ultima ? (
          <>
            <strong>Última atualização concluída:</strong> {dataHora(ultima.concluida_em)} por {ultima.concluida_por}
            {ultima.observacao && <span className="mudo"> — “{ultima.observacao}”</span>}
          </>
        ) : (
          <strong>Nenhuma atualização concluída ainda.</strong>
        )}
      </div>
      <Tabela key={`${abaInicial}|${q.busca ?? ""}|${q.peticao ?? ""}`} titulos={titulos} historico={historico} situacoes={(sits ?? []) as Situacao[]} podeEditar={!!perfil} hoje={hoje}
        abaInicial={abaInicial} buscaInicial={q.busca?.slice(0, 100)} peticao={peticao} interacoes={interacoes} soPeticaoInicial={q.peticao === "1"}
        telefones={telefones} fimDeSemana={fimDeSemana} />
    </>
  );
}
