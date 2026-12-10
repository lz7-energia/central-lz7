import "server-only";
// "Meu dia" na Início: o que é da pessoa hoje, de todas as áreas, numa lista só.
// Planner (atrasadas e de hoje, que já incluem frota, documentos, entrevistas e tarefas passadas), pedidos sob a responsabilidade
// dela vencendo ou atrasados, pedidos novos esperando aceite e previsões de pagamento combinadas para hoje (Recebíveis).
import { supabaseUsuario } from "@/lib/supabase/server";
import { DadosPlanner } from "@/lib/planner/dados";
import { Regras, todayS } from "@/lib/planner/regras";
import { STATUS_ABERTOS } from "@/lib/tipos";

export type ItemDia = {
  tipo: "planner" | "pedido" | "pedidos-novos" | "previsao" | "peticao" | "pagar" | "receber";
  titulo: string; detalhe?: string; hora?: string;
  atrasado: boolean; href: string; origem?: { href: string; rotulo: string };
};

const br = (d: string) => d.split("-").reverse().join("/");

/** soPlanner: na Central de Obras só entram as tarefas do planner (pedidos e recebíveis são da Administrativa). */
export async function meuDia(pessoaId: string, { soPlanner = false, cliente }: { soPlanner?: boolean; cliente?: Awaited<ReturnType<typeof supabaseUsuario>> } = {}): Promise<ItemDia[]> {
  // cliente: o resumo diário por e-mail roda no agendador com a chave de serviço (sem sessão)
  const sb = cliente ?? await supabaseUsuario();
  const hoje = todayS();
  const [estado, { data: pedidos }, { data: novos }, { data: previsoes }, { data: pet }, { data: fin }, { data: aPagar }, { data: vencemHoje }, { data: contas }] = await Promise.all([
    new DadosPlanner(pessoaId).estado().catch(() => null),
    soPlanner ? { data: [] } : sb.from("pedidos").select("id, protocolo, prazo, status, tipos_pedido(nome)").eq("responsavel_id", pessoaId).in("status", STATUS_ABERTOS).lte("prazo", hoje).order("prazo"),
    soPlanner ? { data: [] } : sb.from("pedidos").select("id", { count: "exact", head: false }).eq("status", "aberto").limit(50),
    soPlanner ? { data: [] } : sb.from("recebiveis").select("flow_id, cliente, cliente_apelido, nome_exibicao, id_cliente, valor_aberto").eq("estado", "vencido").eq("previsao", hoje).limit(30),
    soPlanner ? { data: null } : sb.from("cobranca_peticoes").select("dia, finalizada_em").eq("dia", hoje).maybeSingle(),
    soPlanner ? { data: null } : sb.from("setores").select("planner_pessoas, planner_todos").eq("id", "financeiro").maybeSingle(),
    soPlanner ? { data: [] } : sb.from("pedidos_valores").select("valor, prazo").is("pago_em", null).is("folha_comp", null).not("status", "in", "(recusado,cancelado,aguardando_aprovacao)").lte("prazo", hoje).limit(500),
    soPlanner ? { data: [] } : sb.from("recebiveis").select("valor_aberto").eq("estado", "a_vencer").eq("vencimento", hoje).limit(500),
    soPlanner ? { data: [] } : sb.from("pagar_abertos_v").select("valor, vencimento").lte("vencimento", hoje).eq("agendado", false).limit(1000),
  ]);
  // Quem cuida do Financeiro (pessoas do planner do setor; se não houver, toda a equipe) vê o resumo do que pagar e receber hoje
  const pessoasFin = (fin?.planner_pessoas ?? []) as string[];
  const doFinanceiro = !soPlanner && (fin?.planner_todos || !pessoasFin.length || pessoasFin.includes(pessoaId));
  const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const itens: ItemDia[] = [];

  if (estado) {
    const r = new Regras(estado.settings, estado.events);
    for (const t of estado.tasks) {
      if (t.soCentral) continue; // acompanhamento de tarefa passada: quem faz é a outra pessoa
      const o = r.curOcc(t);
      if (!o || o.done || o.left > 0) continue;
      if (t.rec?.type === "daily" && o.date !== hoje) continue;
      const l = t.link && typeof t.link.href === "string" && t.link.href.startsWith("/") && !t.link.href.startsWith("//") ? t.link : undefined;
      itens.push({
        tipo: "planner", titulo: String(t.title || "Tarefa"), hora: t.time || undefined,
        detalhe: o.left < 0 ? `atrasada desde ${br(o.date)}` : t.de?.nome ? `de ${String(t.de.nome).split(" ")[0]}` : undefined,
        atrasado: o.left < 0, href: "/planner", origem: l,
      });
    }
  }
  for (const p of (pedidos ?? []) as unknown as { id: number; protocolo: string; prazo: string; tipos_pedido: { nome: string } | null }[]) {
    itens.push({ tipo: "pedido", titulo: `${p.tipos_pedido?.nome ?? "Pedido"} · ${p.protocolo}`, detalhe: p.prazo < hoje ? `previsão era ${br(p.prazo)}` : "previsão para hoje",
      atrasado: p.prazo < hoje, href: `/pedidos/${p.id}` });
  }
  if (novos?.length) itens.push({ tipo: "pedidos-novos", titulo: `${novos.length}${novos.length === 50 ? "+" : ""} pedido${novos.length === 1 ? "" : "s"} novo${novos.length === 1 ? "" : "s"} esperando aceite`, atrasado: false, href: "/pedidos" });
  for (const t of previsoes ?? []) {
    const nome = t.nome_exibicao || t.cliente_apelido || t.cliente || "Cliente";
    itens.push({ tipo: "previsao", titulo: `Previsão de pagamento hoje: ${nome}`,
      detalhe: Number(t.valor_aberto || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), atrasado: false,
      href: t.id_cliente ? `/clientes/${encodeURIComponent(t.id_cliente)}` : `/recebiveis?${new URLSearchParams({ aba: "vencidos", busca: nome })}` });
  }
  if (doFinanceiro && aPagar?.length) {
    const atras = aPagar.filter((v) => v.prazo && v.prazo < hoje).length;
    itens.push({ tipo: "pagar", titulo: `${aPagar.length} valor${aPagar.length === 1 ? "" : "es"} a pagar hoje (pedidos do portal)`,
      detalhe: `${reais(aPagar.reduce((t, v) => t + Number(v.valor || 0), 0))}${atras ? ` · ${atras} atrasado${atras === 1 ? "" : "s"}` : ""}`,
      atrasado: atras > 0, href: "/pedidos/valores" });
  }
  if (doFinanceiro && contas?.length) {
    const atras = contas.filter((v) => v.vencimento < hoje).length;
    itens.push({ tipo: "pagar", titulo: `${contas.length} conta${contas.length === 1 ? "" : "s"} do Flow para pagar hoje, sem agendar`,
      detalhe: `${reais(contas.reduce((t, v) => t + Number(v.valor || 0), 0))}${atras ? ` · ${atras} vencida${atras === 1 ? "" : "s"}` : ""}`,
      atrasado: atras > 0, href: atras ? "/pagar?aba=vencidos" : "/pagar?aba=hoje" });
  }
  if (doFinanceiro && vencemHoje?.length) {
    itens.push({ tipo: "receber", titulo: `${vencemHoje.length} título${vencemHoje.length === 1 ? "" : "s"} a receber vence${vencemHoje.length === 1 ? "" : "m"} hoje`,
      detalhe: `${reais(vencemHoje.reduce((t, v) => t + Number(v.valor_aberto || 0), 0))} · lembrar os clientes`, atrasado: false, href: "/recebiveis?aba=a_vencer" });
  }
  // Petição inicial de cobrança (Recebíveis): lembrete até ser finalizada no dia (seg–sex)
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  if (!soPlanner && dow >= 1 && dow <= 5 && !(pet as { finalizada_em: string | null } | null)?.finalizada_em) {
    itens.push({ tipo: "peticao", titulo: pet ? "Petição inicial de cobrança: falta finalizar" : "Petição inicial de cobrança: iniciar a de hoje",
      atrasado: false, href: "/recebiveis?peticao=1" });
  }
  // atrasados primeiro, depois por hora
  return itens.sort((a, b) => Number(b.atrasado) - Number(a.atrasado) || (a.hora ?? "99").localeCompare(b.hora ?? "99"));
}
