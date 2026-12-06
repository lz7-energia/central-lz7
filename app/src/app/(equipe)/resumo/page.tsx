import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/paginar";
import { hojeSP } from "@/lib/formato";
import { CopiarLink } from "./CopiarLink";

export const metadata: Metadata = { title: "Resumo da diretoria" };
export const dynamic = "force-dynamic";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const somaD = (n: string, d: number) => { const x = new Date(`${n}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

type T = { estado: string; vencimento: string | null; recebido_em: string | null; valor_recebido: number | null; valor_aberto: number | null; dias_atraso: number | null; id_cliente: string | null };

// Resumo de uma página para a diretoria (link para mandar toda segunda): recebido, vencido, previsão, notas, pedidos e obras.
export default async function Resumo() {
  const sb = await supabaseUsuario();
  const hoje = hojeSP();
  const mes = hoje.slice(0, 7);
  const ini = `${mes}-01`;
  const antIni = (() => { const d = new Date(`${ini}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
  const antMesmoDia = (() => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
  const em30 = somaD(hoje, 30);

  const [tit, notas, { count: pedAbertos }, { data: pagosMes }, obras] = await Promise.all([
    todasAsLinhas<T>((de, ate) => sb.from("recebiveis").select("estado, vencimento, recebido_em, valor_recebido, valor_aberto, dias_atraso, id_cliente")
      .or(`estado.eq.vencido,estado.eq.a_vencer,recebido_em.gte.${antIni}`).order("flow_id").range(de, ate)),
    todasAsLinhas<{ valor_total: number | null; dias: number | null }>((de, ate) => sb.from("notas_a_emitir_todas").select("valor_total, dias").order("chave").range(de, ate)),
    sb.from("pedidos").select("id", { count: "exact", head: true }).in("status", ["aberto", "em_andamento", "aguardando", "aguardando_aprovacao"]),
    sb.from("pedidos_valores").select("valor").gte("pago_em", `${ini}T00:00:00-03:00`),
    todasAsLinhas<{ fim_real: string | null; inicio_previsto: string | null; fora_indicadores: boolean | null }>((de, ate) =>
      sb.from("obra_obras").select("fim_real, inicio_previsto, fora_indicadores").order("codigo").range(de, ate)),
  ]);
  const t = tit.data;
  const soma = (l: T[], f: (x: T) => number | null) => l.reduce((s, x) => s + Number(f(x) || 0), 0);
  const recMes = t.filter((x) => x.recebido_em && x.recebido_em >= ini && x.recebido_em <= hoje);
  const recAnt = t.filter((x) => x.recebido_em && x.recebido_em >= antIni && x.recebido_em <= antMesmoDia);
  const venc = t.filter((x) => x.estado === "vencido");
  const venc30 = venc.filter((x) => Number(x.dias_atraso) > 30);
  const prev = t.filter((x) => x.estado === "a_vencer" && x.vencimento && x.vencimento <= em30);
  const prev7 = prev.filter((x) => x.vencimento! <= somaD(hoje, 7));
  const vRec = soma(recMes, (x) => x.valor_recebido), vAnt = soma(recAnt, (x) => x.valor_recebido);
  const variacao = vAnt > 0 ? Math.round(((vRec - vAnt) / vAnt) * 100) : null;
  const ob = obras.data.filter((o) => !o.fora_indicadores);
  const obrasMes = ob.filter((o) => o.fim_real && o.fim_real >= ini).length;
  const obrasAbertas = ob.filter((o) => !o.fim_real).length;
  const obrasSemana = ob.filter((o) => !o.fim_real && o.inicio_previsto && o.inicio_previsto >= hoje && o.inicio_previsto <= somaD(hoje, 7)).length;
  const notas30 = notas.data.filter((n) => Number(n.dias) > 30).length;

  const cartoes: { titulo: string; valor: string; sub: string; href: string; alerta?: boolean }[] = [
    { titulo: `Recebido em ${MESES[Number(mes.slice(5)) - 1]}`, valor: brl(vRec),
      sub: `${recMes.length} título(s)${variacao != null ? ` · ${variacao >= 0 ? "+" : ""}${variacao}% vs. mesmo período do mês passado` : ""}`, href: "/recebiveis?aba=recebidos" },
    { titulo: "Vencido", valor: brl(soma(venc, (x) => x.valor_aberto)),
      sub: `${new Set(venc.map((x) => x.id_cliente)).size} cliente(s) · ${brl(soma(venc30, (x) => x.valor_aberto))} há mais de 30 dias`, href: "/recebiveis", alerta: venc.length > 0 },
    { titulo: "Previsão de recebimento (30 dias)", valor: brl(soma(prev, (x) => x.valor_aberto)),
      sub: `${prev.length} título(s) · ${brl(soma(prev7, (x) => x.valor_aberto))} nos próximos 7 dias`, href: "/recebiveis?aba=a_vencer" },
    { titulo: "Notas a emitir", valor: brl(notas.data.reduce((s, n) => s + Number(n.valor_total || 0), 0)),
      sub: `${notas.data.length} obra(s) pronta(s) para faturar${notas30 ? ` · ${notas30} parada(s) há mais de 30 dias` : ""}`, href: "/painel", alerta: notas30 > 0 },
    { titulo: `Obras concluídas em ${MESES[Number(mes.slice(5)) - 1]}`, valor: String(obrasMes), sub: `${obrasAbertas} em aberto · ${obrasSemana} instalação(ões) marcada(s) nos próximos 7 dias`, href: "/obras/cronograma" },
    { titulo: "Pedidos do portal em aberto", valor: String(pedAbertos ?? 0),
      sub: `pagos no mês: ${brl((pagosMes ?? []).reduce((s, p) => s + Number(p.valor || 0), 0))}`, href: "/pedidos" },
  ];

  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Resumo da diretoria</h1>
          <p className="sub">Atualizado agora · {hoje.split("-").reverse().join("/")}. Clique num quadro para ver o detalhe.</p>
        </div>
        <CopiarLink />
      </div>
      <div className="resumo-grade">
        {cartoes.map((c) => (
          <Link key={c.titulo} href={c.href} className={`resumo-cartao${c.alerta ? " alerta" : ""}`}>
            <span className="resumo-titulo">{c.titulo}</span>
            <strong className="resumo-valor">{c.valor}</strong>
            <span className="resumo-sub">{c.sub}</span>
          </Link>
        ))}
      </div>
      <p className="pequeno mudo" style={{ marginTop: 16 }}>Recebíveis e notas vêm da cópia do Flow (atualizada a cada 30 min). Notas a emitir mostra todas as obras prontas, inclusive as ocultadas da tela inicial.</p>
    </>
  );
}
