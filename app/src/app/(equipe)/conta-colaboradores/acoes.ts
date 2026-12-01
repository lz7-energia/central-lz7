"use server";

import { revalidatePath } from "next/cache";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

export type EstadoConta = { ok?: string; erro?: string };

const erroBanco = (e: { code?: string; message?: string }) =>
  e.code === "22023" ? e.message ?? "Dados inválidos." : e.code === "42501" ? "Sem permissão (só equipe e administrador)." : "Não foi possível salvar.";

export async function salvarConta(_: EstadoConta, f: FormData): Promise<EstadoConta> {
  if (!(await perfilAtual())) return { erro: "Sessão expirada. Entre de novo." };
  const valor = Number(String(f.get("valor") || "").replace(/\./g, "").replace(",", "."));
  const sb = await supabaseUsuario();
  const { error } = await sb.rpc("conta_colab_salvar", {
    p_id: String(f.get("id") || "") || null,
    p_colab_id: String(f.get("colab_id") || ""),
    p_valor: Number.isFinite(valor) ? valor : null,
    p_motivo: String(f.get("motivo") || "").trim().slice(0, 300),
    p_parcelas: Number(f.get("parcelas")) || 1,
    p_competencia: String(f.get("competencia") || ""),
  });
  if (error) return { erro: erroBanco(error) };
  revalidatePath("/conta-colaboradores");
  return { ok: f.get("id") ? "Desconto alterado na folha." : "Desconto lançado na folha." };
}

export async function cancelarConta(id: string): Promise<EstadoConta> {
  if (!(await perfilAtual())) return { erro: "Sessão expirada. Entre de novo." };
  const sb = await supabaseUsuario();
  const { error } = await sb.rpc("conta_colab_cancelar", { p_id: id });
  if (error) return { erro: erroBanco(error) };
  revalidatePath("/conta-colaboradores");
  return { ok: "Desconto cancelado e tirado da folha." };
}
