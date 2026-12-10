"use server";

import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

export type Prefs = { email_diario: boolean; hora: number; sabado: boolean; push_diario: boolean; push_planner: boolean };

export async function salvarPrefs(p: Prefs): Promise<{ ok?: string; erro?: string }> {
  const eu = await perfilAtual();
  if (!eu) return { erro: "Entre de novo." };
  const sb = await supabaseUsuario();
  const { error } = await sb.from("avisos_prefs").upsert({ pessoa: eu.id, email_diario: !!p.email_diario, hora: Math.max(5, Math.min(12, Math.round(p.hora || 7))),
    sabado: !!p.sabado, push_diario: !!p.push_diario, push_planner: !!p.push_planner, atualizado_em: new Date().toISOString() });
  if (error) return { erro: /relation|does not exist/i.test(error.message) ? "Rode o SQL 20261210000056_avisos.sql." : "Não foi possível salvar." };
  return { ok: "Salvo." };
}
