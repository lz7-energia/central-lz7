"use server";

import { revalidatePath } from "next/cache";
import { supabaseServico } from "@/lib/supabase/servico";
import { refletirPedidosDepois } from "@/lib/pedidos-planner";
import { enviarEmail, botao, esc, urlSite } from "@/lib/email";

export type EstadoValidar = { erro?: string; ok?: string };

/** Validação do gestor pelo link pessoal (sem login): validar segue para a equipe; recusar exige motivo. */
export async function validarPedido(_: EstadoValidar, f: FormData): Promise<EstadoValidar> {
  const token = String(f.get("token") || "");
  const id = Number(f.get("pedido_id"));
  const decisao = String(f.get("decisao") || "");
  const motivo = String(f.get("motivo") || "").trim().slice(0, 2000);
  if (!/^[0-9a-f]{48}$/.test(token) || !id) return { erro: "Link inválido." };
  if (decisao !== "validar" && decisao !== "recusar") return { erro: "Escolha validar ou recusar." };
  if (decisao === "recusar" && !motivo) return { erro: "Escreva o motivo da recusa: quem pediu vai ver." };
  const sb = supabaseServico();
  const { error } = await sb.rpc("portal_validar", { p_token: token, p_pedido_id: id, p_decisao: decisao, p_motivo: motivo || null });
  if (error) return { erro: error.code === "22023" ? error.message : "Não foi possível registrar. Tente de novo." };
  refletirPedidosDepois();
  const { data: p } = await sb.from("pedidos")
    .select("protocolo, setores(nome, email_responsavel), tipos_pedido(nome), solicitantes(nome, email)").eq("id", id).single();
  const ped = p as unknown as { protocolo: string; setores: { nome: string; email_responsavel: string | null }; tipos_pedido: { nome: string };
    solicitantes: { nome: string; email: string | null } | null } | null;
  if (ped) {
    await Promise.all([
      enviarEmail(ped.solicitantes?.email, `Pedido ${ped.protocolo} ${decisao === "validar" ? "validado" : "recusado"} pelo gestor`,
        decisao === "validar"
          ? `<p>Seu pedido <strong>${esc(ped.tipos_pedido.nome)}</strong> (${esc(ped.protocolo)}) foi validado e seguiu para a equipe.</p>`
          : `<p>Seu pedido <strong>${esc(ped.tipos_pedido.nome)}</strong> (${esc(ped.protocolo)}) foi recusado pelo gestor.</p><p>Motivo: ${esc(motivo)}</p>`),
      decisao === "validar"
        ? enviarEmail(ped.setores.email_responsavel, `Novo pedido ${ped.protocolo}: ${ped.tipos_pedido.nome}`,
            `<p>Pedido validado pelo gestor, na fila do ${esc(ped.setores.nome)}.</p><p>${botao(`${urlSite()}/pedidos?busca=${encodeURIComponent(ped.protocolo)}`, "Abrir na central")}</p>`)
        : Promise.resolve(),
    ]);
  }
  revalidatePath(`/meus/${token}`);
  return { ok: decisao === "validar" ? "Validado. O pedido seguiu para a equipe." : "Recusado. Quem pediu vai ver o motivo." };
}
