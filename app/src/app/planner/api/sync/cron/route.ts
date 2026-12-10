import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { supabaseServico } from "@/lib/supabase/servico";
import { sincronizar } from "@/lib/planner/sync";
import { refletirTodasAsObras } from "@/lib/obras-planner";
import { refletirNotasAEmitir } from "@/lib/notas-planner";
import { refletirSaude } from "@/lib/saude-planner";
import { refletirPedidos } from "@/lib/pedidos-planner";
import { refletirObrigacoes } from "@/lib/obrigacoes-planner";
import { rodarAvisos } from "@/lib/avisos";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Chamado a cada 15 minutos pelo agendador do Supabase (pg_cron), com a chave PLANNER_CRON_SECRET. */
export async function POST(req: NextRequest) {
  const segredo = process.env.PLANNER_CRON_SECRET;
  if (!segredo || req.headers.get("x-cron-secret") !== segredo) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  // pagamentos condicionados das obras: acerta datas no planner antes de mandar ao ClickUp
  await refletirTodasAsObras().catch(() => {});
  // notas a emitir: tarefa "Emitir nota" no planner de quem emite
  await refletirNotasAEmitir().catch(() => {});
  // sincronização com 2 falhas seguidas: aviso no planner do administrador (só na Central, não vai ao ClickUp)
  await refletirSaude().catch(() => {});
  // pedidos do portal em aberto: tarefa no planner de quem atende o setor, na data prevista
  await refletirPedidos().catch(() => {});
  // obrigações fiscais: gera as guias do mês e põe "Pagar/Entregar" no planner do responsável
  await refletirObrigacoes().catch(() => {});
  // avisos: resumo do dia (e-mail/celular) na hora de cada pessoa e avisos novos do planner por push
  await rodarAvisos().catch(() => {});
  const sb = supabaseServico();
  const { data } = await sb.from("planner_sync_state").select("user_id, perfis(email, ativo)").eq("data->>enabled", "true");
  const resultados: Record<string, string> = {};
  for (const linha of data || []) {
    const perfil = linha.perfis as unknown as { email: string; ativo: boolean } | null;
    if (!perfil?.ativo) continue;
    const r = await sincronizar(linha.user_id, "cron", perfil.email);
    resultados[perfil.email] = r.ocupado ? "ocupado" : r.mensagem;
  }
  return NextResponse.json({ ok: true, resultados });
}
