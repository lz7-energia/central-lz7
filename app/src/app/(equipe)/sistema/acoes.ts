"use server";

import { revalidatePath } from "next/cache";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

/** "Atualizar agora" (só administrador): o banco chama a função pelo pg_net e confere a permissão. */
export async function atualizarAgora(recurso: string): Promise<{ ok?: string; erro?: string }> {
  const p = await perfilAtual();
  if (p?.papel !== "admin") return { erro: "Só o administrador." };
  const sb = await supabaseUsuario();
  const { data, error } = await sb.rpc("admin_disparar_sincronizacao", { p_recurso: recurso });
  if (error) return { erro: error.message };
  revalidatePath("/sistema");
  return { ok: data === "rodando" ? "Já tem uma rodada em andamento." : "Pedido enviado. A rodada leva de 1 a 2 minutos; recarregue a página para ver." };
}

/** Teste dos movimentos bancários do Flow: pede a cópia de um mês (a função do DFC lê só com GET). */
export async function testarMovimentos(mes: string): Promise<{ ok?: string; erro?: string }> {
  const p = await perfilAtual();
  if (p?.papel !== "admin") return { erro: "Só o administrador." };
  const sb = await supabaseUsuario();
  const { data, error } = await sb.rpc("admin_testar_movimentos", { p_mes: mes });
  if (error) return { erro: error.message };
  return { ok: data === "rodando" ? "Já tem uma cópia em andamento." : "Pedido enviado. Espere 1 a 2 minutos e clique em Comparar." };
}

export type Comparacao = {
  mes: string; movimentos_api: number; ultima_copia: string | null;
  conciliacoes: { conciliacao: string; banco: string; ini: string; fim: string; excel: number; banco_api: string | null; api: number; iguais: number;
    sinal_invertido: number; so_excel: { data: string; valor: number; historico: string }[]; so_api: { data: string; valor: number; historico: string }[];
    bancos_api: Record<string, number> }[];
};

/** Compara as linhas do Flow do Excel da conciliação com as da API, mês a mês. Só lê. */
export async function compararMovimentos(mes: string): Promise<{ dados?: Comparacao; erro?: string }> {
  const p = await perfilAtual();
  if (p?.papel !== "admin") return { erro: "Só o administrador." };
  const sb = await supabaseUsuario();
  const { data, error } = await sb.rpc("conc_comparar_movimentos", { p_mes: mes });
  if (error) return { erro: error.message };
  return { dados: data as Comparacao };
}
