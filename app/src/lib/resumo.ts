import "server-only";
import { supabaseUsuario } from "@/lib/supabase/server";
import { STATUS_ABERTOS } from "@/lib/tipos";
import { hojeSP } from "@/lib/formato";

export type ResumoSetor = { abertos: number; atrasados: number };

export type Soma = { qtd: number; valor: number };
const somar = (l: { v: number | string | null }[] | null): Soma => ({ qtd: l?.length ?? 0, valor: (l ?? []).reduce((t, x) => t + Number(x.v || 0), 0) });

/** Pedidos em aberto e atrasados por setor, notas a emitir e, para o Financeiro, o que vence e o que há para pagar hoje. */
export async function resumoDasAreas() {
  const sb = await supabaseUsuario();
  const hoje = hojeSP();
  const [{ data: pedidos }, { count: prontos }, { data: receber }, { data: pagar }, { data: contas }] = await Promise.all([
    sb.from("pedidos").select("setor_id, prazo").in("status", STATUS_ABERTOS),
    sb.from("notas_a_emitir").select("chave", { count: "exact", head: true }),
    sb.from("recebiveis").select("v:valor_aberto").eq("estado", "a_vencer").eq("vencimento", hoje).limit(1000),
    sb.from("pedidos_valores").select("v:valor").is("pago_em", null).is("folha_comp", null).not("status", "in", "(recusado,cancelado,aguardando_aprovacao)").lte("prazo", hoje).limit(1000),
    sb.from("pagar_abertos").select("v:valor").eq("vencimento", hoje).limit(1000),
  ]);
  const setores: Record<string, ResumoSetor> = {};
  for (const p of pedidos ?? []) {
    const s = (setores[p.setor_id] ??= { abertos: 0, atrasados: 0 });
    s.abertos++;
    if (p.prazo && p.prazo < hoje) s.atrasados++;
  }
  return { setores, prontosFaturar: prontos ?? 0, receberHoje: somar(receber), pagarHoje: somar(pagar), contasHoje: somar(contas) };
}

/** Bom dia / Boa tarde / Boa noite pelo horário de Brasília. */
export function cumprimento(agora = new Date()) {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(agora));
  if (hora >= 5 && hora < 12) return "Bom dia";
  if (hora >= 12 && hora < 18) return "Boa tarde";
  return "Boa noite";
}

export function dataPorExtenso(agora = new Date()) {
  const s = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(agora);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
