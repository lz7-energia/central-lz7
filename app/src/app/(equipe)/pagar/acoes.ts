"use server";

import { revalidatePath } from "next/cache";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

export type R = { ok?: string; erro?: string };

/** Anotação só da Central (o Flow não muda): já agendado no banco e observação. */
export async function anotar(flowId: string, agendado: boolean, observacao: string): Promise<R> {
  const p = await perfilAtual();
  if (!p || p.papel === "obras") return { erro: "Sem acesso." };
  const sb = await supabaseUsuario();
  const { error } = await sb.from("pagar_anotacoes").upsert({ flow_id: flowId, agendado, observacao: observacao.trim().slice(0, 300) || null });
  if (error) return { erro: "Não foi possível salvar." };
  revalidatePath("/pagar");
  return { ok: "Salvo." };
}
