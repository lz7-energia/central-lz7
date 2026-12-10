"use server";

import { revalidatePath } from "next/cache";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

export type R = { ok?: string; erro?: string };

const erro = (e: { code?: string; message?: string }) =>
  e.code === "55000" || e.code === "22023" ? e.message ?? "Não foi possível." :
  e.code === "42501" || /row-level security/i.test(e.message ?? "") ? "Só a diretoria e o administrador podem mudar o pró-labore." : "Não foi possível salvar.";
const valorDe = (v: unknown) => { const n = Number(String(v ?? "").replace(/\s|R\$/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

async function cliente() {
  const p = await perfilAtual();
  if (!p) return { erro: "Sessão expirada. Entre de novo." } as const;
  if (p.papel !== "diretoria" && p.papel !== "admin") return { erro: "Só a diretoria e o administrador podem mudar o pró-labore." } as const;
  return { sb: await supabaseUsuario() } as const;
}
const fim = (r: { error: { code?: string; message?: string } | null }, ok: string): R => {
  if (r.error) return { erro: erro(r.error) };
  revalidatePath("/prolabore");
  return { ok };
};

/** Valor fixo de uma empresa a partir de um mês (substitui o que já houver para o mesmo mês). Valor 0 = para de pagar por essa empresa. */
export async function salvarValor(diretor: string, empresa: string, valor: string, desde: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v >= 0)) return { erro: "Valor inválido." };
  if (!/^\d{4}-\d{2}$/.test(desde)) return { erro: "Escolha a partir de que mês vale." };
  if (!empresa) return { erro: "Escolha a empresa." };
  return fim(await c.sb.from("pl_valores_vig").upsert({ diretor_id: diretor, empresa_id: empresa, desde, valor: v }), "Valor fixo salvo.");
}
export async function apagarValor(diretor: string, empresa: string, desde: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  return fim(await c.sb.from("pl_valores_vig").delete().eq("diretor_id", diretor).eq("empresa_id", empresa).eq("desde", desde), "Valor apagado.");
}

export async function addBonus(diretor: string, comp: string, descricao: string, valor: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v > 0)) return { erro: "Informe o valor do bônus." };
  if (!descricao.trim()) return { erro: "Informe a descrição do bônus." };
  return fim(await c.sb.from("pl_bonus").insert({ diretor_id: diretor, comp, descricao: descricao.trim().slice(0, 200), valor: v }), "Bônus lançado.");
}
export async function apagarBonus(id: number): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  return fim(await c.sb.from("pl_bonus").delete().eq("id", id), "Bônus apagado.");
}

export async function addFixo(diretor: string, descricao: string, valor: string, desde: string, ate: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v > 0)) return { erro: "Informe o valor do desconto." };
  if (!descricao.trim()) return { erro: "Informe a descrição do desconto." };
  return fim(await c.sb.from("pl_descontos_fixos").insert({ diretor_id: diretor, descricao: descricao.trim().slice(0, 200), valor: v, desde, ate: ate || null }), "Desconto fixo cadastrado.");
}
/** Encerrar = vale até o mês anterior ao informado; se começou no próprio mês, apaga. */
export async function encerrarFixo(id: number, ultimoMes: string | null): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  if (!ultimoMes) return fim(await c.sb.from("pl_descontos_fixos").delete().eq("id", id), "Desconto fixo apagado.");
  return fim(await c.sb.from("pl_descontos_fixos").update({ ate: ultimoMes }).eq("id", id), "Desconto fixo encerrado.");
}

export async function marcar(chaves: string[], descontar: boolean): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  if (!chaves.length) return { ok: "Nada para marcar." };
  const r = await c.sb.rpc("pl_marcar", { p_chaves: chaves, p_descontar: descontar });
  return fim(r, `${r.data ?? chaves.length} título(s) marcado(s).`);
}
export async function desmarcar(chave: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  return fim(await c.sb.from("pl_marcas").delete().eq("chave", chave), "Volta para marcar.");
}

export async function fecharMes(diretor: string, comp: string, fechar: boolean): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  return fim(await c.sb.rpc("pl_fechar_mes", { p_diretor: diretor, p_comp: comp, p_fechar: fechar }), fechar ? "Mês fechado." : "Mês reaberto.");
}

export async function salvarDiretor(id: string, campos: { nome: string; perfil_id: string | null; centro_id: number | null; ativo: boolean }): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  if (!campos.nome.trim()) return { erro: "Informe o nome." };
  return fim(await c.sb.from("pl_diretores").update({ ...campos, nome: campos.nome.trim() }).eq("id", id), "Diretor salvo.");
}

export async function editarBonus(id: number, descricao: string, valor: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v > 0)) return { erro: "Informe o valor do bônus." };
  if (!descricao.trim()) return { erro: "Informe a descrição do bônus." };
  return fim(await c.sb.from("pl_bonus").update({ descricao: descricao.trim().slice(0, 200), valor: v }).eq("id", id), "Bônus alterado.");
}
export async function editarFixo(id: number, descricao: string, valor: string, ate: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v > 0)) return { erro: "Informe o valor do desconto." };
  if (!descricao.trim()) return { erro: "Informe a descrição do desconto." };
  return fim(await c.sb.from("pl_descontos_fixos").update({ descricao: descricao.trim().slice(0, 200), valor: v, ate: ate || null }).eq("id", id), "Desconto fixo alterado.");
}

export async function salvarEmHaver(diretor: string, ano: number, empresa: string, valor: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v >= 0)) return { erro: "Valor inválido." };
  return fim(await c.sb.from("pl_emhaver").upsert({ diretor_id: diretor, ano, empresa_id: empresa, valor: v }), "Valor combinado salvo.");
}

export async function addMovimento(diretor: string, tipo: "credito" | "retirada", data: string, valor: string, descricao: string, empresa?: string): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  const v = valorDe(valor); if (!(v > 0)) return { erro: "Informe o valor." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data." };
  if (!empresa) return { erro: "Escolha de qual empresa sai a retirada." };
  const r = await c.sb.from("pl_movimentos").insert({ diretor_id: diretor, tipo, data, valor: v, descricao: descricao.trim().slice(0, 200) || null, empresa_id: empresa });
  return fim(r, tipo === "credito" ? "Crédito lançado no em haver." : "Retirada registrada.");
}
export async function apagarMovimento(id: number): Promise<R> {
  const c = await cliente(); if ("erro" in c) return { erro: c.erro };
  return fim(await c.sb.from("pl_movimentos").delete().eq("id", id), "Lançamento apagado.");
}
