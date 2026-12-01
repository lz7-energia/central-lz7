// Data prevista de cada tipo de pedido (horário de Brasília; dias úteis = seg–sex sem feriados, como no planner).
//  pagamento: pedido até as 14h é pago no mesmo dia útil; depois, no próximo dia útil.
//  reembolso: 5º dia útil do mês seguinte.
//  adiantamento: até 3 dias úteis.
//  iniciacao: a data de início da pessoa nova (nunca antes de hoje).
//  hotel: antes da entrada, sem passar do prazo padrão do tipo.
import { Regras, mergeSettings, addDays } from "@/lib/planner/regras";

const regras = new Regras(mergeSettings({}), []);
export const ehDiaUtil = (d: string) => regras.isBiz(d);

export function agoraSP(agora = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(agora).map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), minuto: Number(p.minute) };
}

export function proximoDiaUtil(d: string) {
  let x = addDays(d, 1);
  for (let i = 0; i < 30 && !ehDiaUtil(x); i++) x = addDays(x, 1);
  return x;
}
export function somarDiasUteis(d: string, n: number) {
  let x = d;
  for (let i = 0; i < n; i++) x = proximoDiaUtil(x);
  return x;
}
export function quintoDiaUtilDoMesSeguinte(d: string) {
  const [a, m] = d.split("-").map(Number);
  const prox = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  let x = prox, c = ehDiaUtil(x) ? 1 : 0;
  while (c < 5) { x = addDays(x, 1); if (ehDiaUtil(x)) c++; }
  return x;
}

/** Depois das 14h (ou fora de dia útil), a Solicitação de Pagamento fica para o próximo dia útil. */
export function pagamentoHoje(agora = new Date()) {
  const { dia, hora } = agoraSP(agora);
  return ehDiaUtil(dia) && hora < 14;
}

export function dataPrevista(regra: string | null | undefined, dados: Record<string, unknown>, prazoDias: number, agora = new Date()): string | null {
  const { dia } = agoraSP(agora);
  switch (regra) {
    case "pagamento":
      return pagamentoHoje(agora) ? dia : proximoDiaUtil(dia);
    case "reembolso":
      return quintoDiaUtilDoMesSeguinte(dia);
    case "adiantamento":
      return somarDiasUteis(dia, 3);
    case "iniciacao": {
      const ini = String(dados.inicio || "");
      return /^\d{4}-\d{2}-\d{2}$/.test(ini) ? (ini < dia ? dia : ini) : null;
    }
    case "hotel": {
      const ent = String(dados.entrada || "");
      const limite = addDays(dia, prazoDias);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ent)) return null;
      const antes = addDays(ent, -1);
      return antes < dia ? dia : antes < limite ? antes : limite;
    }
    default:
      return null;
  }
}

/** Diárias entre a entrada e a saída. */
export function diarias(entrada?: string, saida?: string) {
  if (!entrada || !saida || !/^\d{4}-\d{2}-\d{2}$/.test(entrada) || !/^\d{4}-\d{2}-\d{2}$/.test(saida)) return null;
  const n = Math.round((Date.parse(saida) - Date.parse(entrada)) / 86400000);
  return n > 0 ? n : null;
}

/** Telefone para o wa.me (só dígitos, com 55). */
export function foneWhats(t?: string | null) {
  const d = String(t || "").replace(/\D/g, "");
  if (!d) return null;
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}
export function linkWhats(tel: string | null | undefined, texto: string) {
  const f = foneWhats(tel);
  return `https://wa.me/${f ?? ""}?text=${encodeURIComponent(texto)}`;
}
