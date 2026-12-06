import "server-only";
// Pedidos do portal → planner de quem atende o setor (setores.planner_pessoas, ou a equipe toda com planner_todos).
// Uma tarefa por pedido em aberto (aberto / em andamento / aguardando, ainda não pago), na data prevista (prazo).
// Ids "ped-<id>"; refeito a cada ação (portal, validação do gestor, tela do pedido) e pelo agendador do planner (15 min):
// some quando o pedido é concluído, pago, recusado ou cancelado.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { after } from "next/server";
import { supabaseServico } from "@/lib/supabase/servico";
import { DadosPlanner } from "@/lib/planner/dados";
import { sincronizar } from "@/lib/planner/sync";
import { todayS } from "@/lib/planner/regras";

const SITE = process.env.SITE_URL || "https://central-lz7.vercel.app";
const PREFIXO = "ped-";
const moeda = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const CATS = new Set(["FIS", "CP", "CR", "GER", "RH"]);

type Pedido = {
  id: number; protocolo: string; status: string; prazo: string | null; setor_id: string; valor: number | null;
  beneficiado: string | null; dados: Record<string, any>;
  tipos_pedido: { nome: string; categoria: string | null; regra: string | null; campos: any[] } | null;
  solicitantes: { nome: string } | null;
};

function titulo(p: Pedido) {
  const t = p.tipos_pedido;
  const v = p.valor != null ? moeda(p.valor) : "";
  switch (t?.regra) {
    case "pagamento": return `Pagar ${v}: ${p.beneficiado ?? ""}`.trim();
    case "reembolso": return `Reembolso: ${p.beneficiado ?? ""} · ${v}`;
    case "adiantamento": return `Adiantamento: ${p.beneficiado ?? ""} · ${v}`;
    default: {
      const extra = p.dados?.card || p.dados?.nome_novo || p.dados?.produto || p.dados?.servico || p.dados?.cidade || "";
      return `${t?.nome ?? "Pedido"}: ${p.solicitantes?.nome ?? ""}${extra ? ` · ${String(extra).slice(0, 60)}` : ""}`;
    }
  }
}

function texto(v: any) {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" && x ? x.nome ?? JSON.stringify(x) : String(x))).join(", ");
  return String(v ?? "");
}

export function tarefaDoPedido(p: Pedido) {
  const campos = (p.tipos_pedido?.campos || []).filter((c: any) => !["arquivo", "aviso", "pix", "colaborador"].includes(c.tipo) && p.dados?.[c.chave]);
  const linhas = [
    `Pedido ${p.protocolo} · ${p.solicitantes?.nome ?? ""}`,
    ...campos.map((c: any) => `${c.rotulo}: ${texto(p.dados[c.chave])}`.slice(0, 300)),
  ];
  const link = { href: `/pedidos/${p.id}`, rotulo: `Pedido ${p.protocolo}` };
  return {
    id: PREFIXO + p.id, title: titulo(p).slice(0, 200), start: p.prazo || todayS(), urgentDays: 1, important: true,
    desc: `${linhas.join("\n")}\n\nNa Central (${link.rotulo}): ${SITE}${link.href}`, link,
    cat: CATS.has(p.tipos_pedido?.categoria || "") ? p.tipos_pedido!.categoria! : "FIS",
  };
}

/** Refaz as tarefas dos pedidos em aberto e tira as que não valem mais. Devolve quem mudou. */
export async function refletirPedidos() {
  const sb = supabaseServico();
  const [{ data: setores }, { data: equipe }, { data: pedidos }, { data: existentes }] = await Promise.all([
    sb.from("setores").select("id, planner_pessoas, planner_todos"),
    sb.from("perfis").select("id, papel").eq("ativo", true),
    sb.from("pedidos")
      .select("id, protocolo, status, prazo, setor_id, valor, beneficiado, dados, tipos_pedido(nome, categoria, regra, campos), solicitantes(nome)")
      .in("status", ["aberto", "em_andamento", "aguardando"]).is("pago_em", null).is("folha_comp", null).limit(2000),
    sb.from("planner_tasks").select("id, user_id").like("id", `${PREFIXO}%`),
  ]);
  const ativos = new Map((equipe || []).map((p) => [p.id, p.papel as string]));
  const pessoasDoSetor = new Map<string, string[]>();
  for (const s of setores || []) {
    const lista = s.planner_todos
      ? [...ativos].filter(([, papel]) => papel === "equipe" || papel === "admin").map(([id]) => id)
      : ((s.planner_pessoas as string[]) || []).filter((id) => ativos.has(id) && ativos.get(id) !== "obras");
    pessoasDoSetor.set(s.id, lista);
  }
  const desejadas = new Map<string, ReturnType<typeof tarefaDoPedido>[]>(); // pessoa → tarefas
  for (const p of (pedidos || []) as unknown as Pedido[]) {
    const t = tarefaDoPedido(p);
    for (const u of pessoasDoSetor.get(p.setor_id) || []) {
      if (!desejadas.has(u)) desejadas.set(u, []);
      desejadas.get(u)!.push(t);
    }
  }
  const mudaram = new Set<string>();
  for (const e of existentes || []) {
    if ((desejadas.get(e.user_id) || []).some((t) => t.id === e.id)) continue;
    await apagar(e.user_id, e.id);
    mudaram.add(e.user_id);
  }
  const agora = Date.now();
  for (const [u, tarefas] of desejadas) {
    const d = new DadosPlanner(u);
    for (const t of tarefas) {
      const atual = await d.tarefa(t.id);
      if (atual && atual.title === t.title && atual.start === t.start && atual.desc === t.desc) continue;
      await d.gravarTarefa({ subs: [], done: {}, subDone: {}, files: [], comments: [], dailyQ: 1, ...(atual || {}), ...t,
        rec: { type: "none" }, time: "", createdAt: atual?.createdAt || agora, updatedAt: agora });
      mudaram.add(u);
    }
  }
  return mudaram;
}

/** Para as ações (portal, validação, tela do pedido): refaz depois da resposta e manda ao ClickUp. */
export function refletirPedidosDepois() {
  after(async () => {
    try {
      const pessoas = await refletirPedidos();
      if (!pessoas.size) return;
      const { data: perfis } = await supabaseServico().from("perfis").select("id, email").in("id", [...pessoas]);
      for (const p of perfis || []) await sincronizar(p.id, "edit", p.email).catch(() => {});
    } catch { /* o agendador acerta na próxima rodada */ }
  });
}

async function apagar(userId: string, id: string) {
  const d = new DadosPlanner(userId);
  const t = await d.tarefa(id);
  const sync = await d.sync();
  if (t?.clickupId && sync.enabled && !(sync.noPush || []).includes(t.clickupId)) {
    await d.mudarSync((s: any) => ({ ...s, deleted: [...new Set([...(s.deleted || []), t.clickupId])],
      pendingDeletes: [...new Set([...(s.pendingDeletes || []), t.clickupId])] }));
  }
  await d.apagarTarefa(id);
}
