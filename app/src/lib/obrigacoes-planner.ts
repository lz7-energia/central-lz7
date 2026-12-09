import "server-only";
// Obrigações fiscais → tarefa "<obrigação> <MM/AAAA>" no planner do responsável (id "obr-<guia>"), na data do vencimento,
// enquanto a guia não estiver paga ou marcada "não se aplica". Roda depois de cada ação da tela e no agendador do planner (15 min),
// que antes gera as guias novas (fis_gerar_guias). A sincronização do planner leva ao ClickUp.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabaseServico } from "@/lib/supabase/servico";
import { DadosPlanner } from "@/lib/planner/dados";

const br = (d: string) => d.split("-").reverse().join("/");
const comp = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

export async function refletirObrigacoes() {
  const sb = supabaseServico();
  const gerar = await sb.rpc("fis_gerar_guias");
  if (gerar.error) return; // SQL ainda não rodado
  const { data: guias } = await sb.from("fis_guias")
    .select("id, competencia, vencimento, valor, situacao, fis_obrigacoes(nome, responsavel_id, aviso_dias, tem_valor, ativo)");
  // tarefas "obr-*" que já existem, por pessoa
  const { data: existentes } = await sb.from("planner_tasks").select("id, user_id").like("id", "obr-%");
  const devem = new Map<string, Set<string>>(); // pessoa → ids
  const agora = Date.now();
  for (const g of guias || []) {
    const o: any = g.fis_obrigacoes;
    if (!o?.responsavel_id || !o.ativo || g.situacao === "paga" || g.situacao === "nao_se_aplica") continue;
    const id = `obr-${g.id}`;
    if (!devem.has(o.responsavel_id)) devem.set(o.responsavel_id, new Set());
    devem.get(o.responsavel_id)!.add(id);
    const d = new DadosPlanner(o.responsavel_id);
    const atual: any = await d.tarefa(id);
    const titulo = `${o.tem_valor ? "Pagar" : "Entregar"}: ${o.nome} ${comp(g.competencia)}`;
    const SIT: Record<string, string> = { aguardando: "aguardando a guia", recebida: "guia recebida, falta conferir", conferida: "guia conferida, falta pagar" };
    const desc = `Vence em ${br(g.vencimento)} (${o.tem_valor ? SIT[g.situacao] ?? g.situacao : "entrega"}).\nNa Central: /fiscal/obrigacoes?mes=${g.vencimento.slice(0, 7)}`;
    if (atual && atual.title === titulo && atual.start === g.vencimento && atual.desc === desc) continue;
    await d.gravarTarefa({
      subs: [], done: {}, subDone: {}, files: [], comments: [], dailyQ: 1,
      ...(atual || {}),
      id, title: titulo, desc, cat: "FIS", rec: { type: "none" }, start: g.vencimento, time: "",
      important: true, urgentDays: o.aviso_dias ?? 5,
      link: { href: `/fiscal/obrigacoes?mes=${g.vencimento.slice(0, 7)}`, rotulo: "Obrigações fiscais" },
      createdAt: atual?.createdAt || agora, updatedAt: agora,
    } as any);
  }
  // tira as que não valem mais (paga, sem responsável, trocou de responsável)
  for (const t of existentes || []) {
    if (devem.get(t.user_id)?.has(t.id)) continue;
    const d = new DadosPlanner(t.user_id);
    const tarefa: any = await d.tarefa(t.id);
    if (!tarefa) continue;
    const sync = await d.sync();
    if (tarefa.clickupId && sync.enabled && !(sync.noPush || []).includes(tarefa.clickupId)) {
      await d.mudarSync((s: any) => ({ ...s, deleted: [...new Set([...(s.deleted || []), tarefa.clickupId])],
        pendingDeletes: [...new Set([...(s.pendingDeletes || []), tarefa.clickupId])] }));
    }
    await d.apagarTarefa(t.id);
  }
}
