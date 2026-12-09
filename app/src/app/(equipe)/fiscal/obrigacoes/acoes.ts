"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import { supabaseServico } from "@/lib/supabase/servico";
import { refletirObrigacoes } from "@/lib/obrigacoes-planner";

export type R = { ok?: string; erro?: string };
const BUCKET = "fiscal-guias";
const valorDe = (v: unknown) => { const s = String(v ?? "").trim(); if (!s) return null; const n = Number(s.replace(/\s|R\$/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

async function cliente() {
  const p = await perfilAtual();
  if (!p) return { erro: "Sessão expirada. Entre de novo." } as const;
  if (p.papel === "obras") return { erro: "Sem acesso." } as const;
  return { sb: await supabaseUsuario() } as const;
}
const fim = (r: { error: { message?: string } | null }, ok: string): R => {
  if (r.error) return { erro: /row-level/i.test(r.error.message ?? "") ? "Sem permissão." : "Não foi possível salvar." };
  revalidatePath("/fiscal/obrigacoes");
  after(() => refletirObrigacoes().catch(() => {}));
  return { ok };
};

export type PatchGuia = { situacao?: string; valor?: string; observacao?: string; pago_em?: string | null };
export async function salvarGuia(id: number, patch: PatchGuia): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const linha: Record<string, unknown> = {};
  if (patch.situacao !== undefined) {
    if (!["aguardando", "recebida", "conferida", "paga", "nao_se_aplica"].includes(patch.situacao)) return { erro: "Situação inválida." };
    linha.situacao = patch.situacao;
  }
  if (patch.valor !== undefined) { const v = valorDe(patch.valor); if (Number.isNaN(v)) return { erro: "Valor inválido." }; linha.valor = v; }
  if (patch.observacao !== undefined) linha.observacao = patch.observacao.trim().slice(0, 500) || null;
  if (patch.pago_em !== undefined) linha.pago_em = patch.pago_em || null;
  return fim(await c.sb.from("fis_guias").update(linha).eq("id", id), "Salvo.");
}

export async function prepararArquivo(nome: string, tamanho: number) {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  if (tamanho > 20 * 1048576) return { erro: "O arquivo passa de 20 MB." };
  const limpo = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").slice(-100) || "arquivo";
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${limpo}`;
  const { data, error } = await supabaseServico().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { erro: `Não foi possível preparar o envio${error?.message ? ` (${error.message})` : ""}.` };
  return { path, url: data.signedUrl };
}

export async function anexar(id: number, tipo: "guia" | "comprovante", path: string, nome: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const { data: g } = await c.sb.from("fis_guias").select("situacao, guia_path, comprovante_path").eq("id", id).maybeSingle();
  if (!g) return { erro: "Guia não encontrada." };
  const linha: Record<string, unknown> = tipo === "guia" ? { guia_path: path, guia_nome: nome } : { comprovante_path: path, comprovante_nome: nome };
  // anexar a guia marca "recebida"; o comprovante marca "paga"
  if (tipo === "guia" && g.situacao === "aguardando") linha.situacao = "recebida";
  if (tipo === "comprovante" && g.situacao !== "paga") linha.situacao = "paga";
  const r = await c.sb.from("fis_guias").update(linha).eq("id", id);
  const antigo = tipo === "guia" ? g.guia_path : g.comprovante_path;
  if (!r.error && antigo && antigo !== path) await supabaseServico().storage.from(BUCKET).remove([antigo]);
  return fim(r, tipo === "guia" ? "Guia anexada." : "Comprovante anexado.");
}

export type Obrigacao = { id?: number; nome: string; descricao: string | null; empresa: string | null; meses: number[]; meses_depois: number; dia: number;
  tipo_dia: "corrido" | "util"; ajuste: "antecipa" | "posterga"; tem_valor: boolean; responsavel_id: string | null; aviso_dias: number; ativo: boolean };

export async function salvarObrigacao(o: Obrigacao): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  if (!(o.nome ?? "").trim()) return { erro: "Informe o nome." };
  const meses = [...new Set(o.meses.map(Number).filter((m) => m >= 1 && m <= 12))].sort((a, b) => a - b);
  if (!meses.length) return { erro: "Escolha ao menos um mês de competência." };
  if (!(o.dia >= 1 && o.dia <= 31)) return { erro: "Dia entre 1 e 31." };
  if (!(o.meses_depois >= 0 && o.meses_depois <= 12)) return { erro: "Meses depois entre 0 e 12." };
  const linha = { nome: o.nome.trim().slice(0, 120), descricao: (o.descricao ?? "").trim().slice(0, 300) || null, empresa: (o.empresa ?? "").trim().slice(0, 60) || null,
    meses, meses_depois: o.meses_depois, dia: o.dia, tipo_dia: o.tipo_dia, ajuste: o.ajuste, tem_valor: o.tem_valor,
    responsavel_id: o.responsavel_id || null, aviso_dias: Math.max(0, Math.min(60, o.aviso_dias || 0)), ativo: o.ativo };
  const r = o.id ? await c.sb.from("fis_obrigacoes").update(linha).eq("id", o.id) : await c.sb.from("fis_obrigacoes").insert(linha);
  if (!r.error) await c.sb.rpc("fis_gerar_guias");
  return fim(r, o.id ? "Obrigação salva." : "Obrigação criada.");
}

export async function excluirObrigacao(id: number): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const { data: pagas } = await c.sb.from("fis_guias").select("id").eq("obrigacao_id", id).not("guia_path", "is", null).limit(1);
  if (pagas?.length) return fim(await c.sb.from("fis_obrigacoes").update({ ativo: false }).eq("id", id), "Tem guias anexadas: a obrigação foi só desligada.");
  return fim(await c.sb.from("fis_obrigacoes").delete().eq("id", id), "Obrigação excluída.");
}
